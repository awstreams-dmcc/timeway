import { acceptInvite, type MembersDb, previewInvite } from "@calcom/features/tw-members/members";
import { enqueueSeatEvent } from "@calcom/features/tw-members/passportSeats";
import logger from "@calcom/lib/logger";
import { prisma } from "@calcom/prisma";
import { withTwPlatform } from "@calcom/prisma/tw-org-context";

const log = logger.getSubLogger({ prefix: ["[tw-invite]"] });

/** Invite details for the sign-up screen; the token is the credential, so this runs in platform scope. */
export async function previewInviteByToken(token: string) {
  return withTwPlatform(prisma, "org-invite-preview", (tx) =>
    previewInvite(tx as unknown as MembersDb, { token })
  );
}

/**
 * After the invitee has an account (sign-up with verification off, or the email-verify link), turn the invite
 * into a membership with the invited role. The invited email must equal the account email (enforced by
 * acceptInvite). Never throws: a bad or stale token must not break sign-up or verification.
 */
export async function acceptInviteForUser(a: {
  token: string | undefined;
  userId: number;
  email: string;
}): Promise<{ orgId: string; role: string } | null> {
  if (!a.token) return null;
  try {
    const joined = await withTwPlatform(prisma, "org-invite-accept", (tx) =>
      acceptInvite(tx as unknown as MembersDb, {
        token: a.token as string,
        userId: a.userId,
        userEmail: a.email,
      })
    );
    // After commit; the Passport seat follows the membership and never blocks it.
    if (joined.createdMembershipId)
      await enqueueSeatEvent({ membershipId: joined.createdMembershipId, action: "add", orgId: joined.orgId });
    return joined;
  } catch (e) {
    log.warn("invite accept skipped", { code: (e as { code?: string }).code });
    return null;
  }
}

/**
 * Where an invitee with no session goes: sign-up with the invite carried in the URL (a new person), or sign-in
 * when an account already exists for the invited email. Unknown/expired tokens go to sign-in, which shows the
 * normal error on accept.
 */
export async function inviteLandingPath(token: string): Promise<string> {
  const preview = await previewInviteByToken(token);
  const back = `/members/accept?token=${encodeURIComponent(token)}`;
  if (!preview) return `/auth/login?callbackUrl=${encodeURIComponent(back)}`;
  const existing = await withTwPlatform(prisma, "org-invite-existing-user", (tx) =>
    (tx as unknown as typeof prisma).user.findFirst({
      where: { email: preview.email },
      select: { id: true },
    })
  );
  if (existing) {
    return `/auth/login?email=${encodeURIComponent(preview.email)}&callbackUrl=${encodeURIComponent(back)}`;
  }
  return `/signup?inviteToken=${encodeURIComponent(token)}`;
}

/**
 * Accept the invite for a freshly verified user and make the invited org their working org (a session is scoped
 * to users.twOrgId, so without this the invitee would sit in their personal org and never see the inviting one).
 * Their default schedule and event types move with them. Returns the org id when joined.
 */
export async function joinInvitedOrg(a: { token: string | undefined; userId: number; email: string }) {
  const joined = await acceptInviteForUser(a);
  if (!joined) return null;
  await switchUserToOrg(a.userId, joined.orgId);
  return joined;
}

/** Make `orgId` the user's working org (users.twOrgId), carry their schedule and event types, finish onboarding. */
export async function switchUserToOrg(userId: number, orgId: string) {
  await withTwPlatform(prisma, "org-invite-switch-org", async (tx) => {
    const t = tx as unknown as typeof prisma;
    const u = await t.user.findUnique({ where: { id: userId }, select: { twOrgId: true } });
    const from = u?.twOrgId ?? null;
    await t.user.update({
      where: { id: userId },
      data: { twOrgId: orgId, completedOnboarding: true },
    });
    await t.schedule.updateMany({
      where: { userId: userId, twOrgId: from },
      data: { twOrgId: orgId },
    });
    await t.eventType.updateMany({
      where: { userId: userId, twOrgId: from },
      data: { twOrgId: orgId },
    });
  });
}
