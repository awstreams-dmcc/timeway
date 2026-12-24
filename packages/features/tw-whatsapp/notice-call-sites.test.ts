import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ prisma: { eventType: { findUnique: vi.fn() } } }));
vi.mock("@calcom/prisma", () => ({ default: h.prisma, prisma: h.prisma }));

import { sendWhatsappNotice } from "../bookings/lib/BookingEmailSmsHandler";
import { sendNoticeForEvent } from "./sender";

const ENV = ["WHATSAFF_API_URL", "WHATSAFF_API_KEY", "WHATSAFF_SENDER_PHONE_NUMBER_ID", "TW_WA_PAYLOAD_SECRET"];
const cfg = { apiUrl: "https://w.example", apiKey: "k", senderId: "1", payloadSecret: "s" };
const evt = (over: Record<string, unknown> = {}) =>
  ({
    uid: "uid-1",
    title: "mixed title",
    type: "consultation-30min", // slug, as handleCancelBooking builds it
    eventTypeId: 7,
    startTime: "2026-12-30T10:00:00Z",
    organizer: { name: "Dr Noor" },
    attendees: [{ name: "Sara", phoneNumber: "+971 52 558 5345", timeZone: "Asia/Dubai", language: { locale: "en" } }],
    ...over,
  }) as never;
const okFetch = () => vi.fn(async () => ({ ok: true, status: 200, json: async () => ({ data: { wa_message_id: "wamid.T" } }) }));
const param2 = (f: ReturnType<typeof okFetch>) =>
  JSON.parse((f.mock.calls[0] as unknown as [string, { body: string }])[1].body).templateComponents[0].parameters[1].text;

describe("sendNoticeForEvent {{2}} is the event-type title, never the slug", () => {
  beforeEach(() => {
    vi.spyOn(console, "log").mockImplementation(() => undefined);
    h.prisma.eventType.findUnique.mockReset();
  });
  afterEach(() => vi.restoreAllMocks());

  it("uses eventTypeTitle when the caller has it (cancel path)", async () => {
    const f = okFetch();
    expect(await sendNoticeForEvent("cancelled", evt({ eventTypeTitle: "Consultation" }), cfg, f)).toBe("sent");
    expect(param2(f)).toContain("Consultation");
    expect(param2(f)).not.toContain("consultation-30min");
    expect(h.prisma.eventType.findUnique).not.toHaveBeenCalled();
  });

  it("resolves the title from eventTypeId when absent (reschedule path)", async () => {
    h.prisma.eventType.findUnique.mockResolvedValue({ title: "Consultation" });
    const f = okFetch();
    expect(await sendNoticeForEvent("rescheduled", evt(), cfg, f)).toBe("sent");
    expect(h.prisma.eventType.findUnique).toHaveBeenCalledWith({ where: { id: 7 }, select: { title: true } });
    expect(param2(f)).toContain("Consultation");
    expect(param2(f)).not.toContain("consultation-30min");
  });

  it("falls back to the booking title, not the slug, when the lookup fails", async () => {
    h.prisma.eventType.findUnique.mockRejectedValue(new Error("db down"));
    const f = okFetch();
    expect(await sendNoticeForEvent("cancelled", evt(), cfg, f)).toBe("sent");
    expect(param2(f)).not.toContain("consultation-30min");
    expect(param2(f)).toContain("mixed title");
  });
});

describe("sendWhatsappNotice call-site wrapper", () => {
  const log = { error: vi.fn() };
  const saved: Record<string, string | undefined> = {};
  beforeEach(() => {
    for (const k of ENV) saved[k] = process.env[k];
    vi.spyOn(console, "log").mockImplementation(() => undefined);
    log.error.mockReset();
    h.prisma.eventType.findUnique.mockResolvedValue({ title: "Consultation" });
    process.env.WHATSAFF_API_URL = "https://w.example";
    process.env.WHATSAFF_API_KEY = "k";
    process.env.WHATSAFF_SENDER_PHONE_NUMBER_ID = "1";
    process.env.TW_WA_PAYLOAD_SECRET = "s";
  });
  afterEach(() => {
    for (const k of ENV) saved[k] === undefined ? delete process.env[k] : (process.env[k] = saved[k]);
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("flag off (confirmation=false) sends nothing", async () => {
    const f = okFetch();
    vi.stubGlobal("fetch", f);
    await sendWhatsappNotice("cancelled", evt(), { twWhatsapp: { confirmation: false } } as never, log, "Consultation");
    expect(f).not.toHaveBeenCalled();
  });

  it("no WHATSAFF_* env sends nothing", async () => {
    delete process.env.WHATSAFF_API_URL;
    const f = okFetch();
    vi.stubGlobal("fetch", f);
    await sendWhatsappNotice("rescheduled", evt(), {} as never, log);
    expect(f).not.toHaveBeenCalled();
  });

  it("one send per call, for both kinds, with the title as {{2}}", async () => {
    const f = okFetch();
    vi.stubGlobal("fetch", f);
    await sendWhatsappNotice("cancelled", evt(), {} as never, log, "Consultation");
    expect(f).toHaveBeenCalledTimes(1);
    expect(param2(f)).toContain("Consultation");
    f.mockClear();
    await sendWhatsappNotice("rescheduled", evt(), {} as never, log); // round-robin and normal reschedule share this call
    expect(f).toHaveBeenCalledTimes(1);
    expect(param2(f)).toContain("Consultation");
  });

  it("a throwing sender is logged and never propagates", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => { throw new Error("boom"); }));
    await expect(sendWhatsappNotice("cancelled", evt(), {} as never, log, "Consultation")).resolves.toBeUndefined();
  });
});
