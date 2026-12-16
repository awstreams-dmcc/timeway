import { describe, expect, it } from "vitest";
import ar from "../../../packages/i18n/locales/ar/common.json";
import en from "../../../packages/i18n/locales/en/common.json";
import { TW_ERROR_KEYS, translateTwError } from "./tw-error-i18n";

const A = ar as unknown as Record<string, string>;
const E = en as unknown as Record<string, string>;

describe("TW screen strings in Arabic (J2)", () => {
  it("every mapped server message equals its English key text and has Arabic", () => {
    for (const [message, key] of Object.entries(TW_ERROR_KEYS)) {
      expect(E[key]).toBe(message);
      expect(A[key]).toMatch(/[\u0600-\u06FF]/);
    }
  });
  it("translates known messages and passes unknown ones through", () => {
    const t = (k: string) => A[k];
    expect(translateTwError(t, "Unknown role")).toBe("دور غير معروف");
    expect(translateTwError(t, "other")).toBe("other");
  });
  it("every tw_ and onboarding_plan_ key has Arabic text, brand names aside", () => {
    const keys = Object.keys(E).filter((k) => k.startsWith("tw_") || k.startsWith("onboarding_plan_"));
    expect(keys.length).toBeGreaterThan(60);
    for (const k of keys) {
      expect(A[k], k).toBeTruthy();
      const stripped = A[k]
        .replace(/\{\{\w+\}\}|<\/?\d>/g, "")
        .replace(
          /\b(Timeway|Whatsaff|Passport|Stripe|API|webhooks|Pro|Team|Teams|Studio|Business|WhatsApp)\b/g,
          ""
        );
      expect(stripped, k).not.toMatch(/[A-Za-z]{3,}/);
    }
  });
});
