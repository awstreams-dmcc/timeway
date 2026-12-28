import { describe, expect, it } from "vitest";

import { TIMEWAY_PRICES } from "../../../apps/web/modules/marketing/front-door.generated";
import { WELCOME_COPY } from "../lib/welcome-copy";
import WelcomeEmail from "./welcome-email";

class T extends WelcomeEmail {
  public payload() {
    return this.getNodeMailerPayload();
  }
}
const pro = TIMEWAY_PRICES.timeway_pro_monthly;
const proPlan = { waAllowance: 300, seats: 3 };
const mk = (locale: string) =>
  new T({ user: { name: "Sara", email: "sara@example.com" }, locale, proPrice: pro, proPlan }).payload();

describe("WelcomeEmail", () => {
  it("renders EN, LTR, price from the CM table, three step buttons + upgrade", async () => {
    const p = await mk("en");
    const html = String(p.html);
    expect(p.subject).toBe(WELCOME_COPY.en.subject);
    expect(html).toContain('dir="ltr"');
    expect(html).toContain("$29");
    expect(html).toContain("free for 14 days");
    expect(html).toContain("300 WhatsApp");
    expect(html).not.toMatch(/priority support|without time limit/i);
    for (const s of WELCOME_COPY.en.steps) expect(html).toContain(s.button);
    expect(html).toContain(WELCOME_COPY.en.upgradeButton);
    expect(html).toContain("/upgrade");
    expect(html).toContain("viewport");
    expect(String(p.text)).toContain("$29");
  });
  it("renders AR, RTL, same price", async () => {
    for (const loc of ["ar", "ar-EG"]) {
      const p = await mk(loc);
      const html = String(p.html);
      expect(p.subject).toBe(WELCOME_COPY.ar.subject);
      expect(html).toContain('<html lang="ar');
      expect(html).toContain('dir="rtl"');
      expect(html).toContain("$29");
      for (const s of WELCOME_COPY.ar.steps) expect(html).toContain(s.button);
    }
  });
  it("tracks the table: a changed price changes the email", async () => {
    const p = await new T({
      user: { email: "a@b.co" },
      locale: "en",
      proPrice: { ...pro, amountMinor: 3100 },
      proPlan,
    }).payload();
    expect(String(p.html)).toContain("$31");
    expect(String(p.html)).not.toContain("$29");
  });
  it("falls back to unknown locale = EN and name from email", async () => {
    const p = await new T({ user: { email: "zed@b.co" }, locale: "xx", proPrice: pro, proPlan }).payload();
    expect(String(p.html)).toContain("Welcome, zed, we&#x27;re glad you&#x27;re here!");
  });
});
