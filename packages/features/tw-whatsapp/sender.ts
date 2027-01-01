import process from "node:process";

import { signButtonPayload, type ButtonAction } from "./payload";
import {
  BUTTON_ORDER,
  CANCELLED_TEMPLATE_NAME,
  CONFIRMATION_TEMPLATE_NAME,
  CONFIRMATION_V2_TEMPLATE_NAME,
  confirmationV2SendComponents,
  RESCHEDULED_TEMPLATE_NAME,
  noticeSendComponents,
  REMINDER_TEMPLATE_NAME,
  confirmationSendComponents,
  pickLang,
  reminderSendComponents,
} from "./templates";

// WC-TW-10a: Timeway -> Whatsaff POST /api/whatsapp/send (x-api-key). Shared sender number by default.
// Env (names only): WHATSAFF_API_URL, WHATSAFF_API_KEY, WHATSAFF_SENDER_PHONE_NUMBER_ID,
// TW_WA_PAYLOAD_SECRET, TW_WA_REMINDER_WINDOWS (minutes, comma list; default "1440").

const TIMEOUT_MS = 8000;

export type WhatsaffConfig = { apiUrl: string; apiKey: string; senderId: string; payloadSecret: string };

export function whatsaffConfigFromEnv(env: NodeJS.ProcessEnv = process.env): WhatsaffConfig | null {
  const apiUrl = env.WHATSAFF_API_URL?.trim();
  const apiKey = env.WHATSAFF_API_KEY?.trim();
  const senderId = env.WHATSAFF_SENDER_PHONE_NUMBER_ID?.trim();
  const payloadSecret = env.TW_WA_PAYLOAD_SECRET?.trim();
  if (!apiUrl || !apiKey || !senderId || !payloadSecret) return null;
  return { apiUrl: apiUrl.replace(/\/+$/, ""), apiKey, senderId, payloadSecret };
}

export function reminderWindowsFromEnv(env: NodeJS.ProcessEnv = process.env): number[] {
  const raw = env.TW_WA_REMINDER_WINDOWS?.trim() || "1440";
  return raw
    .split(",")
    .map((s) => Number(s.trim()))
    .filter((n) => Number.isInteger(n) && n > 0);
}

/** E.164 digits only; null when the value cannot be a phone number. */
export function normalizePhone(v: unknown): string | null {
  if (typeof v !== "string") return null;
  const d = v.replace(/[\s\-().]/g, "").replace(/^00/, "+");
  if (!/^\+?\d{8,15}$/.test(d)) return null;
  return d.replace(/^\+/, "");
}

type FetchLike = (url: string, init: RequestInit) => Promise<{ ok: boolean; status: number; json(): Promise<unknown> }>;

export async function whatsaffSend(
  cfg: WhatsaffConfig,
  body: Record<string, unknown>,
  fetchImpl: FetchLike = fetch as unknown as FetchLike
): Promise<{ ok: boolean; status: number; messageId?: string }> {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  try {
    const res = await fetchImpl(`${cfg.apiUrl}/api/whatsapp/send`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-api-key": cfg.apiKey },
      body: JSON.stringify({ whatsapp_phone_number_id: cfg.senderId, ...body }),
      signal: ctrl.signal,
    });
    const json = (await res.json().catch(() => ({}))) as { data?: { id?: string; messageId?: string; wa_message_id?: string } };
    return { ok: res.ok, status: res.status, messageId: json?.data?.wa_message_id ?? json?.data?.id ?? json?.data?.messageId };
  } finally {
    clearTimeout(t);
  }
}

export type ReminderBooking = {
  uid: string;
  title: string;
  /** Event type title; the stored booking title mixes languages ("Team call بين A وB"), so the reminder rebuilds it per language. */
  eventTitle?: string | null;
  startTime: Date;
  /** Organizer (host) display name; folded into body param {{2}} so the approved 3-param templates stay valid. */
  hostName?: string | null;
  attendee: { name: string | null; phone: string | null; locale: string | null; timeZone: string; email?: string | null };
};

/** The address Timeway stores on WhatsApp-only bookings until the attendee supplies theirs. */
export const PLACEHOLDER_ATTENDEE_EMAIL = "info@awstreams.com";

/** Only a booking still on the placeholder address asks for an email (v2 button or v1 follow-up text). */
export const hasPlaceholderEmail = (email: string | null | undefined): boolean =>
  !!email && email.trim().toLowerCase() === PLACEHOLDER_ATTENDEE_EMAIL;

export function formatWhen(start: Date, timeZone: string, lang: "en" | "ar"): string {
  try {
    const s = new Intl.DateTimeFormat(lang === "ar" ? "ar-EG" : "en-GB", {
      timeZone,
      weekday: "short",
      day: "numeric",
      month: "short",
      hour: "2-digit",
      minute: "2-digit",
    }).format(start);
    return `${s} (${timeZone})`;
  } catch {
    return start.toISOString();
  }
}

/** Body param {{2}}: "<title> with <host>" (AR: "مع"); just the title when the host is unknown. */
export function titleWithHost(title: string, hostName: string | null | undefined, lang: "en" | "ar"): string {
  const h = (hostName ?? "").trim();
  return h ? `${title} ${lang === "ar" ? "مع" : "with"} ${h}` : title;
}

/** Builds the Whatsaff send body for one attendee reminder; null when there is no usable phone. */
export function buildReminderSend(b: ReminderBooking, payloadSecret: string): Record<string, unknown> | null {
  const phone = normalizePhone(b.attendee.phone);
  if (!phone) return null;
  const lang = pickLang(b.attendee.locale);
  // Buttons stop working when the meeting starts; a late tap gets the "expired" reply.
  const payloads = Object.fromEntries(
    BUTTON_ORDER.map((action) => [action, signButtonPayload({ action, bookingUid: b.uid, expiresAt: b.startTime }, payloadSecret)])
  ) as Record<ButtonAction, string>;
  return {
    contact_no: phone,
    messageType: "template",
    templateName: REMINDER_TEMPLATE_NAME,
    languageCode: lang,
    templateComponents: reminderSendComponents(
      { name: b.attendee.name || (lang === "ar" ? "عميلنا" : "there"), title: titleWithHost(b.eventTitle?.trim() || b.title, b.hostName, lang), when: formatWhen(b.startTime, b.attendee.timeZone, lang) },
      payloads
    ),
    // Ledger tag (WC-TW-9d meta_message_ledger.callback_ref -> source "timeway").
    biz_opaque_callback_data: `tw:${b.uid}`,
  };
}

/** What the attendee will actually read: language, rendered title and date, pulled from the built send body. */
export function renderedFields(body: Record<string, unknown>): { template: unknown; lang: unknown; title: string | null; when: string | null } {
  const comps = (body.templateComponents ?? []) as Array<{ type?: string; parameters?: Array<{ text?: string }> }>;
  const p = comps.find((c) => c.type === "body")?.parameters ?? [];
  return { template: body.templateName ?? null, lang: body.languageCode ?? null, title: p[1]?.text ?? null, when: p[2]?.text ?? null };
}

export async function sendWhatsappReminder(
  b: ReminderBooking,
  cfg: WhatsaffConfig | null = whatsaffConfigFromEnv(),
  fetchImpl?: FetchLike
): Promise<"sent" | "skipped" | "failed"> {
  if (!cfg) return "skipped";
  const body = buildReminderSend(b, cfg.payloadSecret);
  if (!body) {
    console.log(`tw-wa-reminder send_skipped ${JSON.stringify({ reason: "no_usable_phone" })}`);
    return "skipped";
  }
  const res = await whatsaffSend(cfg, body, fetchImpl);
  console.log(
    `tw-wa-reminder whatsaff_response ${JSON.stringify({ status: res.status, ok: res.ok, messageId: res.messageId ?? null, sender: cfg.senderId, bookingUid: b.uid, ...renderedFields(body) })}`
  );
  return res.ok ? "sent" : "failed";
}

/** Builds the Whatsaff send body for the booking-created confirmation; null when there is no usable phone. */
export function buildConfirmationSend(
  b: ReminderBooking & { joinUrl?: string | null },
  payloadSecret: string,
  opts: { v2?: boolean } = {}
): Record<string, unknown> | null {
  const phone = normalizePhone(b.attendee.phone);
  if (!phone) return null;
  const lang = pickLang(b.attendee.locale);
  const sign = (action: ButtonAction) => signButtonPayload({ action, bookingUid: b.uid, expiresAt: b.startTime }, payloadSecret);
  const body = {
    business: b.hostName?.trim() || "Timeway",
    title: b.eventTitle?.trim() || b.title,
    when: formatWhen(b.startTime, b.attendee.timeZone, lang),
    link: b.joinUrl?.trim() || "-",
  };
  return {
    contact_no: phone,
    messageType: "template",
    templateName: opts.v2 ? CONFIRMATION_V2_TEMPLATE_NAME : CONFIRMATION_TEMPLATE_NAME,
    languageCode: lang,
    templateComponents: opts.v2
      ? confirmationV2SendComponents(body, { reschedule: sign("reschedule"), email: sign("email") })
      : confirmationSendComponents(body, sign("reschedule")),
    // Same ledger tag as reminders: one send = one ledger row = one message against the allowance.
    biz_opaque_callback_data: `tw:${b.uid}`,
  };
}

/** One send per created booking; logs rendered title, date and language (same fields as the reminder line). */
export const EMAIL_FOLLOWUP_TEXT: Record<"en" | "ar", string> = {
  en: "Want the calendar invite by email? Reply to this message with your email address.",
  ar: "تريد دعوة التقويم على بريدك؟ أرسل بريدك الإلكتروني في رد على هذه الرسالة.",
};

/**
 * v2 (adds the "Send the invite to my email" button) goes out only when TW_WA_CONFIRMATION_V2=approved.
 * Whoever sees both languages APPROVED on the sending WABA (Gemora 1598641208481150) flips that Coolify env;
 * until then v1 goes out followed by a plain text asking for the email.
 */
export const confirmationV2Approved = (env: NodeJS.ProcessEnv = process.env): boolean => env.TW_WA_CONFIRMATION_V2?.trim() === "approved";

/** One send per created booking; logs rendered title, date and language (same fields as the reminder line). */
export async function sendWhatsappConfirmation(
  b: ReminderBooking & { joinUrl?: string | null },
  cfg: WhatsaffConfig | null = whatsaffConfigFromEnv(),
  fetchImpl?: FetchLike,
  opts: { v2?: boolean; recordWamid?: (uid: string, wamid: string) => Promise<unknown> } = {}
): Promise<"sent" | "skipped" | "failed"> {
  if (!cfg) return "skipped";
  const needsEmail = hasPlaceholderEmail(b.attendee.email);
  // v2 (email button) and the v1 follow-up apply only to placeholder-email bookings; a real address gets the plain v1 confirmation.
  const v2 = needsEmail && (opts.v2 ?? confirmationV2Approved());
  const body = buildConfirmationSend(b, cfg.payloadSecret, { v2 });
  if (!body) {
    console.log(`tw-wa-confirmation send_skipped ${JSON.stringify({ reason: "no_usable_phone", bookingUid: b.uid })}`);
    return "skipped";
  }
  const res = await whatsaffSend(cfg, body, fetchImpl);
  console.log(
    `tw-wa-confirmation whatsaff_response ${JSON.stringify({ status: res.status, ok: res.ok, messageId: res.messageId ?? null, sender: cfg.senderId, bookingUid: b.uid, v2, ...renderedFields(body) })}`
  );
  if (res.ok && res.messageId) await opts.recordWamid?.(b.uid, res.messageId).catch(() => undefined);
  if (res.ok && !v2 && needsEmail) {
    // v1 has no email button: ask in plain text. Best effort; never changes the confirmation outcome.
    const text = await whatsaffSend(
      cfg,
      { contact_no: body.contact_no, messageType: "text", messageText: EMAIL_FOLLOWUP_TEXT[pickLang(b.attendee.locale)], biz_opaque_callback_data: `tw:${b.uid}` },
      fetchImpl
    );
    console.log(`tw-wa-confirmation email_followup ${JSON.stringify({ status: text.status, ok: text.ok, messageId: text.messageId ?? null, bookingUid: b.uid })}`);
    if (text.ok && text.messageId) await opts.recordWamid?.(b.uid, text.messageId).catch(() => undefined);
  }
  return res.ok ? "sent" : "failed";
}

export type NoticeKind = "rescheduled" | "cancelled";

/** Send body for a reschedule/cancel notice (t_9497ddcc); null when there is no usable phone. Language follows the booker. */
export function buildNoticeSend(kind: NoticeKind, b: ReminderBooking): Record<string, unknown> | null {
  const phone = normalizePhone(b.attendee.phone);
  if (!phone) return null;
  const lang = pickLang(b.attendee.locale);
  return {
    contact_no: phone,
    messageType: "template",
    templateName: kind === "rescheduled" ? RESCHEDULED_TEMPLATE_NAME : CANCELLED_TEMPLATE_NAME,
    languageCode: lang,
    templateComponents: noticeSendComponents({
      business: b.hostName?.trim() || "Timeway",
      title: b.eventTitle?.trim() || b.title,
      when: formatWhen(b.startTime, b.attendee.timeZone, lang),
    }),
    biz_opaque_callback_data: `tw:${b.uid}`,
  };
}

export async function sendWhatsappNotice(
  kind: NoticeKind,
  b: ReminderBooking,
  cfg: WhatsaffConfig | null = whatsaffConfigFromEnv(),
  fetchImpl?: FetchLike
): Promise<"sent" | "skipped" | "failed"> {
  if (!cfg) return "skipped";
  const body = buildNoticeSend(kind, b);
  if (!body) {
    console.log(`tw-wa-${kind} send_skipped ${JSON.stringify({ reason: "no_usable_phone", bookingUid: b.uid })}`);
    return "skipped";
  }
  const res = await whatsaffSend(cfg, body, fetchImpl);
  console.log(
    `tw-wa-${kind} whatsaff_response ${JSON.stringify({ status: res.status, ok: res.ok, messageId: res.messageId ?? null, sender: cfg.senderId, bookingUid: b.uid, ...renderedFields(body) })}`
  );
  return res.ok ? "sent" : "failed";
}

/** Shared by the reschedule and cancel handlers: maps a CalendarEvent to the first attendee's notice. Never throws. */
export async function sendNoticeForEvent(
  kind: NoticeKind,
  evt: {
    uid?: string | null;
    title: string;
    type?: string | null;
    eventTypeId?: number | null;
    /** Real event-type title (never the slug in `type`). Resolved from eventTypeId when absent. */
    eventTypeTitle?: string | null;
    startTime: string;
    organizer?: { name?: string | null } | null;
    attendees?: Array<{ name?: string | null; phoneNumber?: string | null; timeZone: string; language?: { locale?: string | null } | null }>;
    responses?: unknown;
  },
  cfg: WhatsaffConfig | null = whatsaffConfigFromEnv(),
  fetchImpl?: FetchLike
): Promise<"sent" | "skipped" | "failed"> {
  const a = evt.attendees?.[0];
  if (!cfg || !a || !evt.uid) return "skipped";
  let eventTitle = evt.eventTypeTitle?.trim() || null;
  if (!eventTitle && evt.eventTypeId) {
    try {
      const { default: prisma } = await import("@calcom/prisma");
      const row = await prisma.eventType.findUnique({ where: { id: evt.eventTypeId }, select: { title: true } });
      eventTitle = row?.title?.trim() || null;
    } catch {
      eventTitle = null; // falls back to the booking title in buildNoticeSend, never the slug
    }
  }
  const responses = (evt.responses ?? {}) as Record<string, { value?: unknown } | undefined>;
  const respPhone = responses.attendeePhoneNumber?.value;
  return sendWhatsappNotice(
    kind,
    {
      uid: evt.uid,
      title: evt.title,
      eventTitle,
      startTime: new Date(evt.startTime),
      hostName: evt.organizer?.name ?? null,
      attendee: {
        name: a.name ?? null,
        phone: a.phoneNumber ?? (typeof respPhone === "string" ? respPhone : null),
        locale: a.language?.locale ?? null,
        timeZone: a.timeZone,
      },
    },
    cfg,
    fetchImpl
  );
}
