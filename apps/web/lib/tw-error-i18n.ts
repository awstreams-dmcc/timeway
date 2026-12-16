/** Server-side English messages of the TW screens mapped to locale keys (J2). Unknown text passes through. */
export const TW_ERROR_KEYS: Record<string, string> = {
  "Unknown role": "tw_err_unknown_role",
  "Sign in to manage members": "tw_err_sign_in_members",
  "Sign in to accept the invitation": "tw_err_sign_in_accept",
  "Something went wrong": "tw_err_generic",
  "Only owners and admins can manage members": "tw_err_only_admins_manage",
  "Only an owner can grant or change the owner role": "tw_err_only_owner_grant",
  "Enter a valid email address": "tw_err_invalid_email",
  "Invite not found": "tw_err_invite_not_found",
  "Member not found": "tw_err_member_not_found",
  "An organization needs at least one owner": "tw_err_need_owner",
  "This invite is no longer valid": "tw_err_invite_invalid",
  "This invite has expired; ask for a new one": "tw_err_invite_expired",
  "This invite was sent to a different email address": "tw_err_invite_other_email",
  "Sign in to change reminder settings": "tw_err_sign_in_reminders",
  "Reminder windows must be whole minutes between 1 and 20160 (up to 5)": "tw_err_windows",
  "Unknown event type": "tw_err_unknown_event_type",
  "Event type not found": "tw_err_event_type_not_found",
  "Sign in to change the sender": "tw_err_sign_in_sender",
  "Only an owner or admin can change the WhatsApp sender": "tw_err_only_admin_sender",
  "Choose the shared number or one of your own numbers": "tw_err_choose_sender",
  "WhatsApp is not configured": "tw_err_wa_not_configured",
  "That number is not active on your Whatsaff account": "tw_err_number_not_active",
  "You are not a member of an organization": "tw_err_not_org_member",
  "Could not find a free team URL, choose another name": "tw_err_team_url",
  "Team name is required": "tw_err_team_name",
  "Team not found": "tw_err_team_not_found",
  "Only team admins can manage members": "tw_err_team_admins",
  "Only members of your organization can be added": "tw_err_team_org_only",
};

type T = (key: string) => string;

export function translateTwError(t: T, message: string): string {
  const key = TW_ERROR_KEYS[message];
  return key ? t(key) : message;
}
