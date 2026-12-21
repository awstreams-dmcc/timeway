import { describe, expect, it } from "vitest";
import { isOneHourReminderEnabled, isWindowAllowedByOptIn } from "./reminderOptIn";
import { shouldSendAtWindow } from "./settings";

describe("60-minute reminder opt-in (R-181)", () => {
  it("is off when the flag is unset, null or false", () => {
    for (const m of [null, undefined, {}, { twReminder60Min: false }, { twReminder60Min: "true" }]) {
      expect(isOneHourReminderEnabled(m)).toBe(false);
      expect(isWindowAllowedByOptIn(60, m)).toBe(false);
    }
  });

  it("is on only when the flag is true", () => {
    expect(isOneHourReminderEnabled({ twReminder60Min: true })).toBe(true);
    expect(isWindowAllowedByOptIn(60, { twReminder60Min: true })).toBe(true);
  });

  it("never gates the 24 h window", () => {
    for (const m of [null, {}, { twReminder60Min: false }, { twReminder60Min: true }]) {
      expect(isWindowAllowedByOptIn(1440, m)).toBe(true);
    }
  });

  it("WhatsApp window filter honours the flag for 60 and leaves 1440 alone", () => {
    expect(shouldSendAtWindow(null, 60, [1440, 60])).toBe(false);
    expect(shouldSendAtWindow({ twReminder60Min: false }, 60, [1440, 60])).toBe(false);
    expect(shouldSendAtWindow({ twReminder60Min: true }, 60, [1440, 60])).toBe(true);
    expect(shouldSendAtWindow({ twReminder60Min: true, twWhatsapp: { enabled: false } }, 60, [60])).toBe(
      false
    );
    expect(shouldSendAtWindow(null, 1440, [1440, 60])).toBe(true);
    expect(
      shouldSendAtWindow({ twReminder60Min: false, twWhatsapp: { reminderWindows: [1440, 60] } }, 60, [])
    ).toBe(false);
  });
});
