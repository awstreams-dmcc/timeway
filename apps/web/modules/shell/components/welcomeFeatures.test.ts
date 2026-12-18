import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { WELCOME_FEATURES } from "./welcomeFeatures";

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
});
