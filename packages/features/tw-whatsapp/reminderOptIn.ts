export const ONE_HOUR_REMINDER_MINUTES = 60;

/** R-181: the 60-minute reminder is opt-in per event type; unset or any non-true value means off. */
export function isOneHourReminderEnabled(metadata: unknown): boolean {
  return (metadata as { twReminder60Min?: unknown } | null | undefined)?.twReminder60Min === true;
}

/** Confirmation and 24 h windows are unaffected; only the 60-minute window is gated. */
export function isWindowAllowedByOptIn(windowMin: number, metadata: unknown): boolean {
  return windowMin !== ONE_HOUR_REMINDER_MINUTES || isOneHourReminderEnabled(metadata);
}
