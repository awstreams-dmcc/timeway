import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { ALL_REMINDER_TEMPLATES } from "./templates";

// Utility-only wording: no offers, discounts, marketing calls to action.
const PROMO_EN =
  /\b(sale|discount|offer|deal|promo\w*|% ?off|free|win|coupon|limited time|buy|upgrade|subscribe|exclusive|save)\b/i;
const PROMO_AR = /(خصم|عرض|تخفيض|مجاني|اشترك|كوبون|حصري|وفر)/;

const locale = (l: string) =>
  JSON.parse(readFileSync(join(__dirname, "../../i18n/locales", l, "common.json"), "utf8")) as Record<
    string,
    string
  >;

describe("reminder wording is utility-only", () => {
  it.each([
    ["en", PROMO_EN],
    ["ar", PROMO_AR],
  ] as const)("email titles (%s)", (l, re) => {
    const c = locale(l);
    for (const k of ["tw_reminder_title_24h", "tw_reminder_title_1h"]) {
      expect(c[k], k).toBeTruthy();
      expect(re.test(c[k]), `${l}.${k}`).toBe(false);
    }
  });

  it("WhatsApp templates are UTILITY with no promotional text", () => {
    for (const t of ALL_REMINDER_TEMPLATES) {
      expect(t.category).toBe("UTILITY");
      const text = JSON.stringify(t.components);
      expect(t.language === "ar" ? PROMO_AR.test(text) : PROMO_EN.test(text), t.language).toBe(false);
    }
  });
});
