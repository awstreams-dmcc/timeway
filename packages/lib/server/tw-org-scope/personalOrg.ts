/**
 * TW-ONBOARD-ORG (2026-12-15): every sign-up gets a personal Timeway org at creation.
 * Decision: sign-up creates the org (onboarding does not), so a new user's public page /{username} and
 * /{username}/{slug} resolve at once (public lookups key on users.twOrgId; an org-less user is a 404).
 * Must run inside a platform scope (users/tw_organization are under RLS and the new user has no org yet).
 */
import type { PrismaClient } from "@calcom/prisma";
import { getTwOrgContext } from "@calcom/prisma/tw-org-context";

export type PersonalOrgUser = { id: number; username?: string | null; name?: string | null; email?: string | null };

export async function provisionPersonalOrg(prisma: PrismaClient, user: PersonalOrgUser): Promise<string> {
  if (getTwOrgContext()?.kind !== "platform") {
    throw new Error("provisionPersonalOrg must run in a platform scope");
  }
  const existing = await prisma.user.findUnique({ where: { id: user.id }, select: { twOrgId: true } });
  if (existing?.twOrgId) return existing.twOrgId;

  const org = await prisma.organization.create({
    data: {
      slug: `u-${user.id}`,
      name: user.name || user.username || user.email || `user ${user.id}`,
      members: { create: { userId: user.id, role: "owner" } },
    },
    select: { id: true },
  });
  // Rows created with the user (default schedule, default event types) took a NULL org from the platform scope.
  await prisma.user.update({ where: { id: user.id }, data: { twOrgId: org.id } });
  await prisma.schedule.updateMany({ where: { userId: user.id, twOrgId: null }, data: { twOrgId: org.id } });
  await prisma.eventType.updateMany({ where: { userId: user.id, twOrgId: null }, data: { twOrgId: org.id } });
  return org.id;
}
