import type { CalendarEvent, Person } from "@calcom/types/Calendar";
import arCommon from "@calcom/i18n/locales/ar/common.json";
import enCommon from "@calcom/i18n/locales/en/common.json";
import { describe, expect, it } from "vitest";
import AttendeeCancelledEmail from "./attendee-cancelled-email";
import OrganizerCancelledEmail from "./organizer-cancelled-email";

// t_07f9c630: paid-booking host-cancel email states refund amount + Stripe refund id (Timeway J8 example).
const translate = ((key: string, opts?: { amount?: string }) =>
  ({
    refund_amount: "Refund amount",
    refund_reference: "Refund reference",
    refund_issued_line: `Your payment of ${opts?.amount} has been refunded to your card; it appears in 5–10 business days`,
  })[key] ?? key) as unknown as Person["language"]["translate"];
const person = (name: string, email: string): Person => ({
  name,
  email,
  timeZone: "Asia/Dubai",
  language: { locale: "en", translate },
});
const attendee = person("MD", "md@awstreams.com");
const buildCalendarEvent = (o: Record<string, unknown>, _x?: boolean) =>
  ({ type: "intro", uid: "uid1", cancellationReason: "Host cancelled", ...o }) as unknown as CalendarEvent;
const base = {
  title: "Intro call",
  startTime: "2026-03-08T14:00:00.000Z",
  endTime: "2026-03-08T14:30:00.000Z",
  organizer: person("Host", "host@example.com"),
  attendees: [attendee],
};

describe("attendee cancelled email refund lines", () => {
  it("states refund amount and reference for a paid booking", async () => {
    const evt = buildCalendarEvent(
      { ...base, refundInfo: [{ amount: 1000, currency: "usd", reference: "re_3Uq8SBIAXNy4Hd8G0eU17MCT" }] },
      true
    );
    const payload = (await new AttendeeCancelledEmail(evt, attendee).getNodeMailerPayload()) as {
      html: string;
      to: string;
    };
    expect(payload.to).toContain("md@awstreams.com");
    expect(payload.html).toContain("Refund amount");
    expect(payload.html).toContain("$10.00");
    expect(payload.html).toContain("Refund reference");
    expect(payload.html).toContain("re_3Uq8SBIAXNy4Hd8G0eU17MCT");
    expect(payload.html).toContain("Your payment of $10.00 has been refunded to your card");
  });

  it("renders the real Arabic refund line with the amount from the refund object", async () => {
    const arKey = (arCommon as Record<string, string>).refund_issued_line;
    const enKey = (enCommon as Record<string, string>).refund_issued_line;
    expect(enKey).toContain("{{amount}}");
    expect(arKey).toContain("{{amount}}");
    const arStrings: Record<string, string> = {
      refund_amount: "مبلغ الاسترداد",
      refund_reference: "مرجع الاسترداد",
      refunded: "تم الاسترداد",
      refund_issued_line: arKey,
    };
    const arTranslate = ((key: string, opts?: { amount?: string }) =>
      (arStrings[key] ?? key).replace("{{amount}}", opts?.amount ?? "")) as unknown as Person["language"]["translate"];
    const arAttendee: Person = {
      name: "MD",
      email: "md@awstreams.com",
      timeZone: "Asia/Dubai",
      language: { locale: "ar", translate: arTranslate },
    };
    const evt = buildCalendarEvent(
      {
        ...base,
        attendees: [arAttendee],
        refundInfo: [{ amount: 2550, currency: "usd", reference: "re_ar_render" }],
      },
      true
    );
    const payload = (await new AttendeeCancelledEmail(evt, arAttendee).getNodeMailerPayload()) as {
      html: string;
    };
    expect(payload.html).toContain("تم رد مبلغ دفعتك البالغ");
    expect(payload.html).toContain("وسيظهر في حسابك خلال 5 إلى 10 أيام عمل");
    expect(payload.html).not.toContain("{{amount}}");
    expect(payload.html).not.toContain("refund_issued_line");
    expect(payload.html).toMatch(/25[.,]50/);
  });

  it("leaves the unpaid cancellation email unchanged (no refund lines)", async () => {
    const evt = buildCalendarEvent(base, true);
    const payload = (await new AttendeeCancelledEmail(evt, attendee).getNodeMailerPayload()) as {
      html: string;
    };
    expect(payload.html).not.toContain("Refund amount");
    expect(payload.html).not.toContain("Refund reference");
    expect(payload.html).not.toContain("has been refunded");
  });

  it("does not show refund lines on the organizer cancellation email", async () => {
    const evt = buildCalendarEvent(
      { ...base, refundInfo: [{ amount: 1000, currency: "usd", reference: "re_3Uq8SBIAXNy4Hd8G0eU17MCT" }] },
      true
    );
    const payload = (await new OrganizerCancelledEmail({ calEvent: evt }).getNodeMailerPayload()) as {
      html: string;
    };
    expect(payload.html).not.toContain("re_3Uq8SBIAXNy4Hd8G0eU17MCT");
  });
});
