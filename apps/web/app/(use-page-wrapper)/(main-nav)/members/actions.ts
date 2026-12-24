"use server";

import OrgMemberInviteEmail from "@calcom/emails/templates/org-member-invite-email";
import { getServerSession } from "@calcom/features/auth/lib/getServerSession";
import {
  acceptInvite,
  changeRole,
  orgDisplayName,
  createInvite,
  type MembersDb,
  MembersError,
  type OrgRole,
  removeMember,
  resendInvite,
  revokeInvite,
} from "@calcom/features/tw-members/members";
import { enqueueSeatEvent } from "@calcom/features/tw-members/passportSeats";
import { WEBAPP_URL } from "@calcom/lib/constants";
import { prisma } from "@calcom/prisma";
import { translateTwErrorServer } from "@lib/tw-error-i18n.server";
import { switchUserToOrg } from "@lib/tw-invite";
import { withTwOrg, withTwPlatform } from "@calcom/prisma/tw-org-context";
import { buildLegacyRequest } from "@lib/buildLegacyCtx";
import { revalidatePath, revalidateTag } from "next/cache";
import { cookies, headers } from "next/headers";

export async function revalidateAttributesList() {
  revalidateTag("viewer.attributes.list", "max");
}

export type MemberActionResult = { ok: true } | { ok: false; error: string };

const ROLES: OrgRole[] = ["owner", "admin", "member"];
const asRole = (v: unknown): OrgRole => {
  if (typeof v === "string" && (ROLES as string[]).includes(v)) return v as OrgRole;
  throw new MembersError("invalid", "Unknown role");
};

/** Org id and user id come from the signed session only (CC-13), never from the request. */
async function sessionScope() {
  const session = await getServerSession({ req: buildLegacyRequest(await headers(), await cookies()) });
  const orgId = session?.user?.twOrgId;
  const userId = session?.user?.id;
  if (!orgId || !userId) throw new MembersError("forbidden", "Sign in to manage members");
  return { orgId, userId, session };
}

async function run(fn: () => Promise<void>): Promise<MemberActionResult> {
  try {
    await fn();
    revalidatePath("/members");
    return { ok: true };
  } catch (e) {
    if (e instanceof MembersError) return { ok: false, error: await translateTwErrorServer(e.message) };
    console.error("members action failed", e);
    return { ok: false, error: await translateTwErrorServer("Something went wrong") };
  }
}

async function sendInviteEmail(a: {
  orgId: string;
  inviterName: string;
  email: string;
  token: string;
  role: string;
  expiresAt: Date;
  inviterLocale?: string | null;
}) {
  const { org, ownerId } = await withTwOrg(prisma, a.orgId, async (tx) => ({
    org: await tx.organization.findUnique({ where: { id: a.orgId }, select: { name: true, slug: true } }),
    ownerId: (
      await tx.organizationMember.findFirst({
        where: { orgId: a.orgId, role: "owner" },
        orderBy: { createdAt: "asc" },
        select: { userId: true },
      })
    )?.userId,
  }));
  const owner = ownerId
    ? await prisma.user.findUnique({ where: { id: ownerId }, select: { name: true, username: true, email: true } })
    : null;
  // The headline shows the org's display name, never its slug (personal orgs have slug u-<id>).
  const orgName = (org && orgDisplayName(org, owner)) || "your organization";
  // Existing account: its saved locale; a brand-new address gets the inviter's locale.
  const existing = await prisma.user.findFirst({
    where: { email: { equals: a.email, mode: "insensitive" } },
    select: { locale: true },
  });
  await new OrgMemberInviteEmail({
    to: a.email,
    orgName,
    inviterName: a.inviterName,
    role: a.role,
    expiresAt: a.expiresAt,
    recipientLocale: existing?.locale ?? null,
    inviterLocale: a.inviterLocale ?? null,
    joinLink: `${WEBAPP_URL}/members/accept?token=${a.token}`,
  }).sendEmail();
}

export async function inviteMemberAction(input: {
  email: string;
  role: string;
}): Promise<MemberActionResult> {
  return run(async () => {
    const { orgId, userId, session } = await sessionScope();
    const r = await withTwOrg(prisma, orgId, (tx) =>
      createInvite(tx as unknown as MembersDb, {
        orgId,
        actorId: userId,
        email: String(input.email ?? ""),
        role: asRole(input.role),
      })
    );
    await sendInviteEmail({
      orgId,
      inviterName: session?.user?.name || session?.user?.email || "A teammate",
      email: r.email,
      token: r.token,
      role: r.role,
      expiresAt: r.expiresAt,
      inviterLocale: session?.user?.locale ?? null,
    });
  });
}

export async function resendInviteAction(inviteId: string): Promise<MemberActionResult> {
  return run(async () => {
    const { orgId, userId, session } = await sessionScope();
    const r = await withTwOrg(prisma, orgId, (tx) =>
      resendInvite(tx as unknown as MembersDb, { orgId, actorId: userId, inviteId: String(inviteId) })
    );
    await sendInviteEmail({
      orgId,
      inviterName: session?.user?.name || session?.user?.email || "A teammate",
      email: r.email,
      token: r.token,
      role: r.role,
      expiresAt: r.expiresAt,
      inviterLocale: session?.user?.locale ?? null,
    });
  });
}

export async function revokeInviteAction(inviteId: string): Promise<MemberActionResult> {
  return run(async () => {
    const { orgId, userId } = await sessionScope();
    await withTwOrg(prisma, orgId, (tx) =>
      revokeInvite(tx as unknown as MembersDb, { orgId, actorId: userId, inviteId: String(inviteId) })
    );
  });
}

export async function changeMemberRoleAction(memberId: string, role: string): Promise<MemberActionResult> {
  return run(async () => {
    const { orgId, userId } = await sessionScope();
    await withTwOrg(prisma, orgId, (tx) =>
      changeRole(tx as unknown as MembersDb, {
        orgId,
        actorId: userId,
        memberId: String(memberId),
        role: asRole(role),
      })
    );
  });
}

export async function removeMemberAction(memberId: string): Promise<MemberActionResult> {
  return run(async () => {
    const { orgId, userId } = await sessionScope();
    const removed = await withTwOrg(prisma, orgId, (tx) =>
      removeMember(tx as unknown as MembersDb, { orgId, actorId: userId, memberId: String(memberId) })
    );
    // After commit; the Passport seat follows the membership and never blocks it.
    await enqueueSeatEvent({ membershipId: removed.membershipId, action: "remove", orgId });
  });
}

/** The invitee has no membership yet, so this runs in platform scope; the token + matching email are the authority. */
export async function acceptInviteAction(token: string): Promise<MemberActionResult> {
  return run(async () => {
    const session = await getServerSession({ req: buildLegacyRequest(await headers(), await cookies()) });
    const userId = session?.user?.id;
    const email = session?.user?.email;
    if (!userId || !email) throw new MembersError("forbidden", "Sign in to accept the invitation");
    const joined = await withTwPlatform(prisma, "org-invite-accept", (tx) =>
      acceptInvite(tx as unknown as MembersDb, { token: String(token), userId, userEmail: email })
    );
    if (joined.createdMembershipId)
      await enqueueSeatEvent({ membershipId: joined.createdMembershipId, action: "add", orgId: joined.orgId });
    // The invitee's working org becomes the inviting org (never the plan screen; the org's plan applies).
    await switchUserToOrg(userId, joined.orgId);
  });
}
