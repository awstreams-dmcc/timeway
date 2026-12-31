import { createHmac, timingSafeEqual } from "node:crypto";

import { verifyButtonPayload, type ButtonAction } from "./payload";
import { normalizePhone } from "./sender";
import { pickLang, type ReminderLang } from "./templates";

// WC-TW-10a: inbound quick-reply tap forwarded by Whatsaff -> booking action.
// Body = the INT-4 inbound event shape Whatsaff already builds for SalesOS (interactive_id, senderNumber, ...);
// auth = X-Webhook-Signature-256: sha256=<hex HMAC(body)> with TW_WA_WEBHOOK_SECRET. Every field is untrusted.

export function verifyWebhookSignature(rawBody: string, header: string | null, secret: string | undefined): boolean {
  if (!secret || !header?.startsWith("sha256=")) return false;
  const expected = Buffer.from(createHmac("sha256", secret).update(rawBody).digest("hex"));
  const given = Buffer.from(header.slice("sha256=".length));
  return given.length === expected.length && timingSafeEqual(given, expected);
}

export type BookingForAction = {
  uid: string;
  status: string;
  endTime: Date;
  metadata: unknown;
  attendeePhones: string[];
  attendeeEmail: string | null;
  /** Locale of the booking's first attendee (the language the reminder went out in). */
  attendeeLocale?: string | null;
};

export type ButtonDeps = {
  findBooking(uid: string): Promise<BookingForAction | null>;
  /** Writes metadata.waConfirmedAt (merging existing metadata). */
  markConfirmed(uid: string, metadata: Record<string, unknown>, at: Date): Promise<void>;
  /** Existing cancel path (handleCancelBooking). */
  cancel(uid: string, attendeeEmail: string | null): Promise<void>;
  rescheduleUrl(uid: string): string;
  /** t_0d0c93e6: the booking whose recorded Timeway wamid (booking.metadata.twWamids, the `tw:<uid>` ledger link) is the reply's context.id; null when none. */
  findBookingByContextWamid?(wamid: string): Promise<BookingForAction | null>;
  /** Replaces the first attendee's email, then re-sends the calendar invite + confirmation email there. false = not done. */
  replaceEmailAndResend?(uid: string, email: string): Promise<boolean>;
  /** Free-form session reply to the tapper (best effort). */
  reply(to: string, text: string): Promise<void>;
  now(): Date;
};

export type ButtonOutcome =
  | { status: "ignored"; reason: string }
  | { status: "rejected"; reason: string }
  | { status: "done"; action: ButtonAction; changed: boolean };

const TEXT: Record<
  ReminderLang,
  {
    confirmed: string;
    alreadyConfirmed: string;
    cancelled: string;
    alreadyCancelled: string;
    reschedule: (url: string) => string;
    expired: string;
    askEmail: string;
    emailDone: (email: string) => string;
    emailInvalid: string;
    emailFailed: string;
    emailAlready: string;
  }
> = {
  en: {
    confirmed: "Thanks, your booking is confirmed.",
    alreadyConfirmed: "Your booking is already confirmed.",
    cancelled: "Your booking has been cancelled.",
    alreadyCancelled: "This booking is already cancelled.",
    reschedule: (url) => `Pick a new time here: ${url}`,
    expired: "This reminder has expired. Please use the link in your booking email.",
    askEmail: "Reply to this message with your email address and we will send you the calendar invite.",
    emailDone: (email) => `Done. The calendar invite and confirmation are on their way to ${email}.`,
    emailInvalid: "That does not look like a valid email address. Please reply with just your email, for example name@example.com.",
    emailFailed: "Sorry, we could not send the invite right now. Please use the link in your booking message.",
    emailAlready: "An email address is already on this booking, so we have not changed it. Please use the link in your booking message.",
  },
  ar: {
    confirmed: "شكراً لك، تم تأكيد موعدك.",
    alreadyConfirmed: "تم تأكيد موعدك مسبقاً.",
    cancelled: "تم إلغاء موعدك.",
    alreadyCancelled: "تم إلغاء هذا الموعد مسبقاً.",
    reschedule: (url) => `اختر موعداً جديداً من هنا: ${url}`,
    expired: "انتهت صلاحية هذا التذكير. يرجى استخدام الرابط في رسالة تأكيد الحجز.",
    askEmail: "أرسل بريدك الإلكتروني في رد على هذه الرسالة وسنرسل لك دعوة التقويم.",
    emailDone: (email) => `تم. دعوة التقويم وتأكيد الحجز في طريقهما إلى ${email}.`,
    emailInvalid: "هذا لا يبدو بريداً إلكترونياً صحيحاً. أرسل بريدك فقط، مثل name@example.com.",
    emailFailed: "عذراً، تعذر إرسال الدعوة الآن. يرجى استخدام الرابط في رسالة الحجز.",
    emailAlready: "يوجد بريد إلكتروني مسجل على هذا الحجز مسبقاً فلم نغيّره. يرجى استخدام الرابط في رسالة الحجز.",
  },
};

const asRecord = (v: unknown): Record<string, unknown> =>
  v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {};

/** The address Timeway stores on WhatsApp-only bookings until the attendee supplies theirs. */
export const PLACEHOLDER_ATTENDEE_EMAIL = "info@awstreams.com";

const EMAIL_RE = /^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?)+$/;

/** One plain address from a free-text reply (surrounding whitespace/punctuation tolerated); null when not exactly one valid address. */
export function parseEmailReply(text: unknown): string | null {
  if (typeof text !== "string" || text.length > 320) return null;
  const t = text.trim().replace(/^[<"'(]+|[>"').,;]+$/g, "");
  if (t.length > 254 || /\s/.test(t) || !EMAIL_RE.test(t)) return null;
  const [local] = t.split("@");
  if (local.length > 64 || local.startsWith(".") || local.endsWith(".") || local.includes("..")) return null;
  return t.toLowerCase();
}

async function handleEmailReply(ev: Record<string, unknown>, deps: ButtonDeps): Promise<ButtonOutcome> {
  // Only a reply that Whatsaff proved is to a Timeway message (context_source), never a bare text.
  if (ev.context_source !== "timeway" || !deps.findBookingByContextWamid || !deps.replaceEmailAndResend) {
    return { status: "ignored", reason: "not_timeway" };
  }
  const ctx = typeof ev.context_id === "string" && ev.context_id.length > 0 && ev.context_id.length <= 256 ? ev.context_id : null;
  if (!ctx) return { status: "ignored", reason: "no_context" };
  const from = normalizePhone(typeof ev.senderNumber === "string" ? `+${ev.senderNumber.replace(/^\+/, "")}` : null);
  if (!from) return { status: "ignored", reason: "no_sender" };
  const booking = await deps.findBookingByContextWamid(ctx);
  if (!booking) return { status: "ignored", reason: "no_booking" };
  const phones = booking.attendeePhones.map(normalizePhone).filter(Boolean);
  if (!phones.includes(from)) return { status: "rejected", reason: "sender_mismatch" };
  const T = TEXT[pickLang(booking.attendeeLocale)];
  const email = parseEmailReply(ev.textContent ?? ev.text);
  if (!email) {
    await deps.reply(from, T.emailInvalid).catch(() => undefined);
    return { status: "rejected", reason: "invalid_email" };
  }
  // Once only: a booking that already has a real attendee address is never overwritten or re-mailed.
  if (booking.attendeeEmail && booking.attendeeEmail.toLowerCase() !== PLACEHOLDER_ATTENDEE_EMAIL) {
    await deps.reply(from, T.emailAlready).catch(() => undefined);
    return { status: "done", action: "email", changed: false };
  }
  const ok = await deps.replaceEmailAndResend(booking.uid, email).catch(() => false);
  await deps.reply(from, ok ? T.emailDone(email) : T.emailFailed).catch(() => undefined);
  return ok ? { status: "done", action: "email", changed: true } : { status: "rejected", reason: "resend_failed" };
}

export async function handleButtonEvent(event: unknown, secret: string, deps: ButtonDeps): Promise<ButtonOutcome> {
  const ev = asRecord(event);
  const payload = typeof ev.interactive_id === "string" ? ev.interactive_id : null;
  if (!payload?.startsWith("tw:")) return payload ? { status: "ignored", reason: "not_timeway" } : handleEmailReply(ev, deps);
  const from = normalizePhone(typeof ev.senderNumber === "string" ? `+${ev.senderNumber.replace(/^\+/, "")}` : null);

  const v = verifyButtonPayload(payload, secret, deps.now());
  if (!v.ok) {
    if (v.reason === "expired" && from) await deps.reply(from, TEXT.en.expired).catch(() => undefined);
    return { status: "rejected", reason: v.reason };
  }

  const booking = await deps.findBooking(v.bookingUid);
  if (!booking) return { status: "rejected", reason: "booking_not_found" };
  // A forwarded reminder must not let a third party act on the booking.
  const phones = booking.attendeePhones.map(normalizePhone).filter(Boolean);
  if (!from || !phones.includes(from)) return { status: "rejected", reason: "sender_mismatch" };

  const T = TEXT[pickLang(booking.attendeeLocale)];
  const cancelled = booking.status === "CANCELLED" || booking.status === "REJECTED";

  if (v.action === "confirm") {
    if (cancelled) {
      await deps.reply(from, T.alreadyCancelled).catch(() => undefined);
      return { status: "done", action: "confirm", changed: false };
    }
    const meta = asRecord(booking.metadata);
    if (meta.waConfirmedAt) {
      await deps.reply(from, T.alreadyConfirmed).catch(() => undefined);
      return { status: "done", action: "confirm", changed: false };
    }
    await deps.markConfirmed(booking.uid, meta, deps.now());
    await deps.reply(from, T.confirmed).catch(() => undefined);
    return { status: "done", action: "confirm", changed: true };
  }

  if (v.action === "cancel") {
    if (cancelled) {
      await deps.reply(from, T.alreadyCancelled).catch(() => undefined);
      return { status: "done", action: "cancel", changed: false };
    }
    await deps.cancel(booking.uid, booking.attendeeEmail);
    await deps.reply(from, T.cancelled).catch(() => undefined);
    return { status: "done", action: "cancel", changed: true };
  }

  if (v.action === "email") {
    if (cancelled) {
      await deps.reply(from, T.alreadyCancelled).catch(() => undefined);
      return { status: "done", action: "email", changed: false };
    }
    await deps.reply(from, T.askEmail).catch(() => undefined);
    return { status: "done", action: "email", changed: false };
  }

  if (cancelled) {
    await deps.reply(from, T.alreadyCancelled).catch(() => undefined);
    return { status: "done", action: "reschedule", changed: false };
  }
  await deps.reply(from, T.reschedule(deps.rescheduleUrl(booking.uid))).catch(() => undefined);
  return { status: "done", action: "reschedule", changed: false };
}
