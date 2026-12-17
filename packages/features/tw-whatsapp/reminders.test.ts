import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  prisma: {
    eventType: { findMany: vi.fn() },
    booking: { findMany: vi.fn() },
    reminderMail: { findMany: vi.fn(), create: vi.fn() },
  },
}));
vi.mock("@calcom/prisma", () => ({ default: h.prisma, prisma: h.prisma }));
vi.mock("./senderResolver", async (orig) => ({
  ...(await orig<typeof import("./senderResolver")>()),
  loadOrgSender: vi.fn().mockResolvedValue(null),
}));

import { runWhatsappReminders } from "./reminders";

const ENV = ["WHATSAFF_API_URL", "WHATSAFF_API_KEY", "WHATSAFF_SENDER_PHONE_NUMBER_ID", "TW_WA_PAYLOAD_SECRET", "TW_WA_REMINDER_WINDOWS"];
const NOW = new Date("2026-12-16T12:00:00Z");
const booking = (over: Record<string, unknown> = {}) => ({
  id: 7,
  uid: "uid7",
  twOrgId: null,
  title: "T",
  startTime: new Date("2026-12-17T08:30:00Z"),
  createdAt: new Date("2026-12-15T10:00:00Z"),
  eventType: { metadata: null },
  user: { name: "Omar" },
  responses: { attendeePhoneNumber: "+971500005345" },
  attendees: [{ name: "A", phoneNumber: null, locale: "en", timeZone: "Asia/Dubai" }],
  ...over,
});

describe("runWhatsappReminders logging (J6 t_070ca8c9)", () => {
  let log: ReturnType<typeof vi.spyOn>;
  beforeEach(() => {
    vi.clearAllMocks();
    for (const k of ENV) delete process.env[k];
    log = vi.spyOn(console, "log").mockImplementation(() => undefined);
    h.prisma.eventType.findMany.mockResolvedValue([]);
    h.prisma.reminderMail.findMany.mockResolvedValue([]);
    h.prisma.reminderMail.create.mockResolvedValue({});
  });
  afterEach(() => {
    log.mockRestore();
    vi.unstubAllGlobals();
  });
  const lines = () => log.mock.calls.map((c) => String(c[0]));

  it("logs config_missing when env is incomplete", async () => {
    await runWhatsappReminders(NOW);
    expect(lines().some((l) => l.startsWith("tw-wa-reminder config_missing"))).toBe(true);
  });

  it("claims, calls Whatsaff and logs the response", async () => {
    Object.assign(process.env, {
      WHATSAFF_API_URL: "https://wa.example",
      WHATSAFF_API_KEY: "k",
      WHATSAFF_SENDER_PHONE_NUMBER_ID: "sender-1",
      TW_WA_PAYLOAD_SECRET: "s",
      TW_WA_REMINDER_WINDOWS: "1440",
    });
    h.prisma.booking.findMany.mockResolvedValue([booking()]);
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, status: 200, json: async () => ({ data: { id: "wamid.1" } }) });
    vi.stubGlobal("fetch", fetchMock);
    const out = await runWhatsappReminders(NOW);
    expect(out).toEqual({ sent: 1, skipped: 0, failures: [] });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const l = lines();
    expect(l.some((x) => x.startsWith("tw-wa-reminder whatsaff_response") && x.includes('"status":200'))).toBe(true);
    expect(l.some((x) => x.startsWith("tw-wa-reminder sent"))).toBe(true);
    expect(l.join("\n")).not.toContain("971500005345");
    const sent = JSON.parse((fetchMock.mock.calls[0][1] as RequestInit).body as string);
    expect(sent.templateComponents[0].parameters[1].text).toBe("T with Omar");
    // t_b7261a92: the log line carries what the attendee reads (rendered title, date, language), same as the body sent.
    const resp = JSON.parse(l.find((x) => x.startsWith("tw-wa-reminder whatsaff_response"))!.replace("tw-wa-reminder whatsaff_response ", ""));
    expect(resp).toMatchObject({
      template: sent.templateName,
      lang: sent.languageCode,
      title: sent.templateComponents[0].parameters[1].text,
      when: sent.templateComponents[0].parameters[2].text,
      bookingUid: "uid7",
    });
    expect(["en", "ar"]).toContain(resp.lang);
  });

  it("logs the skip reason when the event type excludes the window", async () => {
    Object.assign(process.env, {
      WHATSAFF_API_URL: "https://wa.example",
      WHATSAFF_API_KEY: "k",
      WHATSAFF_SENDER_PHONE_NUMBER_ID: "sender-1",
      TW_WA_PAYLOAD_SECRET: "s",
    });
    h.prisma.booking.findMany.mockResolvedValue([booking({ eventType: { metadata: { twWhatsapp: { enabled: false } } } })]);
    await runWhatsappReminders(NOW);
    expect(lines().some((x) => x.startsWith("tw-wa-reminder skip_event_type_window"))).toBe(true);
    expect(h.prisma.reminderMail.create).not.toHaveBeenCalled();
  });
});
