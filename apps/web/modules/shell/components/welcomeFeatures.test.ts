import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { WELCOME_FEATURES, welcomeFeaturesFor } from "./welcomeFeatures";

const ar = JSON.parse(
  readFileSync(path.resolve(__dirname, "../../../../../packages/i18n/locales/ar/common.json"), "utf8")
) as Record<string, string>;
const en = JSON.parse(
  readFileSync(path.resolve(__dirname, "../../../../../packages/i18n/locales/en/common.json"), "utf8")
) as Record<string, string>;

describe("welcome modal feature list", () => {
  it("no longer lists Timeway phone agent or Timeway Video", () => {
    expect(WELCOME_FEATURES).not.toContain("timeway_phone_agent");
    expect(WELCOME_FEATURES).not.toContain("timeway_video");
  });
  it("lists Camv", () => {
    expect(WELCOME_FEATURES).toContain("camv_video_rooms");
    expect(en.camv_video_rooms).toBe("Camv");
  });
  it("every listed feature has an English string", () => {
    for (const key of WELCOME_FEATURES) expect(en[key]).toBeTruthy();
  });
  it("makes no plan-specific 'unlimited' promise, in English or Arabic", () => {
    for (const key of WELCOME_FEATURES) {
      expect(en[key]).not.toMatch(/unlimited/i);
      expect(ar[key]).toBeTruthy();
      expect(ar[key]).not.toContain("غير محدود");
    }
  });
  it("states the R-181 WhatsApp allowance, definition, overage and SMS coming", () => {
    expect(en.welcome_whatsapp_allowance).toContain("Pro 300");
    expect(en.welcome_whatsapp_allowance).toContain("Team 1,500");
    expect(en.welcome_whatsapp_message_definition).toContain("one delivered template or reply");
    expect(en.welcome_whatsapp_overage).toContain("$0.06");
    expect(en.welcome_sms_coming.toLowerCase()).toContain("coming");
    for (const k of [
      "welcome_whatsapp_allowance",
      "welcome_whatsapp_message_definition",
      "welcome_whatsapp_overage",
      "welcome_sms_coming",
    ]) {
      expect(ar[k], k).toBeTruthy();
    }
  });
  it("Free does not promise unlimited calendars or event types, and states the plan limits (EN+AR)", () => {
    const ar = JSON.parse(
      readFileSync(path.resolve(__dirname, "../../../../../packages/i18n/locales/ar/common.json"), "utf8")
    ) as Record<string, string>;
    const free = welcomeFeaturesFor("free");
    expect(free).not.toContain("unlimited_calendars");
    expect(free).not.toContain("unlimited_event_types");
    expect(free[0]).toBe("onboarding_plan_free_description");
    expect(en.onboarding_plan_free_description).toContain("1 seat, 1 booking page");
    for (const k of free) expect(en[k], k).toBeTruthy();
    expect(ar.onboarding_plan_free_description).toContain("صفحة حجز واحدة");
  });
  it("paid and unknown plans keep the full list", () => {
    for (const p of ["pro", "team", undefined, null])
      expect(welcomeFeaturesFor(p)).toEqual([...WELCOME_FEATURES]);
  });
});
