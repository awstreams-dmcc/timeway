import { describe, expect, it, vi } from "vitest";

import { CONFIRMATION_CLAIM_MINUTES, retryRecentConfirmations, sendBookingConfirmation, type ConfirmationBooking, type ConfirmationDb } from "./confirmation";

vi.mock("@calcom/prisma", () => ({ default: {} }));

const CFG = { apiUrl: "https://wa.test", apiKey: "k", senderId: "shared-1", payloadSecret: "s" };
const B: ConfirmationBooking = {
  id: 7, uid: "uidABC123", twOrgId: null, title: "Consult", startTime: new Date("2030-01-01T10:00:00Z"),
  attendee: { name: "Sara", phone: "+966 50 000 5345", locale: "en", timeZone: "Asia/Riyadh" },
};

function fakeDb() {
  const rows: Array<Record<string, unknown>> = [];
  let n = 0;
  const db: ConfirmationDb = {
    reminderMail: {
      findMany: async ({ where }) => rows.filter((r) => r.referenceId === where.referenceId && r.elapsedMinutes === where.elapsedMinutes).map((r) => ({ id: r.id as number })),
      create: async ({ data }) => { const row = { ...data, id: ++n }; rows.push(row); return { id: row.id }; },
      deleteMany: async ({ where }) => void rows.splice(0, rows.length, ...rows.filter((r) => (where.id !== undefined ? r.id !== where.id : r.referenceId !== where.referenceId))),
    },
  };
  return { db, rows };
}

describe("sendBookingConfirmation", () => {
  it("sends once to the attendee phone with the approved template and ledger tag, then dedupes", async () => {
    const { db, rows } = fakeDb();
    const send = vi.fn(async () => ({ ok: true, status: 200 }));
    expect(await sendBookingConfirmation(B, { cfg: CFG, db, send })).toBe("sent");
    expect(await sendBookingConfirmation(B, { cfg: CFG, db, send })).toBe("duplicate");
    expect(send).toHaveBeenCalledTimes(1);
    const body = (send.mock.calls[0] as unknown[])[1] as Record<string, unknown>;
    expect(body.contact_no).toBe("966500005345");
    expect(body.templateName).toBe("tw_booking_reminder_v1");
    expect(body.biz_opaque_callback_data).toBe("tw:uidABC123");
    expect(rows[0].elapsedMinutes).toBe(CONFIRMATION_CLAIM_MINUTES);
  });

  it("honours the org sender mode", async () => {
    const { db } = fakeDb();
    const send = vi.fn(async () => ({ ok: true, status: 200 }));
    await sendBookingConfirmation({ ...B, twOrgId: "o1" }, { cfg: CFG, db, send, sender: async () => ({ waSenderMode: "own", waSenderPhoneNumberId: "own-9", waSenderVerifiedAt: new Date() }) as never });
    expect((send.mock.calls[0] as unknown[])[0]).toMatchObject({ senderId: "own-9" });
  });

  it("releases the claim on failure so the retry path can resend", async () => {
    const { db, rows } = fakeDb();
    const bad = vi.fn(async () => ({ ok: false, status: 500 }));
    expect(await sendBookingConfirmation(B, { cfg: CFG, db, send: bad })).toBe("failed");
    expect(rows).toHaveLength(0);
    const boom = vi.fn(async () => { throw new Error("net"); });
    expect(await sendBookingConfirmation(B, { cfg: CFG, db, send: boom })).toBe("failed");
    expect(rows).toHaveLength(0);
    const ok = vi.fn(async () => ({ ok: true, status: 200 }));
    expect(await sendBookingConfirmation(B, { cfg: CFG, db, send: ok })).toBe("sent");
  });

  it("skips without config or phone and claims nothing", async () => {
    const { db, rows } = fakeDb();
    const send = vi.fn();
    expect(await sendBookingConfirmation(B, { cfg: null, db, send })).toBe("skipped");
    expect(await sendBookingConfirmation({ ...B, attendee: { ...B.attendee, phone: null } }, { cfg: CFG, db, send })).toBe("skipped");
    expect(send).not.toHaveBeenCalled();
    expect(rows).toHaveLength(0);
  });

  it("concurrent claims: only the lowest claim id sends, the other returns duplicate", async () => {
    const { db, rows } = fakeDb();
    // simulate a racing claim already inserted by another worker
    await db.reminderMail.create({ data: { referenceId: B.id, reminderType: "BOOKING_REMINDER" as never, elapsedMinutes: CONFIRMATION_CLAIM_MINUTES } });
    const send = vi.fn(async () => ({ ok: true, status: 200 }));
    expect(await sendBookingConfirmation(B, { cfg: CFG, db, send })).toBe("duplicate");
    expect(send).not.toHaveBeenCalled();
    expect(rows).toHaveLength(1);
  });
});

describe("retryRecentConfirmations", () => {
  const now = new Date("2030-01-01T09:50:00Z");
  const row = (id: number, extra: Record<string, unknown> = {}) => ({
    id, uid: `u${id}`, twOrgId: null, title: "Consult", startTime: new Date("2030-01-01T10:00:00Z"), responses: {},
    attendees: [{ name: "Sara", phoneNumber: "+966 50 000 5345", locale: "en", timeZone: "Asia/Riyadh" }], ...extra,
  });

  it("selects only non-rescheduled ACCEPTED recent bookings and sends once each", async () => {
    const { db } = fakeDb();
    const send = vi.fn(async () => ({ ok: true, status: 200 }));
    const findMany = vi.fn(async () => [row(1), row(2)]);
    const res = await retryRecentConfirmations(now, { cfg: CFG, db, send, bookings: { findMany } });
    expect(res).toEqual({ sent: 2, failed: 0 });
    const where = ((findMany.mock.calls[0] as unknown[])[0] as { where: Record<string, unknown> }).where;
    expect(where).toMatchObject({ status: "ACCEPTED", fromReschedule: null });
    // second sweep: claims exist, nothing resent
    await retryRecentConfirmations(now, { cfg: CFG, db, send, bookings: { findMany } });
    expect(send).toHaveBeenCalledTimes(2);
  });

  it("counts failures and leaves them retryable", async () => {
    const { db, rows } = fakeDb();
    const send = vi.fn(async () => ({ ok: false, status: 500 }));
    const res = await retryRecentConfirmations(now, { cfg: CFG, db, send, bookings: { findMany: async () => [row(3)] } });
    expect(res).toEqual({ sent: 0, failed: 1 });
    expect(rows).toHaveLength(0);
  });

  it("deploy gate raises the createdAt floor", async () => {
    const { db } = fakeDb();
    const findMany = vi.fn(async () => []);
    await retryRecentConfirmations(now, { cfg: CFG, db, bookings: { findMany }, env: { TW_WA_CONFIRMATION_FROM: "2030-01-01T09:45:00Z" } as never });
    const where = ((findMany.mock.calls[0] as unknown[])[0] as { where: { createdAt: { gte: Date } } }).where;
    expect(where.createdAt.gte.toISOString()).toBe("2030-01-01T09:45:00.000Z");
  });
});
