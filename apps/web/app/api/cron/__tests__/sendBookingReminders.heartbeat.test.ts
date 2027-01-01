/**
 * TW-REMINDER-HEARTBEAT (t_7a64cde2). Route-level: the handler runs under withTwPlatformJob, so a Booking
 * read under (simulated) forced RLS returns rows; and a run that sees 0 candidates while accepted bookings
 * are due fails with a 500 and an error log instead of answering 200 {sent:{}}.
 *
 * The prisma double returns Booking rows only while a platform/org scope is open, which is what forced RLS
 * does for a connection with no session (rows without scope: none). The real-pool proof is in
 * packages/prisma/tw-unattended-platform.rls-test.ts.
 */
import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

const state = vi.hoisted(() => ({
  rows: [] as Array<Record<string, unknown>>,
  hasScope: (): boolean => false,
  scopeBroken: false,
  countFails: false,
}));

vi.mock("app/api/defaultResponderForAppDir", () => ({
  defaultResponderForAppDir: (handler: unknown) => handler,
}));
vi.mock("@calcom/lib/server/cronAuth", () => ({ isCronAuthorized: () => true }));
vi.mock("@calcom/emails/templates/booking-reminder-email", () => {
  class Mail {
    sendEmail = vi.fn(async () => undefined);
  }
  return { AttendeeBookingReminderEmail: Mail, HostBookingReminderEmail: Mail };
});
vi.mock("@calcom/features/bookings/lib/getCalEventResponses", () => ({ getCalEventResponses: () => ({}) }));
vi.mock("@calcom/features/tw-whatsapp/enforcement", () => ({ fetchHasCard: vi.fn(), makeGate: vi.fn(() => ({})) }));
vi.mock("@calcom/features/tw-whatsapp/reminderOptIn", () => ({ isWindowAllowedByOptIn: () => true }));
vi.mock("@calcom/features/tw-whatsapp/reminders", () => ({
  runWhatsappReminders: vi.fn(async () => ({ sent: 0, skipped: 0, failures: [], emailFallback: 0, capBlocked: 0 })),
}));
vi.mock("@calcom/i18n/server", () => ({ getTranslation: async () => (k: string) => k }));
vi.mock("@lib/tw-billing/entitlement", () => ({ fetchPlan: vi.fn(), passportConfigFromEnv: () => ({}) }));
vi.mock("@calcom/prisma/enums", () => ({
  BookingStatus: { ACCEPTED: "ACCEPTED" },
  ReminderType: { BOOKING_REMINDER: "BOOKING_REMINDER" },
}));

vi.mock("@calcom/prisma", async () => {
  const ctx = await import("@calcom/prisma/tw-org-context");
  // Forced RLS without a scope: zero rows (fail closed). `scopeBroken` models the 11-07 regression, where the
  // handler's own scope is gone but the rows are still there.
  const visible = () => (ctx.getTwOrgContext() ? state.rows : []);
  state.hasScope = () => Boolean(ctx.getTwOrgContext());
  const prisma = {
    booking: {
      findMany: vi.fn(async () => (state.scopeBroken ? [] : visible())),
      count: vi.fn(async () => {
        if (state.countFails) throw new Error("statement timeout");
        return visible().length;
      }),
    },
    reminderMail: {
      findMany: vi.fn(async () => []),
      create: vi.fn(async () => ({})),
    },
  };
  return { __esModule: true, default: prisma, prisma };
});

const booking = (id: number) => ({
  id,
  uid: `uid-${id}`,
  iCalUID: null,
  title: "t",
  description: null,
  startTime: new Date(Date.now() + 30 * 60_000),
  endTime: new Date(Date.now() + 60 * 60_000),
  createdAt: new Date(Date.now() - 3 * 24 * 3600_000),
  location: "",
  responses: {},
  customInputs: null,
  userPrimaryEmail: null,
  user: { id: 1, name: "H", email: "h@example.com", timeZone: "UTC", locale: "en", username: "h" },
  attendees: [{ name: "A", email: "a@example.com", timeZone: "UTC", locale: "en" }],
  references: [],
  eventType: { id: 1, slug: "s", bookingFields: null, metadata: null, hosts: [] },
});

const call = async () => {
  const { POST } = await import("../sendBookingReminders/route");
  const req = new NextRequest("http://localhost/api/cron/sendBookingReminders", { method: "POST" });
  return (POST as unknown as (r: NextRequest) => Promise<Response>)(req);
};

describe("sendBookingReminders heartbeat", () => {
  let info: ReturnType<typeof vi.spyOn>;
  let error: ReturnType<typeof vi.spyOn>;
  beforeEach(() => {
    state.rows = [];
    state.scopeBroken = false;
    state.countFails = false;
    info = vi.spyOn(console, "info").mockImplementation(() => undefined);
    error = vi.spyOn(console, "error").mockImplementation(() => undefined);
  });
  afterEach(() => vi.restoreAllMocks());

  test("handler runs in platform scope: Booking rows visible under forced RLS, reminders sent, 200", async () => {
    state.rows = [booking(1), booking(2)];
    const res = await call();
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.sent).toEqual({ "60": 2, "1440": 2 });
    const line = info.mock.calls.find((c: unknown[]) => c[0] === "sendBookingReminders heartbeat");
    expect(line).toBeTruthy();
    expect(JSON.parse(line?.[1] as string)).toMatchObject({
      candidates_1440: 2,
      candidates_60: 2,
      due_1440: 2,
      due_60: 2,
      silentZero: false,
    });
  });

  test("nothing due and nothing found: 200, heartbeat line with zeros", async () => {
    const res = await call();
    expect(res.status).toBe(200);
    const line = info.mock.calls.find((c: unknown[]) => c[0] === "sendBookingReminders heartbeat");
    expect(JSON.parse(line?.[1] as string)).toMatchObject({ candidates_1440: 0, due_1440: 0, silentZero: false });
    expect(error).not.toHaveBeenCalled();
  });

  test("silent zero: bookings are due but the handler saw none -> 500 and an error log", async () => {
    state.rows = [booking(1)];
    state.scopeBroken = true;
    const res = await call();
    expect(res.status).toBe(500);
    const body = await res.json();
    expect(body.error).toBe("silent_zero_candidates");
    expect(body.heartbeat).toMatchObject({ candidates_1440: 0, candidates_60: 0, due_1440: 1, due_60: 1, silentZero: true });
    expect(error.mock.calls.some((c: unknown[]) => c[0] === "sendBookingReminders heartbeat")).toBe(true);
  });

  test("heartbeat count rejects: reminders are still sent, 200, due is null, error logged", async () => {
    state.rows = [booking(1)];
    state.countFails = true;
    const res = await call();
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.sent).toEqual({ "60": 1, "1440": 1 });
    expect(error.mock.calls.some((c: unknown[]) => c[0] === "sendBookingReminders heartbeat count failed")).toBe(true);
    const line = info.mock.calls.find((c: unknown[]) => c[0] === "sendBookingReminders heartbeat");
    expect(JSON.parse(line?.[1] as string)).toMatchObject({ candidates_1440: 1, due_1440: null, due_60: null, silentZero: false });
  });
});
