/**
 * J7: customer team management (create a team in your org, add org members to it).
 *
 * No schema change: a team is a Cal `Team` row (isOrganization=false, parentId=null) whose creator
 * is its OWNER Membership; "inside their org" is enforced at the member picker, which only offers
 * and only accepts users of the caller's own tw_organization. The org id is resolved from the
 * SESSION user's tw_organization_member rows, never from request input (CC-13).
 */
import { slugify } from "@calcom/lib/slugify";
import type { PrismaClient } from "@calcom/prisma";
import type { Prisma } from "@calcom/prisma/client";
import { MembershipRole } from "@calcom/prisma/enums";
import { withTwPlatform as withTwPlatformRaw } from "@calcom/prisma/tw-org-context";

type Tx = Prisma.TransactionClient;
const withTwPlatform = <R>(prisma: PrismaClient, reason: string, fn: (tx: Tx) => Promise<R>) =>
  withTwPlatformRaw<Tx, R>(prisma, reason, fn);

export class TeamsError extends Error {
  constructor(
    public code: "FORBIDDEN" | "NOT_FOUND" | "BAD_REQUEST" | "CONFLICT",
    message: string
  ) {
    super(message);
    this.name = "TeamsError";
  }
}

export type OrgMemberOption = { userId: number; name: string | null; email: string; username: string | null };

/** The caller's org: the one matching users.twOrgId when they belong to several, else the oldest membership. */
export async function resolveCallerOrgId(prisma: PrismaClient, userId: number): Promise<string> {
  return withTwPlatform(prisma, "j7-teams: session user's org membership", async (tx) => {
    const rows = await tx.organizationMember.findMany({
      where: { userId },
      select: { orgId: true },
      orderBy: { createdAt: "asc" },
    });
    if (!rows.length) throw new TeamsError("FORBIDDEN", "You are not a member of an organization");
    const u = await tx.user.findUnique({ where: { id: userId }, select: { twOrgId: true } });
    return rows.find((r) => r.orgId === u?.twOrgId)?.orgId ?? (rows[0] as { orgId: string }).orgId;
  });
}

export async function listMyTeams(prisma: PrismaClient, userId: number) {
  const memberships = await prisma.membership.findMany({
    where: { userId, accepted: true, team: { isOrganization: false, parentId: null } },
    orderBy: { teamId: "asc" },
    select: {
      role: true,
      team: {
        select: {
          id: true,
          name: true,
          slug: true,
          members: {
            where: { accepted: true },
            orderBy: { id: "asc" },
            select: { role: true, user: { select: { id: true, name: true, email: true } } },
          },
        },
      },
    },
  });
  return memberships.map((m) => ({
    id: m.team.id,
    name: m.team.name,
    slug: m.team.slug,
    role: m.role,
    canManage: m.role === MembershipRole.OWNER || m.role === MembershipRole.ADMIN,
    members: m.team.members.map((x) => ({
      userId: x.user.id,
      name: x.user.name,
      email: x.user.email,
      role: x.role,
    })),
  }));
}

async function uniqueSlug(prisma: PrismaClient, base: string): Promise<string> {
  // Team slugs are unique across top-level teams in practice (public URL /team/<slug>).
  for (let i = 0; i < 50; i++) {
    const candidate = i === 0 ? base : `${base}-${i + 1}`;
    const taken = await prisma.team.findFirst({ where: { slug: candidate, parentId: null }, select: { id: true } });
    if (!taken) return candidate;
  }
  throw new TeamsError("CONFLICT", "Could not find a free team URL, choose another name");
}

export async function createTeam(prisma: PrismaClient, userId: number, input: { name: string; slug?: string }) {
  await resolveCallerOrgId(prisma, userId); // must belong to an org
  const name = input.name.trim();
  const base = slugify(input.slug?.trim() || name);
  if (!name || !base) throw new TeamsError("BAD_REQUEST", "Team name is required");
  const slug = await uniqueSlug(prisma, base);
  const team = await prisma.team.create({
    data: {
      name,
      slug,
      members: { create: { userId, role: MembershipRole.OWNER, accepted: true } },
    },
    select: { id: true, name: true, slug: true },
  });
  return team;
}

async function assertCanManage(prisma: PrismaClient, userId: number, teamId: number) {
  const m = await prisma.membership.findUnique({
    where: { userId_teamId: { userId, teamId } },
    select: { role: true, accepted: true },
  });
  if (!m || !m.accepted) throw new TeamsError("NOT_FOUND", "Team not found");
  if (m.role !== MembershipRole.OWNER && m.role !== MembershipRole.ADMIN) {
    throw new TeamsError("FORBIDDEN", "Only team admins can manage members");
  }
}

/** Org members not yet on the team. */
export async function listAddableMembers(
  prisma: PrismaClient,
  userId: number,
  teamId: number
): Promise<OrgMemberOption[]> {
  await assertCanManage(prisma, userId, teamId);
  const orgId = await resolveCallerOrgId(prisma, userId);
  const existing = await prisma.membership.findMany({ where: { teamId }, select: { userId: true } });
  const taken = new Set(existing.map((e) => e.userId));
  const rows = await withTwPlatform(prisma, "j7-teams: org members for picker", (tx) =>
    tx.organizationMember.findMany({
      where: { orgId },
      select: { user: { select: { id: true, name: true, email: true, username: true } } },
      orderBy: { createdAt: "asc" },
    })
  );
  return rows
    .map((r) => ({
      userId: r.user.id,
      name: r.user.name,
      email: r.user.email,
      username: r.user.username,
    }))
    .filter((r) => !taken.has(r.userId));
}

export async function addMembers(prisma: PrismaClient, userId: number, teamId: number, userIds: number[]) {
  await assertCanManage(prisma, userId, teamId);
  const orgId = await resolveCallerOrgId(prisma, userId);
  const wanted = Array.from(new Set(userIds));
  const inOrg = await withTwPlatform(prisma, "j7-teams: verify members belong to caller org", (tx) =>
    tx.organizationMember.findMany({ where: { orgId, userId: { in: wanted } }, select: { userId: true } })
  );
  const okIds = new Set(inOrg.map((r) => r.userId));
  const outsiders = wanted.filter((id) => !okIds.has(id));
  if (outsiders.length) throw new TeamsError("FORBIDDEN", "Only members of your organization can be added");
  const res = await prisma.membership.createMany({
    data: wanted.map((id) => ({ teamId, userId: id, role: MembershipRole.MEMBER, accepted: true })),
    skipDuplicates: true,
  });
  return { added: res.count };
}
