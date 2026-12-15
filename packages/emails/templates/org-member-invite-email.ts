import { EMAIL_FROM_NAME } from "@calcom/lib/constants";
import BaseEmail from "./_base-email";

export type OrgMemberInvite = {
  to: string;
  orgName: string;
  inviterName: string;
  role: string;
  joinLink: string;
};

const esc = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** TW-MEMBERS: invite to a Timeway organization, sent through the existing mailer (BaseEmail). */
export default class OrgMemberInviteEmail extends BaseEmail {
  invite: OrgMemberInvite;
  constructor(invite: OrgMemberInvite) {
    super();
    this.name = "SEND_ORG_MEMBER_INVITE_EMAIL";
    this.invite = invite;
  }

  protected async getNodeMailerPayload(): Promise<Record<string, unknown>> {
    const i = this.invite;
    const subject = `${i.inviterName} invited you to ${i.orgName} on Timeway`;
    return {
      to: i.to,
      from: `${EMAIL_FROM_NAME} <${this.getMailerOptions().from}>`,
      subject,
      html: `<p>${esc(i.inviterName)} invited you to join <strong>${esc(i.orgName)}</strong> on Timeway as ${esc(
        i.role
      )}.</p><p><a href="${esc(i.joinLink)}">Accept the invitation</a></p><p>The link works for 7 days.</p>`,
      text: `${i.inviterName} invited you to join ${i.orgName} on Timeway as ${i.role}. Accept: ${i.joinLink} (valid for 7 days)`,
    };
  }
}
