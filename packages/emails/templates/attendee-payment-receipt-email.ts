import { getBookingUrl } from "@calcom/lib/CalEventParser";
import { EMAIL_FROM_NAME } from "@calcom/lib/constants";
import type { CalendarEvent, Person } from "@calcom/types/Calendar";
import { renderPaymentReceiptEmail } from "../lib/brand/brandedEmail";
import AttendeeScheduledEmail from "./attendee-scheduled-email";

/** Timeway receipt sent to the payer when a payment succeeds (t_74fc399e); branded HTML, EN/AR (t_5b6daaaf). */
export default class AttendeePaymentReceiptEmail extends AttendeeScheduledEmail {
  private receipt: { amount: number; currency: string; paymentRef?: string | null };

  constructor(
    calEvent: CalendarEvent,
    attendee: Person,
    receipt: { amount: number; currency: string; paymentRef?: string | null }
  ) {
    super(calEvent, attendee);
    this.name = "SEND_PAYMENT_RECEIPT";
    this.receipt = receipt;
  }

  protected async getNodeMailerPayload(): Promise<Record<string, unknown>> {
    const { WEBAPP_URL, SUPPORT_MAIL_ADDRESS } = await import("@calcom/lib/constants");
    const bookingUrl = getBookingUrl({
      platformClientId: this.calEvent.platformClientId,
      platformBookingUrl: this.calEvent.platformBookingUrl,
      bookerUrl: this.calEvent.bookerUrl,
      type: this.calEvent.type,
      uid: this.calEvent.uid,
      organizer: this.calEvent.organizer,
      attendeeSeatId: this.calEvent.attendeeSeatId,
    });
    const r = renderPaymentReceiptEmail({
      amount: this.receipt.amount,
      currency: this.receipt.currency,
      eventTitle: this.calEvent.title,
      startTime: this.calEvent.startTime,
      endTime: this.calEvent.endTime,
      timeZone: this.getTimezone(),
      hostName: this.calEvent.organizer.name,
      reference: this.receipt.paymentRef,
      bookingUrl,
      recipientLocale: this.getLocale(),
      baseUrl: WEBAPP_URL,
      supportEmail: SUPPORT_MAIL_ADDRESS,
    });
    return {
      to: `${this.attendee.name} <${this.attendee.email}>`,
      from: `${EMAIL_FROM_NAME} <${this.getMailerOptions().from}>`,
      subject: r.subject,
      html: r.html,
      text: r.text,
    };
  }
}
