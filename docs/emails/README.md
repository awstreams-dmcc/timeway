# Timeway email system (TW-EMAIL)

Branded shell: `packages/emails/lib/brand/brandedEmail.ts` (logo, Ink #16395E / Seafoam #79BBAE / Paper #F8F8F4, RTL for Arabic, legal footer). Copy: `emailStrings.ts` (EN/AR). Locale: recipient's saved locale; inviter's locale for a brand-new address; else English.

Templates on the shell: org member invite (this PR; screenshots `org-invite-en.png`, `org-invite-ar.png`). Payment received receipt (t_5b6daaaf; screenshots `payment-received-en.png`, `payment-received-ar.png`). Remaining mails are listed in the audit on card t_acb05de3.

## Audit of outbound mail (at f06c44e)

| Mail | Class / file (packages/emails/templates) | Shell today | Status |
|---|---|---|---|
| Org member invite (TW) | org-member-invite-email.ts | was plain 3-line HTML, EN only, no expiry | **Fixed in this PR** |
| Team invite / org auto-join (Cal) | team-invite-email.ts, org-auto-join-invite.ts | Cal V2BaseEmailHtml (Cal hero image, no Timeway logo) | follow-up PR |
| Booking confirmed / request / declined | attendee-/organizer-scheduled, -request, -declined | Cal shell | follow-up |
| Rescheduled / cancelled / reminder | *-rescheduled, *-cancelled, booking-reminder | Cal shell (EN/AR RTL already via htmlLangDir) | follow-up |
| Verify email / password reset | account-verify-email, attendee-verify-email, forgot-password-email | Cal shell | follow-up |
| Workflow mails | packages/emails/workflow-email-service.ts | user-authored body in Cal shell | follow-up |
| Sender | EMAIL_FROM env; display name EMAIL_FROM_NAME | needs EMAIL_FROM=...@notify.timeway.co in Coolify (config, not code) | to verify on prod |

Follow-ups reuse `renderBrandShell`; no prices appear in any of these mails.
