import dayjs from "@calcom/dayjs";
import prisma from "@calcom/prisma";
import { BookingStatus, ReminderType } from "@calcom/prisma/enums";

import { buildReminderSend, whatsaffConfigFromEnv, whatsaffSend, type ReminderBooking, type WhatsaffConfig } from "./sender";
import { configForOrg, loadOrgSender, type OrgWaSender } from "./senderResolver";

// t_e45467a4: WhatsApp confirmation at booking creation. Idempotent per booking via one ReminderMail
// claim row (no schema change); the claim sentinel can never equal a reminder window (-window, window >= 1 min
// and far below 1e6 min). A failed send releases the claim, and the 5-minute reminder cron sweeps
// recent unconfirmed bookings (retryRecentConfirmations), so a failure is logged and retried, never blocking.
export const CONFIRMATION_CLAIM_MINUTES = -1_000_000;
const RETRY_LOOKBACK_MIN = 30;

/** Approved Whatsaff template (t_e5e8696b). Overridable by env name only; default is the approved one. */
export const confirmationTemplateName = (env: NodeJS.ProcessEnv = process.env) =>
  env.TW_WA_CONFIRMATION_TEMPLATE?.trim() || undefined;

export type ConfirmationDb = {
  reminderMail: {
    findFirst(a: { where: Record<string, unknown>; select?: Record<string, boolean> }): Promise<unknown>;
    create(a: { data: { referenceId: number; reminderType: never; elapsedMinutes: number } }): Promise<unknown>;
    deleteMany(a: { where: Record<string, unknown> }): Promise<unknown>;
  };
};

export type ConfirmationBooking = ReminderBooking & { id: number; twOrgId: string | null };

export async function sendBookingConfirmation(
  b: ConfirmationBooking,
  opts: {
    cfg?: WhatsaffConfig | null;
    db?: ConfirmationDb;
    sender?: (twOrgId: string | null) => Promise<OrgWaSender | null>;
    send?: typeof whatsaffSend;
  } = {}
): Promise<"sent" | "skipped" | "duplicate" | "failed"> {
  const cfg = opts.cfg === undefined ? whatsaffConfigFromEnv() : opts.cfg;
  if (!cfg) return "skipped";
  const db = (opts.db ?? (prisma as unknown)) as ConfirmationDb;
  const orgSender = opts.sender
    ? await opts.sender(b.twOrgId)
    : b.twOrgId
      ? await loadOrgSender(prisma as unknown as Parameters<typeof loadOrgSender>[0], b.twOrgId)
      : null;
  const body = buildReminderSend(b, cfg.payloadSecret);
  if (!body) return "skipped";
  const tpl = confirmationTemplateName();
  if (tpl) body.templateName = tpl;
  // Claim first (same check-then-create pattern as the reminder cron): a repeat event finds the claim and sends nothing.
  const claim = { referenceId: b.id, reminderType: ReminderType.BOOKING_REMINDER as never, elapsedMinutes: CONFIRMATION_CLAIM_MINUTES };
  const { referenceId, reminderType, elapsedMinutes } = claim;
  if (await db.reminderMail.findFirst({ where: { referenceId, reminderType, elapsedMinutes }, select: { id: true } })) return "duplicate";
  await db.reminderMail.create({ data: claim });
  const release = () =>
    db.reminderMail
      .deleteMany({ where: { referenceId: b.id, reminderType: ReminderType.BOOKING_REMINDER, elapsedMinutes: CONFIRMATION_CLAIM_MINUTES } })
      .catch(() => undefined);
  try {
    const r = await (opts.send ?? whatsaffSend)(configForOrg(cfg, orgSender), body);
    if (r.ok) return "sent";
    console.error("whatsapp confirmation failed", b.uid, r.status);
    await release();
    return "failed";
  } catch (e) {
    console.error("whatsapp confirmation failed", b.uid, e instanceof Error ? e.message : "error");
    await release();
    return "failed";
  }
}

/** Retry path: ACCEPTED bookings created in the last 30 min with no claim (failed or missed hook). */
export async function retryRecentConfirmations(now = new Date()): Promise<{ sent: number; failed: number }> {
  const out = { sent: 0, failed: 0 };
  const cfg = whatsaffConfigFromEnv();
  if (!cfg) return out;
  const since = dayjs(now).subtract(RETRY_LOOKBACK_MIN, "minute").toDate();
  const rows = await prisma.booking.findMany({
    where: { status: BookingStatus.ACCEPTED, createdAt: { gte: since }, startTime: { gt: now } },
    select: {
      id: true, uid: true, twOrgId: true, title: true, startTime: true, responses: true,
      attendees: { select: { name: true, phoneNumber: true, locale: true, timeZone: true }, orderBy: { id: "asc" }, take: 1 },
    },
  });
  for (const b of rows) {
    const a = b.attendees[0];
    if (!a) continue;
    const r = (b.responses ?? {}) as Record<string, unknown>;
    const phone = a.phoneNumber ?? (typeof r.attendeePhoneNumber === "string" ? r.attendeePhoneNumber : null);
    try {
      const res = await sendBookingConfirmation(
        { id: b.id, uid: b.uid, twOrgId: b.twOrgId, title: b.title, startTime: b.startTime, attendee: { name: a.name, phone, locale: a.locale, timeZone: a.timeZone } },
        { cfg }
      );
      if (res === "sent") out.sent++;
      else if (res === "failed") out.failed++;
    } catch (e) {
      out.failed++;
      console.error("whatsapp confirmation retry failed", b.uid, e instanceof Error ? e.message : "error");
    }
  }
  return out;
}

/** Hook for booking creation: never throws, never blocks. */
export async function onBookingCreatedWhatsapp(booking: {
  id: number; uid: string; status: string; twOrgId?: string | null; title: string; startTime: Date;
  responses?: unknown;
  attendees?: { name: string | null; phoneNumber?: string | null; locale?: string | null; timeZone: string }[];
}): Promise<void> {
  try {
    if (booking.status !== "ACCEPTED") return;
    const a = booking.attendees?.[0];
    if (!a) return;
    const r = (booking.responses ?? {}) as Record<string, unknown>;
    const phone = a.phoneNumber ?? (typeof r.attendeePhoneNumber === "string" ? r.attendeePhoneNumber : null);
    await sendBookingConfirmation({
      id: booking.id, uid: booking.uid, twOrgId: booking.twOrgId ?? null, title: booking.title, startTime: booking.startTime,
      attendee: { name: a.name, phone, locale: a.locale ?? null, timeZone: a.timeZone },
    });
  } catch (e) {
    console.error("whatsapp confirmation hook failed", booking.uid, e instanceof Error ? e.message : "error");
  }
}
