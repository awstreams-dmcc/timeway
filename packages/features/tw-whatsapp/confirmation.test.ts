import { describe, expect, it, vi } from "vitest";

import { CONFIRMATION_CLAIM_MINUTES, sendBookingConfirmation, type ConfirmationBooking, type ConfirmationDb } from "./confirmation";

vi.mock("@calcom/prisma", () => ({ default: {} }));

const CFG = { apiUrl: "https://wa.test", apiKey: "k", senderId: "shared-1", payloadSecret: "s" };
const B: ConfirmationBooking = {
  id: 7, uid: "uidABC123", twOrgId: null, title: "Consult", startTime: new Date("2030-01-01T10:00:00Z"),
  attendee: { name: "Sara", phone: "+966 50 000 5345", locale: "en", timeZone: "Asia/Riyadh" },
};

function fakeDb() {
  const rows: Array<Record<string, unknown>> = [];
  const db: ConfirmationDb = {
    reminderMail: {
      findFirst: async ({ where }) => rows.find((r) => r.referenceId === where.referenceId && r.elapsedMinutes === where.elapsedMinutes) ?? null,
      create: async ({ data }) => void rows.push(data),
      deleteMany: async ({ where }) => void rows.splice(0, rows.length, ...rows.filter((r) => r.referenceId !== where.referenceId)),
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
});
