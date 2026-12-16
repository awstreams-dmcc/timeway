import { EMAIL_FROM_NAME } from "@calcom/lib/constants";
import { renderOrgInviteEmail, type OrgInviteEmailInput } from "../lib/brand/brandedEmail";
import BaseEmail from "./_base-email";

export type OrgMemberInvite = Omit<OrgInviteEmailInput, "baseUrl" | "supportEmail" | "now"> & {
  baseUrl?: string;
};

/** TW-MEMBERS invite, rendered with the shared branded Timeway shell (TW-EMAIL). EN/AR by recipient locale. */
export default class OrgMemberInviteEmail extends BaseEmail {
  invite: OrgMemberInvite;
  constructor(invite: OrgMemberInvite) {
    super();
    this.name = "SEND_ORG_MEMBER_INVITE_EMAIL";
    this.invite = invite;
  }

  protected getLocale(): string {
    return this.invite.recipientLocale || this.invite.inviterLocale || "en";
  }

  protected async getNodeMailerPayload(): Promise<Record<string, unknown>> {
    const { WEBAPP_URL, SUPPORT_MAIL_ADDRESS } = await import("@calcom/lib/constants");
    const r = renderOrgInviteEmail({
      ...this.invite,
      baseUrl: this.invite.baseUrl ?? WEBAPP_URL,
      supportEmail: SUPPORT_MAIL_ADDRESS,
    });
    return {
      to: this.invite.to,
      from: `${EMAIL_FROM_NAME} <${this.getMailerOptions().from}>`,
      subject: r.subject,
      html: r.html,
      text: r.text,
    };
  }
}
