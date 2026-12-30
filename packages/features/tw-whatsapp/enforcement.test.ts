import { describe, expect, it, vi } from "vitest";

import { TRIAL_WA_CAP, decideSend, decideTrialSend, fetchHasCard, trialWindowStart, hardCapFor, makeDecider, makeGate, type GateReads } from "./enforcement";
import { ALL_REMINDER_TEMPLATES } from "./templates";
import meta from "./templates.meta.json";
import { shouldSendAtWindow, withHourReminder } from "./settings";

describe("decideSend", () => {
  it("hard cap is 3x allowance: 900 Pro, 4,500 Team", () => {
    expect(hardCapFor(300)).toBe(900);
    expect(hardCapFor(1500)).toBe(4500);
  });
  it("sends on WhatsApp inside the allowance", () => {
    expect(decideSend({ used: 299, allowance: 300, hasCard: false }).channel).toBe("whatsapp");
  });
  it("allowance used, no card -> email fallback, no owner notice yet", () => {
    expect(decideSend({ used: 300, allowance: 300, hasCard: false })).toMatchObject({ channel: "email", reason: "allowance_no_card", notifyOwner: false });
    expect(decideSend({ used: 899, allowance: 300, hasCard: false }).channel).toBe("email");
  });
  it("no card at 3x -> WhatsApp blocked, email continues, owner notified", () => {
    expect(decideSend({ used: 900, allowance: 300, hasCard: false })).toMatchObject({ channel: "email", reason: "hard_cap_no_card", notifyOwner: true, used: 900, allowance: 300 });
    expect(decideSend({ used: 4500, allowance: 1500, hasCard: false }).reason).toBe("hard_cap_no_card");
    expect(decideSend({ used: 4499, allowance: 1500, hasCard: false }).reason).toBe("allowance_no_card");
  });
  it("with a card: send and bill overage, even far past 3x", () => {
    expect(decideSend({ used: 301, allowance: 300, hasCard: true })).toMatchObject({ channel: "whatsapp", reason: "overage_billed" });
    expect(decideSend({ used: 5000, allowance: 300, hasCard: true }).channel).toBe("whatsapp");
  });
  it("no allowance for the plan or unknown usage leaves behaviour unchanged", () => {
    expect(decideSend({ used: 999, allowance: null, hasCard: false }).channel).toBe("whatsapp");
    expect(decideSend({ used: null, allowance: 300, hasCard: false }).channel).toBe("whatsapp");
  });
});

const reads = (over: Partial<GateReads> = {}): GateReads => ({
  used: vi.fn().mockResolvedValue(298),
  externalRef: vi.fn().mockResolvedValue("ref1"),
  planCode: vi.fn().mockResolvedValue("pro"),
  hasCard: vi.fn().mockResolvedValue(false),
  ...over,
});
const NOW = new Date("2026-12-16T12:00:00Z");

describe("makeDecider", () => {
  it("reads once per org and counts sends made in this run toward the cap", async () => {
    const r = reads();
    const d = makeDecider(r);
    expect((await d("o1", NOW)).channel).toBe("whatsapp"); // 298 -> 299
    expect((await d("o1", NOW)).channel).toBe("whatsapp"); // 299 -> 300
    expect((await d("o1", NOW)).channel).toBe("email"); // 300, no card
    expect(r.used).toHaveBeenCalledTimes(1);
  });
  it("legacy 'teams' plan code gets the Team allowance", async () => {
    const d = makeDecider(reads({ planCode: vi.fn().mockResolvedValue("teams"), used: vi.fn().mockResolvedValue(1500) }));
    expect((await d("o1", NOW)).reason).toBe("allowance_no_card");
  });
  it("unreadable card status counts as no card", async () => {
    const d = makeDecider(reads({ used: vi.fn().mockResolvedValue(300), hasCard: vi.fn().mockResolvedValue(null) }));
    expect((await d("o1", NOW)).channel).toBe("email");
  });
  it("a failed read never drops or blocks the reminder", async () => {
    const d = makeDecider(reads({ used: vi.fn().mockRejectedValue(new Error("db")) }));
    expect((await d("o1", NOW)).channel).toBe("whatsapp");
  });
  it("no org -> unchanged", async () => {
    expect((await makeDecider(reads())(null, NOW)).channel).toBe("whatsapp");
  });
});

describe("makeGate records the fallback", () => {
  it("marks a zero-unit row per booking/window and reports email coverage", async () => {
    const mark = vi.fn().mockResolvedValue(true);
    const g = makeGate(reads({ used: vi.fn().mockResolvedValue(300) }), { mark });
    const d = await g.decide("o1", NOW);
    expect(await g.emailFallback({ id: 7, twOrgId: "o1" }, 1440, d, NOW)).toBe(true);
    expect(mark).toHaveBeenCalledWith("o1", "fb:7:1440", "email_fallback:allowance_no_card", "2026-12", NOW);
    expect(await g.emailFallback({ id: 7, twOrgId: "o1" }, 120, d, NOW)).toBe(false); // not covered: surfaced as failure, not dropped
  });
  it("owner notice is written once per org per month", async () => {
    const mark = vi.fn().mockResolvedValueOnce(true).mockResolvedValueOnce(false);
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const g = makeGate(reads(), { mark });
    await g.notifyOwner("o1", { period: "2026-12", used: 900, allowance: 300 });
    await g.notifyOwner("o1", { period: "2026-12", used: 901, allowance: 300 });
    expect(warn).toHaveBeenCalledTimes(1);
    expect(mark.mock.calls[0][1]).toBe("cap:o1:2026-12");
    warn.mockRestore();
  });
});

describe("fetchHasCard", () => {
  const cfg = (f: typeof fetch) => ({ baseUrl: "https://p.example", serviceKey: "k", fetchImpl: f });
  it("reads has_payment_method (Passport contract, passport#210)", async () => {
    const t = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ has_payment_method: true }) }) as unknown as typeof fetch;
    expect(await fetchHasCard(cfg(t), "r1")).toBe(true);
    const n = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ has_payment_method: false }) }) as unknown as typeof fetch;
    expect(await fetchHasCard(cfg(n), "r1")).toBe(false);
    expect(String((t as unknown as { mock: { calls: unknown[][] } }).mock.calls[0][0])).toBe("https://p.example/v1/orgs/r1/payment-method");
  });
  it("the old hasCard key is not accepted", async () => {
    const f = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ hasCard: true }) }) as unknown as typeof fetch;
    expect(await fetchHasCard(cfg(f), "r1")).toBeNull();
  });
  it("404, bad body, throw and no config are unknown", async () => {
    expect(await fetchHasCard(cfg(vi.fn().mockResolvedValue({ ok: false }) as unknown as typeof fetch), "r1")).toBeNull();
    expect(await fetchHasCard(cfg(vi.fn().mockResolvedValue({ ok: true, json: async () => ({}) }) as unknown as typeof fetch), "r1")).toBeNull();
    expect(await fetchHasCard(cfg(vi.fn().mockRejectedValue(new Error("x")) as unknown as typeof fetch), "r1")).toBeNull();
    expect(await fetchHasCard(null, "r1")).toBeNull();
  });
});

describe("reminder config", () => {
  it("60-minute reminder is off unless the event type opts in", () => {
    expect(shouldSendAtWindow(null, 60, [1440, 60])).toBe(false);
    expect(shouldSendAtWindow({ twWhatsapp: { reminderWindows: [1440] } }, 60, [1440, 60])).toBe(false);
    // R-181 (#471): the flag twReminder60Min is the opt-in; a stored window list alone does not enable it.
    expect(shouldSendAtWindow({ twWhatsapp: { reminderWindows: [1440, 60] } }, 60, [1440])).toBe(false);
    expect(
      shouldSendAtWindow({ twReminder60Min: true, twWhatsapp: { reminderWindows: [1440, 60] } }, 60, [1440])
    ).toBe(true);
  });
  it("24 h stays the default", () => {
    expect(shouldSendAtWindow(null, 1440, [1440])).toBe(true);
  });
  it("withHourReminder toggles only the 60 entry", () => {
    expect(withHourReminder([1440], true)).toEqual([1440, 60]);
    expect(withHourReminder([1440, 60], false)).toEqual([1440]);
  });
  it("templates are utility-only", () => {
    expect(ALL_REMINDER_TEMPLATES.length).toBeGreaterThan(0);
    for (const t of ALL_REMINDER_TEMPLATES) expect(t.category).toBe("UTILITY");
    const cats = (Array.isArray(meta) ? meta : Object.values(meta as object)).flatMap((x: any) => (x && typeof x === "object" && "category" in x ? [x.category] : []));
    expect(cats.length).toBeGreaterThan(0);
    for (const c of cats) expect(c).toBe("UTILITY");
  });
});

describe("TW-TRIAL-WA-CAP", () => {
  it("cap is 30 in a 14-day window", () => {
    expect(TRIAL_WA_CAP).toBe(30);
    expect(trialWindowStart(new Date("2026-12-29T00:00:00Z")).toISOString()).toBe("2026-12-15T00:00:00.000Z");
  });
  it("30 send on WhatsApp, the 31st is email with an owner notice; unknown usage never blocks", () => {
    expect(decideTrialSend(29).channel).toBe("whatsapp");
    expect(decideTrialSend(30)).toMatchObject({ channel: "email", reason: "trial_cap", notifyOwner: true, used: 30, allowance: 30 });
    expect(decideTrialSend(null).channel).toBe("whatsapp");
  });
  const reads = (trialing: boolean, since: number): GateReads => ({
    externalRef: async () => "ref1",
    used: async () => 0,
    planCode: async () => "pro",
    hasCard: async () => true,
    isTrialing: async () => trialing,
    usedSince: async () => since,
  });
  it("trialing org with a card is still hard-stopped at 30 (no overage), and one run cannot overshoot", async () => {
    const d = makeDecider(reads(true, 28));
    const now = new Date("2026-12-29T00:00:00Z");
    const r = [await d("o1", now), await d("o1", now), await d("o1", now)];
    expect(r.map((x) => x.channel)).toEqual(["whatsapp", "whatsapp", "email"]);
    expect(r[2].reason).toBe("trial_cap");
  });
  it("after conversion (not trialing) the monthly allowance and overage rules apply again", async () => {
    const d = makeDecider({ ...reads(false, 99), used: async () => 99 });
    expect((await d("o1", new Date("2026-12-29T00:00:00Z"))).reason).toBe("within_allowance");
  });
  it("the trial owner notice uses its own once-only marker", async () => {
    const mark = vi.fn().mockResolvedValue(true);
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    await makeGate(reads(true, 30), { mark }).notifyOwner("o1", { period: "2026-12", used: 30, allowance: 30, trial: true });
    expect(mark.mock.calls[0][1]).toBe("captrial:o1");
    warn.mockRestore();
  });
});
