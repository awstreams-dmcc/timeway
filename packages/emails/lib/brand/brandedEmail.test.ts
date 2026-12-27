import { describe, expect, it } from "vitest";
import { renderOrgInviteEmail, renderPaymentReceiptEmail } from "./brandedEmail";
import { resolveEmailLocale } from "./emailStrings";

const base = {
  to: "new@example.com",
  orgName: "Acme <b>Co</b>",
  inviterName: "Sara Ali",
  role: "admin",
  joinLink: "https://app.timeway.co/members/accept?token=abc",
  expiresAt: new Date("2026-12-23T12:00:00Z"),
  now: new Date("2026-12-16T12:00:00Z"),
  baseUrl: "https://app.timeway.co",
};

describe("renderOrgInviteEmail", () => {
  it("English: branded, org context, role, expiry, button + fallback link, footer", () => {
    const r = renderOrgInviteEmail(base);
    expect(r.locale).toBe("en");
    expect(r.subject).toBe("Sara Ali invited you to join Acme <b>Co</b> on Timeway");
    expect(r.html).toContain('dir="ltr"');
    expect(r.html).toContain("/emails/timeway-logo.png");
    expect(r.html).toContain("#16395E");
    expect(r.html).toContain("Admin");
    expect(r.html).toContain("23 December 2026");
    expect(r.html).toContain("7 days");
    expect(r.html).toContain("Accept invitation");
    expect(r.html.split(base.joinLink).length - 1).toBeGreaterThanOrEqual(2);
    expect(r.html).toContain("/terms");
    expect(r.html).toContain("/privacy");
    expect(r.html).not.toContain("<b>Co</b>");
    expect(r.text).toContain(base.joinLink);
  });
  it("Arabic: rtl, lang ar, Arabic copy", () => {
    const r = renderOrgInviteEmail({ ...base, recipientLocale: "ar" });
    expect(r.locale).toBe("ar");
    expect(r.html).toContain('dir="rtl"');
    expect(r.html).toContain('lang="ar"');
    expect(r.html).toContain("قبول الدعوة");
    expect(r.subject).toContain("دعوة من");
  });
  it("new address uses the inviter's locale; recipient locale wins when known", () => {
    expect(renderOrgInviteEmail({ ...base, inviterLocale: "ar" }).locale).toBe("ar");
    expect(renderOrgInviteEmail({ ...base, recipientLocale: "en", inviterLocale: "ar" }).locale).toBe("en");
    expect(resolveEmailLocale("fr", null)).toBe("en");
    expect(resolveEmailLocale("ar-EG")).toBe("ar");
  });
  it("never renders a non-http link", () => {
    const r = renderOrgInviteEmail({ ...base, joinLink: "javascript:alert(1)" });
    expect(r.html).not.toMatch(/href="javascript:/);
  });

  it("headline shows the org display name, not the slug", () => {
    const r = renderOrgInviteEmail({ ...base, orgName: "AWstreams QA" });
    expect(r.html).toContain("Join AWstreams QA on Timeway</h1>");
    expect(r.text.split("\n")[0]).toBe("Join AWstreams QA on Timeway");
  });
});

describe("renderPaymentReceiptEmail", () => {
  const pay = {
    amount: 15000,
    currency: "aed",
    eventTitle: "Strategy <i>call</i>",
    startTime: "2026-12-30T10:00:00Z",
    endTime: "2026-12-30T10:30:00Z",
    timeZone: "Asia/Dubai",
    hostName: "Sara Ali",
    reference: "pi_3Qabc123",
    bookingUrl: "https://app.timeway.co/booking/uid123?changes=true",
    baseUrl: "https://app.timeway.co",
  };
  it("English: logo, amount, event/time/zone, host, reference, View booking button", () => {
    const r = renderPaymentReceiptEmail(pay);
    expect(r.locale).toBe("en");
    expect(r.html).toContain('dir="ltr"');
    expect(r.html).toContain("/emails/timeway-logo.png");
    expect(r.html).toContain("Payment received");
    expect(r.html).toMatch(/AED\s?150\.00/);
    expect(r.html).toContain("14:00 - 14:30");
    expect(r.html).toContain("Asia/Dubai");
    expect(r.html).toContain("Sara Ali");
    expect(r.html).toContain("pi_3Qabc123");
    expect(r.html).toContain("View booking");
    expect(r.html).toContain(pay.bookingUrl);
    expect(r.html).not.toContain("<i>call</i>");
    expect(r.text).toContain("pi_3Qabc123");
  });
  it("Arabic: rtl, lang ar, Arabic copy, LTR-isolated amount and reference", () => {
    const r = renderPaymentReceiptEmail({ ...pay, recipientLocale: "ar" });
    expect(r.locale).toBe("ar");
    expect(r.html).toContain('dir="rtl"');
    expect(r.html).toContain('lang="ar"');
    expect(r.html).toContain("تم استلام الدفعة");
    expect(r.html).toContain("عرض الحجز");
    expect(r.html).toContain("direction:ltr;unicode-bidi:embed");
  });
  it("omits reference row when absent and never renders a non-http link", () => {
    const r = renderPaymentReceiptEmail({ ...pay, reference: null, bookingUrl: "javascript:alert(1)" });
    expect(r.html).not.toContain("Reference");
    expect(r.html).not.toMatch(/href="javascript:/);
  });
});
