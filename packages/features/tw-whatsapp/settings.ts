import { isWindowAllowedByOptIn } from "./reminderOptIn";
import { SEED_PHONE_FIELD, SEED_WHATSAPP_WORKFLOW } from "../tw-onboarding/seed";

// J6: per-event-type WhatsApp reminder settings. Stored in eventType.metadata.twWhatsapp (J3-2 shape) and
// the attendeePhoneNumber booking field. Defaults come from the J3-2 default workflow (SEED_WHATSAPP_WORKFLOW),
// never redefined here. Sending is unchanged: the existing cron in reminders.ts / sender.ts.

export const MAX_WINDOWS = 5;
export const MAX_WINDOW_MINUTES = 60 * 24 * 14;

export type WaEventSettings = {
  enabled: boolean;
  confirmation: boolean;
  reminderWindows: number[];
  phoneRequired: boolean;
};

export const defaultWaSettings = (): WaEventSettings => ({
  enabled: SEED_WHATSAPP_WORKFLOW.enabled,
  confirmation: SEED_WHATSAPP_WORKFLOW.confirmation,
  reminderWindows: [...SEED_WHATSAPP_WORKFLOW.reminderWindows],
  phoneRequired: SEED_PHONE_FIELD.required,
});

type Rec = Record<string, unknown>;
const isRec = (v: unknown): v is Rec => typeof v === "object" && v !== null && !Array.isArray(v);
const PHONE = SEED_PHONE_FIELD.name;

/** Validates and normalises user input: integer minutes, 1..14 days, unique, sorted descending, max 5. */
export function parseWindows(input: unknown): number[] | null {
  if (!Array.isArray(input)) return null;
  const out = new Set<number>();
  for (let i = 0; i < input.length; i++) {
    const v: unknown = input[i];
    if (typeof v !== "number" || !Number.isInteger(v) || v < 1 || v > MAX_WINDOW_MINUTES) return null;
    out.add(v);
  }
  if (out.size > MAX_WINDOWS) return null;
  return Array.from(out).sort((a, b) => b - a);
}

export function readWaSettings(metadata: unknown, bookingFields: unknown): WaEventSettings {
  const d = defaultWaSettings();
  const wa = isRec(metadata) && isRec(metadata.twWhatsapp) ? metadata.twWhatsapp : null;
  const field = Array.isArray(bookingFields)
    ? (bookingFields.find((f) => isRec(f) && f.name === PHONE) as Rec | undefined)
    : undefined;
  return {
    enabled: typeof wa?.enabled === "boolean" ? wa.enabled : d.enabled,
    confirmation: typeof wa?.confirmation === "boolean" ? wa.confirmation : d.confirmation,
    reminderWindows: parseWindows(wa?.reminderWindows) ?? d.reminderWindows,
    // No stored phone field = the code default (optional, hidden) applies; report that truthfully.
    phoneRequired: field ? field.required === true && field.hidden !== true : false,
  };
}

/** Merges the settings into existing metadata (other keys untouched). */
export function applyWaMetadata(metadata: unknown, s: WaEventSettings): Rec {
  const base = isRec(metadata) ? metadata : {};
  return {
    ...base,
    twWhatsapp: { enabled: s.enabled, confirmation: s.confirmation, reminderWindows: s.reminderWindows },
  };
}

/** Sets the phone field's required flag, adding the J3-2 system field when none is stored; other fields untouched. */
export function applyPhoneRequired(bookingFields: unknown, required: boolean): Rec[] {
  const fields = Array.isArray(bookingFields) ? (bookingFields as Rec[]) : [];
  const has = fields.some((f) => isRec(f) && f.name === PHONE);
  if (!has) {
    return [
      ...fields,
      { ...SEED_PHONE_FIELD, sources: SEED_PHONE_FIELD.sources.map((x) => ({ ...x })), required, hidden: false },
    ];
  }
  return fields.map((f) => (isRec(f) && f.name === PHONE ? { ...f, required, hidden: false } : f));
}

export type SenderChoice = { mode: "shared" } | { mode: "own"; phoneNumberId: string };

export function parseSenderChoice(input: unknown): SenderChoice | null {
  if (!isRec(input)) return null;
  if (input.mode === "shared") return { mode: "shared" };
  if (input.mode === "own" && typeof input.phoneNumberId === "string" && input.phoneNumberId.trim())
    return { mode: "own", phoneNumberId: input.phoneNumberId.trim() };
  return null;
}

// WA-METER-c: the 60-minute reminder is a per-event-type opt-in, default off. Only a stored reminderWindows array
// that lists it enables it; the env windows (TW_WA_REMINDER_WINDOWS) never switch it on for event types that did not opt in.
export const HOUR_REMINDER_MIN = 60;

// J6: per-booking window filter used by the reminders cron. A stored reminderWindows array restricts the
// event to those windows; no stored array = only the env windows apply (never another org's windows).
export function shouldSendAtWindow(metadata: unknown, windowMin: number, envWindows: number[]): boolean {
  if (!isWindowAllowedByOptIn(windowMin, metadata)) return false;
  const wa = (metadata as { twWhatsapp?: { enabled?: unknown; reminderWindows?: unknown } } | null)?.twWhatsapp;
  if (wa?.enabled === false) return false;
  if (Array.isArray(wa?.reminderWindows)) return wa.reminderWindows.includes(windowMin);
  if (windowMin === HOUR_REMINDER_MIN) return false;
  return envWindows.includes(windowMin);
}

/** Toggles the 60-minute reminder in a stored window list, keeping the others (sorted descending, capped). */
export function withHourReminder(windows: number[], on: boolean): number[] {
  const rest = windows.filter((w) => w !== HOUR_REMINDER_MIN);
  return (on ? [...rest, HOUR_REMINDER_MIN] : rest).sort((a, b) => b - a).slice(0, MAX_WINDOWS);
}
