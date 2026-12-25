import { EMAIL_FROM_NAME, WEBAPP_URL } from "@calcom/lib/constants";

import BaseEmail from "./_base-email";

const escapeHtml = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** Sent once to the owner when Google revokes the calendar refresh token (invalid_grant). */
export default class RevokedCalendarCredentialEmail extends BaseEmail {
  ownerEmail: string;
  ownerName: string | null;

  constructor(ownerEmail: string, ownerName: string | null) {
    super();
    this.name = "SEND_REVOKED_CALENDAR_CREDENTIAL";
    this.ownerEmail = ownerEmail;
    this.ownerName = ownerName;
  }

  private get reconnectUrl() {
    return `${WEBAPP_URL}/apps/installed/calendar`;
  }

  protected async getNodeMailerPayload(): Promise<Record<string, unknown>> {
    const greeting = this.ownerName ? `Hi ${escapeHtml(this.ownerName)},` : "Hi,";
    return {
      from: `${EMAIL_FROM_NAME} <${this.getMailerOptions().from}>`,
      to: this.ownerEmail,
      subject: "[Action Required] Reconnect your Google Calendar",
      html: `<p>${greeting}</p><p>Google has revoked access to your calendar, so Timeway can no longer check it for conflicts. Your selected calendars are kept.</p><p><a href="${this.reconnectUrl}">Reconnect Google Calendar</a></p>`,
      text: this.getTextBody(),
    };
  }

  protected getTextBody(): string {
    return `${this.ownerName ? `Hi ${this.ownerName},` : "Hi,"}

Google has revoked access to your calendar, so Timeway can no longer check it for conflicts. Your selected calendars are kept.

Reconnect Google Calendar: ${this.reconnectUrl}`;
  }
}
