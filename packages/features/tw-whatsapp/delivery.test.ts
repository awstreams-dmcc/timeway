import { describe, expect, it, vi } from "vitest";
import {
  allowanceFor,
  type DeliveryStore,
  overageUnits,
  parseDeliveryEvent,
  periodOf,
  postUsage,
  recordDelivery,
  usageKey,
} from "./delivery";

const NOW = new Date("2026-12-18T10:00:00Z");

function store(over: Partial<DeliveryStore> = {}, seen = new Set<string>(), base = 0) {
  const rows: { units: number }[] = [];
  const s: DeliveryStore = {
    resolveOrg: async () => "org-1",
    insert: async (r) => {
      if (seen.has(r.messageId)) return false;
      seen.add(r.messageId);
      rows.push({ units: r.units });
      return true;
    },
    externalRef: async () => "ref-1",
    used: async () => base + rows.reduce((a, r) => a + r.units, 0),
    planCode: async () => "pro",
    pushUsage: vi.fn(async () => true),
    ...over,
  };
  return s;
}

describe("parseDeliveryEvent", () => {
  const ok = { status: "delivered", messageId: "wamid.1", callbackData: "tw:abc123", timestamp: 1797588000 };
  it("takes a delivered, tw-tagged status", () => {
    expect(parseDeliveryEvent(ok, NOW)).toMatchObject({
      messageId: "wamid.1",
      bookingUid: "abc123",
      channel: "whatsapp",
    });
  });
  it.each([
    ["sent", { ...ok, status: "sent" }],
    ["read", { ...ok, status: "read" }],
    ["failed", { ...ok, status: "failed" }],
    ["no tag", { ...ok, callbackData: undefined }],
    ["foreign tag", { ...ok, callbackData: "sos:1" }],
    ["no id", { ...ok, messageId: "" }],
    ["junk", "x"],
  ])("ignores %s", (_n, e) => expect(parseDeliveryEvent(e, NOW)).toBeNull());
  it("a far-future timestamp falls back to now", () => {
    expect(parseDeliveryEvent({ ...ok, timestamp: 9999999999 }, NOW)?.deliveredAt).toEqual(NOW);
  });
});

describe("allowance and period", () => {
  it("Pro 300, Team 1,500, Free none", () => {
    expect(allowanceFor("pro")).toBe(300);
    expect(allowanceFor("TEAM")).toBe(1500);
    expect(allowanceFor("teams")).toBe(1500);
    expect(allowanceFor("free")).toBeNull();
    expect(allowanceFor(null)).toBeNull();
  });
  it("period is the UTC month", () => {
    expect(periodOf(new Date("2026-12-31T23:59:59Z"))).toBe("2026-12");
    expect(periodOf(new Date("2027-01-01T00:00:00Z"))).toBe("2027-01");
  });
  it("overage never negative", () => {
    expect(overageUnits(299, 300)).toBe(0);
    expect(overageUnits(303, 300)).toBe(3);
    expect(overageUnits(9, null)).toBe(0);
  });
});

describe("recordDelivery", () => {
  const ev = (id: string, channel: "whatsapp" | "sms" = "whatsapp") => ({
    messageId: id,
    bookingUid: "u",
    channel,
    deliveredAt: NOW,
  });
  it("counts once per message id", async () => {
    const s = store();
    expect(await recordDelivery(ev("m1"), s)).toMatchObject({ counted: true, used: 1, overage: 0 });
    expect(await recordDelivery(ev("m1"), s)).toEqual({ counted: false, reason: "duplicate" });
    expect(s.pushUsage).not.toHaveBeenCalled();
  });
  it("pushes cumulative overage past the allowance, keyed by the total", async () => {
    const s = store({}, new Set(), 300);
    const out = await recordDelivery(ev("m1"), s);
    expect(out).toMatchObject({ counted: true, used: 301, overage: 1, pushed: true });
    expect(s.pushUsage).toHaveBeenCalledWith("ref-1", {
      period: "2026-12",
      channel: "whatsapp",
      units: 1,
      idempotency_key: usageKey("ref-1", "2026-12", 1),
    });
    await recordDelivery(ev("m2"), s);
    expect((s.pushUsage as ReturnType<typeof vi.fn>).mock.calls[1][1]).toMatchObject({ units: 2 });
  });
  it("a failed push keeps the count", async () => {
    const s = store(
      {
        pushUsage: async () => {
          throw new Error("x");
        },
      },
      new Set(),
      300
    );
    expect(await recordDelivery(ev("m1"), s)).toMatchObject({ counted: true, pushed: false });
  });
  it("SMS is off by default, 3 units when on", async () => {
    expect(await recordDelivery(ev("s1", "sms"), store())).toEqual({ counted: false, reason: "sms_off" });
    expect(await recordDelivery(ev("s1", "sms"), store({ smsEnabled: true }))).toMatchObject({
      counted: true,
      used: 3,
    });
  });
  it("unknown org counts nothing", async () => {
    expect(await recordDelivery(ev("m1"), store({ resolveOrg: async () => null }))).toEqual({
      counted: false,
      reason: "org_unresolved",
    });
  });
  it("Free plan counts but pushes nothing", async () => {
    const s = store({ planCode: async () => "free" }, new Set(), 1000);
    expect(await recordDelivery(ev("m1"), s)).toMatchObject({ counted: true, overage: 0, pushed: false });
  });
});

describe("postUsage", () => {
  it("posts the contract body with the Idempotency-Key; 404 (WA-METER-a unmerged) is a soft false", async () => {
    const f = vi.fn(async () => new Response("{}", { status: 404 }));
    const body = { period: "2026-12", channel: "whatsapp" as const, units: 2, idempotency_key: "k" };
    expect(
      await postUsage({ baseUrl: "https://p.test", serviceKey: "sk", fetchImpl: f as never }, "o 1", body)
    ).toBe(false);
    const [url, init] = f.mock.calls[0] as unknown as [URL, RequestInit];
    expect(String(url)).toBe("https://p.test/v1/orgs/o%201/usage");
    expect((init.headers as Record<string, string>)["idempotency-key"]).toBe("k");
    expect(JSON.parse(init.body as string)).toEqual(body);
  });
});
