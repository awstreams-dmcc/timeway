import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { parsePriceMap } from "../../../../scripts/front-door/gen.mjs";
import { PRICE_MAP_SHA256 } from "./front-door.generated";
import { MARKETING_PLANS, marketingPlans, TAX_NOTICE, TRIAL_NOTICE, whatsappNotice } from "./plans";

// docs/billing/passport-price-map.md is a verbatim copy of passport docs/billing/price-map.md (PART CM).
// Every amount shown is compared with its rows; the page may not invent, round or keep a stale price.
const mapText = readFileSync(join(__dirname, "../../../../docs/billing/passport-price-map.md"), "utf8");
const rows = parsePriceMap(mapText) as Record<string, { amountMinor: number; active: boolean; tax: string }>;
const usd = (m: number) => `$${m % 100 === 0 ? m / 100 : (m / 100).toFixed(2)}`;

describe("L8-6-TW marketing plans match price-map.md", () => {
  const byId = Object.fromEntries(MARKETING_PLANS.map((p) => [p.id, p]));

  it("the generated table was built from the committed price-map copy", () => {
    expect(PRICE_MAP_SHA256).toBe(createHash("sha256").update(mapText).digest("hex"));
  });

  it("lists free plus the active paid timeway rows only (pro, team)", () => {
    expect(MARKETING_PLANS.map((p) => p.id)).toEqual(["free", "pro", "team"]);
    for (const id of ["pro", "team"]) {
      for (const iv of ["monthly", "yearly"]) {
        const r = rows[`timeway_${id}_${iv}`];
        expect(r?.active, `${id} ${iv}`).toBe(true);
        expect(r.tax).toBe("inclusive");
      }
    }
  });

  it.each(["pro", "team"])("%s displays exactly the price-map monthly and yearly amounts", (id) => {
    expect(byId[id].monthly).toBe(usd(rows[`timeway_${id}_monthly`].amountMinor));
    expect(byId[id].yearly).toBe(usd(rows[`timeway_${id}_yearly`].amountMinor));
  });

  it("puts the trial on Pro only and states tax-inclusive prices", () => {
    expect(MARKETING_PLANS.filter((p) => p.trial.includes("trial")).map((p) => p.id)).toEqual(["pro"]);
    expect(TRIAL_NOTICE).toContain("card required");
    expect(TAX_NOTICE).toContain("include VAT");
    expect(TAX_NOTICE).not.toMatch(/\+\s*VAT/);
  });

  it("carries the R-181 WhatsApp allowance in EN and AR and drops the old 200/mo line", () => {
    const all = JSON.stringify([marketingPlans("en"), marketingPlans("ar")]);
    expect(all).not.toContain("200");
    expect(byId.pro.highlights.join()).toContain("300 WhatsApp messages");
    expect(byId.team.highlights.join()).toContain("1,500 WhatsApp messages");
    expect(whatsappNotice("en")).toContain("$0.06");
    expect(whatsappNotice("en")).toContain("SMS reminders: coming");
    expect(whatsappNotice("ar")).toContain("0.06");
    expect(whatsappNotice("ar")).toContain("قريباً");
  });
});
