import type { CalendarEvent, Person } from "@calcom/types/Calendar";

import AttendeeScheduledEmail from "./attendee-scheduled-email";

const escapeHtml = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** Timeway receipt sent to the payer when a payment succeeds (t_74fc399e). */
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

  private formattedAmount() {
    try {
      return new Intl.NumberFormat("en", { style: "currency", currency: this.receipt.currency.toUpperCase() }).format(
        this.receipt.amount / 100
      );
    } catch {
      return `${(this.receipt.amount / 100).toFixed(2)} ${this.receipt.currency.toUpperCase()}`;
    }
  }

  protected async getNodeMailerPayload(): Promise<Record<string, unknown>> {
    const amount = this.formattedAmount();
    const title = this.calEvent.title;
    const subject = this.t("payment_receipt_subject", { title });
    const body = this.t("payment_receipt_body", {
      title,
      amount: this.receipt.amount / 100,
      formatParams: { amount: { currency: this.receipt.currency.toUpperCase() } },
    });
    const ref = this.receipt.paymentRef ? `Reference: ${this.receipt.paymentRef}` : "";
    return {
      to: `${this.attendee.name} <${this.attendee.email}>`,
      from: `Timeway <${this.getMailerOptions().from}>`,
      subject,
      html: `<div style="font-family:Arial,sans-serif"><h2>${escapeHtml(
        this.t("payment_receipt_heading")
      )}</h2><p>${escapeHtml(body)}</p><p><b>${escapeHtml(amount)}</b></p><p>${escapeHtml(
        this.getFormattedDate()
      )}</p>${ref ? `<p>${escapeHtml(ref)}</p>` : ""}</div>`,
      text: [this.t("payment_receipt_heading"), body, amount, this.getFormattedDate(), ref]
        .filter(Boolean)
        .join("\n"),
    };
  }
}
