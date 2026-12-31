import type { ButtonAction } from "./payload";

// WC-TW-10a: one UTILITY template, two languages. Button order is the payload index Meta expects
// at send time (components[].index), so it must match BUTTON_ORDER.
export const REMINDER_TEMPLATE_NAME = "tw_booking_reminder_v1";
// Reminder template buttons (tw_booking_reminder_v1). The "email" action is not a reminder button.
export const BUTTON_ORDER: readonly ButtonAction[] = ["confirm", "reschedule", "cancel"];
// Confirmation v2 buttons: [Need to change? -> reschedule, Send the invite to my email -> email].
export const CONFIRMATION_V2_BUTTON_ORDER: readonly ButtonAction[] = ["reschedule", "email"];
export type ReminderLang = "en" | "ar";

type TemplateDef = {
  name: string;
  language: ReminderLang;
  category: "UTILITY";
  components: Array<Record<string, unknown>>;
};

const EXAMPLE = ["Sara", "Consultation", "Tue 4 Nov, 10:00 (Asia/Riyadh)"];

const BODY: Record<ReminderLang, string> = {
  en: "Hi {{1}}, this is a reminder of your booking: {{2}} on {{3}}. Please confirm, reschedule or cancel below.",
  ar: "مرحباً {{1}}، نذكّرك بموعدك: {{2}} بتاريخ {{3}}. يرجى التأكيد أو إعادة الجدولة أو الإلغاء من الأزرار أدناه.",
};

export const BUTTON_TEXT: Record<ReminderLang, Record<ButtonAction, string>> = {
  en: { confirm: "Confirm", reschedule: "Reschedule", cancel: "Cancel", email: "Send the invite to my email" },
  ar: { confirm: "تأكيد", reschedule: "إعادة جدولة", cancel: "إلغاء", email: "أرسل الدعوة إلى بريدي" },
};

const FOOTER: Record<ReminderLang, string> = { en: "Timeway", ar: "Timeway" };

export function reminderTemplate(language: ReminderLang): TemplateDef {
  return {
    name: REMINDER_TEMPLATE_NAME,
    language,
    category: "UTILITY",
    components: [
      { type: "BODY", text: BODY[language], example: { body_text: [EXAMPLE] } },
      { type: "FOOTER", text: FOOTER[language] },
      {
        type: "BUTTONS",
        buttons: BUTTON_ORDER.map((a) => ({ type: "QUICK_REPLY", text: BUTTON_TEXT[language][a] })),
      },
    ],
  };
}

export const ALL_REMINDER_TEMPLATES: TemplateDef[] = [reminderTemplate("en"), reminderTemplate("ar")];

export const pickLang = (locale: string | null | undefined): ReminderLang =>
  (locale ?? "").toLowerCase().startsWith("ar") ? "ar" : "en";

/** Send-time components: 3 body params + one signed payload per quick-reply button, in BUTTON_ORDER. */
export function reminderSendComponents(
  body: { name: string; title: string; when: string },
  payloads: Record<ButtonAction, string>
): Array<Record<string, unknown>> {
  // Meta rejects empty params and newlines/tabs/4+ spaces inside a body parameter.
  const clean = (s: string) => s.replace(/[\n\t]+/g, " ").replace(/ {4,}/g, "   ").trim().slice(0, 200) || "-";
  return [
    {
      type: "body",
      parameters: [body.name, body.title, body.when].map((text) => ({ type: "text", text: clean(text) })),
    },
    ...BUTTON_ORDER.map((a, i) => ({
      type: "button",
      sub_type: "quick_reply",
      index: String(i),
      parameters: [{ type: "payload", payload: payloads[a] }],
    })),
  ];
}

// t_4998b64c: booking-created confirmation. UTILITY (CM.3/R-181), already APPROVED on the Gemora WABA (Ahmed 2026-12-18:
// do not create or submit). This mirrors the approved text: {{1}} business/host, {{2}} event title, {{3}} when,
// {{4}} join link, one quick-reply button ("Need to change?" -> reschedule payload).
export const CONFIRMATION_TEMPLATE_NAME = "tw_booking_confirmation_v1";

const CONFIRMATION_EXAMPLE = ["Gemora Clinic", "Consultation", "Tue 4 Nov, 10:00 (Asia/Riyadh)", "https://timeway.co/booking/abc123"];

const CONFIRMATION_BODY: Record<ReminderLang, string> = {
  en: "Your booking with {{1}} is confirmed: {{2}} on {{3}}. Join link: {{4}} We look forward to seeing you.",
  ar: "تم تأكيد حجزك مع {{1}}: {{2}} بتاريخ {{3}}. رابط الانضمام: {{4}} نتطلع لرؤيتك.",
};

const CONFIRMATION_BUTTON: Record<ReminderLang, string> = { en: "Need to change?", ar: "هل تحتاج إلى تغيير؟" };

export function confirmationTemplate(language: ReminderLang): TemplateDef {
  return {
    name: CONFIRMATION_TEMPLATE_NAME,
    language,
    category: "UTILITY",
    components: [
      { type: "BODY", text: CONFIRMATION_BODY[language], example: { body_text: [CONFIRMATION_EXAMPLE] } },
      { type: "FOOTER", text: FOOTER[language] },
      { type: "BUTTONS", buttons: [{ type: "QUICK_REPLY", text: CONFIRMATION_BUTTON[language] }] },
    ],
  };
}

export const ALL_CONFIRMATION_TEMPLATES: TemplateDef[] = [confirmationTemplate("en"), confirmationTemplate("ar")];

export function confirmationSendComponents(
  body: { business: string; title: string; when: string; link: string },
  changePayload: string
): Array<Record<string, unknown>> {
  const clean = (s: string) => s.replace(/[\n\t]+/g, " ").replace(/ {4,}/g, "   ").trim().slice(0, 200) || "-";
  return [
    { type: "body", parameters: [body.business, body.title, body.when, body.link].map((text) => ({ type: "text", text: clean(text) })) },
    { type: "button", sub_type: "quick_reply", index: "0", parameters: [{ type: "payload", payload: changePayload }] },
  ];
}


// t_0d0c93e6: confirmation v2 = v1 body + a second quick-reply "Send the invite to my email". Submitted to Meta on the
// Gemora WABA (en 1177896855224501, ar 1518208917077944). Sent only when TW_WA_CONFIRMATION_V2=approved (set after Meta
// APPROVED); until then v1 keeps going out unchanged.
export const CONFIRMATION_V2_TEMPLATE_NAME = "tw_booking_confirmation_v2";
const CONFIRMATION_V2_BUTTON_2: Record<ReminderLang, string> = { en: "Send the invite to my email", ar: "أرسل الدعوة إلى بريدي" };

export function confirmationV2Template(language: ReminderLang): TemplateDef {
  return {
    name: CONFIRMATION_V2_TEMPLATE_NAME,
    language,
    category: "UTILITY",
    components: [
      { type: "BODY", text: CONFIRMATION_BODY[language], example: { body_text: [CONFIRMATION_EXAMPLE] } },
      { type: "FOOTER", text: FOOTER[language] },
      {
        type: "BUTTONS",
        buttons: [CONFIRMATION_BUTTON[language], CONFIRMATION_V2_BUTTON_2[language]].map((text) => ({ type: "QUICK_REPLY", text })),
      },
    ],
  };
}

export const ALL_CONFIRMATION_V2_TEMPLATES: TemplateDef[] = [confirmationV2Template("en"), confirmationV2Template("ar")];

export function confirmationV2SendComponents(
  body: { business: string; title: string; when: string; link: string },
  payloads: { reschedule: string; email: string }
): Array<Record<string, unknown>> {
  const [first, ...rest] = confirmationSendComponents(body, payloads.reschedule);
  return [
    first,
    ...rest,
    { type: "button", sub_type: "quick_reply", index: "1", parameters: [{ type: "payload", payload: payloads.email }] },
  ];
}

// t_9497ddcc (TW-J5): reschedule + cancel notices. UTILITY, EN+AR, no buttons (nothing left to act on).
// Variables never end the body (Meta rejects that). {{1}} business/host, {{2}} event title, {{3}} when.
export const RESCHEDULED_TEMPLATE_NAME = "tw_booking_rescheduled_v1";
export const CANCELLED_TEMPLATE_NAME = "tw_booking_cancelled_v1";

const NOTICE_EXAMPLE = ["Gemora Clinic", "Consultation", "Tue 4 Nov, 10:00 (Asia/Riyadh)"];

const RESCHEDULED_BODY: Record<ReminderLang, string> = {
  en: "Your booking with {{1}} has been rescheduled: {{2}} is now on {{3}}. Please check your email for the updated details.",
  ar: "تمت إعادة جدولة حجزك مع {{1}}: {{2}} أصبح بتاريخ {{3}}. يرجى مراجعة بريدك الإلكتروني للاطلاع على التفاصيل المحدّثة.",
};

const CANCELLED_BODY: Record<ReminderLang, string> = {
  en: "Your booking with {{1}} has been cancelled: {{2}} on {{3}}. If this is unexpected, please contact the business.",
  ar: "تم إلغاء حجزك مع {{1}}: {{2}} بتاريخ {{3}}. إذا لم يكن ذلك متوقعاً، يرجى التواصل مع النشاط التجاري.",
};

function noticeTemplate(name: string, bodies: Record<ReminderLang, string>, language: ReminderLang): TemplateDef {
  return {
    name,
    language,
    category: "UTILITY",
    components: [
      { type: "BODY", text: bodies[language], example: { body_text: [NOTICE_EXAMPLE] } },
      { type: "FOOTER", text: FOOTER[language] },
    ],
  };
}

export const rescheduledTemplate = (l: ReminderLang) => noticeTemplate(RESCHEDULED_TEMPLATE_NAME, RESCHEDULED_BODY, l);
export const cancelledTemplate = (l: ReminderLang) => noticeTemplate(CANCELLED_TEMPLATE_NAME, CANCELLED_BODY, l);
export const ALL_RESCHEDULED_TEMPLATES: TemplateDef[] = [rescheduledTemplate("en"), rescheduledTemplate("ar")];
export const ALL_CANCELLED_TEMPLATES: TemplateDef[] = [cancelledTemplate("en"), cancelledTemplate("ar")];

export function noticeSendComponents(body: { business: string; title: string; when: string }): Array<Record<string, unknown>> {
  const clean = (s: string) => s.replace(/[\n\t]+/g, " ").replace(/ {4,}/g, "   ").trim().slice(0, 200) || "-";
  return [{ type: "body", parameters: [body.business, body.title, body.when].map((text) => ({ type: "text", text: clean(text) })) }];
}
