import { describe, expect, it } from "vitest";

import { SEED_WHATSAPP_WORKFLOW } from "../tw-onboarding/seed";
import {
  applyPhoneRequired,
  applyWaMetadata,
  defaultWaSettings,
  parseSenderChoice,
  parseWindows,
  readWaSettings,
  shouldSendAtWindow,
} from "./settings";

describe("wa settings", () => {
  it("defaults are the J3-2 default workflow", () => {
    const d = defaultWaSettings();
    expect(d).toMatchObject(SEED_WHATSAPP_WORKFLOW);
    expect(d.reminderWindows).not.toBe(SEED_WHATSAPP_WORKFLOW.reminderWindows);
  });
  it("reads defaults when nothing is stored and stored values when present", () => {
    expect(readWaSettings(null, null)).toEqual({ ...defaultWaSettings(), phoneRequired: false });
    const meta = { other: 1, twWhatsapp: { enabled: false, confirmation: false, reminderWindows: [60, 1440] } };
    const fields = [{ name: "attendeePhoneNumber", required: true, hidden: false }];
    expect(readWaSettings(meta, fields)).toEqual({
      enabled: false,
      confirmation: false,
      reminderWindows: [1440, 60],
      phoneRequired: true,
    });
  });
  it("validates windows", () => {
    expect(parseWindows([60, 1440, 60])).toEqual([1440, 60]);
    expect(parseWindows([])).toEqual([]);
    expect(parseWindows([0])).toBeNull();
    expect(parseWindows([1.5])).toBeNull();
    expect(parseWindows(["60"])).toBeNull();
    expect(parseWindows([60 * 24 * 15])).toBeNull();
    expect(parseWindows([1, 2, 3, 4, 5, 6])).toBeNull();
    expect(parseWindows("x")).toBeNull();
  });
  it("merges metadata without dropping other keys", () => {
    const out = applyWaMetadata({ keep: true }, { enabled: true, confirmation: false, reminderWindows: [30], phoneRequired: true });
    expect(out).toEqual({ keep: true, twWhatsapp: { enabled: true, confirmation: false, reminderWindows: [30] } });
  });
  it("adds or updates only the phone field", () => {
    const added = applyPhoneRequired([{ name: "title", required: true }], true);
    expect(added).toHaveLength(2);
    expect(added[1]).toMatchObject({ name: "attendeePhoneNumber", required: true, hidden: false });
    const updated = applyPhoneRequired(added, false);
    expect(updated[0]).toEqual({ name: "title", required: true });
    expect(updated[1]).toMatchObject({ required: false, hidden: false });
    expect(applyPhoneRequired(null, false)).toHaveLength(1);
  });
  it("parses the sender choice", () => {
    expect(parseSenderChoice({ mode: "shared" })).toEqual({ mode: "shared" });
    expect(parseSenderChoice({ mode: "own", phoneNumberId: " 123 " })).toEqual({ mode: "own", phoneNumberId: "123" });
    expect(parseSenderChoice({ mode: "own", phoneNumberId: "" })).toBeNull();
    expect(parseSenderChoice({ mode: "x" })).toBeNull();
    expect(parseSenderChoice(null)).toBeNull();
  });
});

describe("shouldSendAtWindow", () => {
  const env = [1440];
  const orgA = { twReminder60Min: true, twWhatsapp: { enabled: true, reminderWindows: [60] } };
  it("org A with [60] sends at 60 only", () => {
    expect(shouldSendAtWindow(orgA, 60, env)).toBe(true);
    expect(shouldSendAtWindow(orgA, 1440, env)).toBe(false);
  });
  it("org B with no setting gets nothing at 60, still gets env 1440", () => {
    for (const m of [null, {}, { twWhatsapp: { enabled: true } }]) {
      expect(shouldSendAtWindow(m, 60, env)).toBe(false);
      expect(shouldSendAtWindow(m, 1440, env)).toBe(true);
    }
  });
  it("enabled=false sends at no window", () => {
    const off = { twWhatsapp: { enabled: false, reminderWindows: [60] } };
    for (const w of [60, 1440]) expect(shouldSendAtWindow(off, w, env)).toBe(false);
  });
});
