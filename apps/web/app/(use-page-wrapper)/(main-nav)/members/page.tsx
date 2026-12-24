import { getServerSession } from "@calcom/features/auth/lib/getServerSession";
import { computeSeatUsage } from "@calcom/features/tw-members/seats";
import { canManageMembers, type OrgRole } from "@calcom/features/tw-members/members";
import { prisma } from "@calcom/prisma";
import { withTwOrg } from "@calcom/prisma/tw-org-context";
import { buildLegacyRequest } from "@lib/buildLegacyCtx";
import { fetchPlan, passportConfigFromEnv } from "@lib/tw-billing/entitlement";
import { effectivePlanCode } from "@lib/tw-billing/effectivePlan";
import { getOrProvisionExternalRef } from "@lib/tw-billing/externalRef";
import { _generateMetadata, getTranslate } from "app/_utils";
import { ShellMainAppDir } from "app/(use-page-wrapper)/(main-nav)/ShellMainAppDir";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { MembersClient } from "~/members/members-client";

export const dynamic = "force-dynamic";

export const generateMetadata = async () =>
  await _generateMetadata(
    (t) => t("tw_members_title"),
    (t) => t("tw_members_subtitle"),
    undefined,
    undefined,
    "/members"
  );

const Page = async () => {
  const session = await getServerSession({ req: buildLegacyRequest(await headers(), await cookies()) });
  const orgId = session?.user?.twOrgId;
  const userId = session?.user?.id;
  if (!userId) return redirect("/auth/login?callbackUrl=/members");
  if (!orgId) return redirect("/settings/my-account/profile");

  const { members, invites, planCode } = await withTwOrg(prisma, orgId, async (tx) => ({
    planCode: (await tx.organization.findUnique({ where: { id: orgId }, select: { planCode: true } }))
      ?.planCode,
    members: await tx.organizationMember.findMany({
      where: { orgId },
      orderBy: { createdAt: "asc" },
      select: { id: true, role: true, userId: true, user: { select: { name: true, email: true } } },
    }),
    invites: await tx.organizationInvite.findMany({
      where: { orgId, acceptedAt: null },
      orderBy: { createdAt: "asc" },
      select: { id: true, email: true, role: true, expiresAt: true },
    }),
  }));

  // Seats count ACCEPTED members only (OrganizationMember rows); pending invites are not seats.
  // The plan is Passport's (J9): the local planCode column is only a fallback when Passport is unreachable.
  const passport = passportConfigFromEnv();
  const ref = await getOrProvisionExternalRef(orgId, passport).catch(() => null);
  const live = ref ? await fetchPlan(ref, passport) : null;
  const effectivePlan = effectivePlanCode(live, planCode);
  const seats = computeSeatUsage(effectivePlan, members.length);

  const me = members.find((m) => m.userId === userId);
  const myRole = (me?.role ?? null) as OrgRole | null;

  const t = await getTranslate();
  return (
    <ShellMainAppDir heading={t("tw_members_title")} subtitle={t("tw_members_subtitle")}>
      <MembersClient
        canManage={canManageMembers(myRole)}
        myRole={myRole}
        currentUserId={userId}
        members={members.map((m) => ({
          id: m.id,
          userId: m.userId,
          name: m.user.name,
          email: m.user.email,
          role: m.role as OrgRole,
        }))}
        seats={seats}
        invites={invites.map((i) => ({
          id: i.id,
          email: i.email,
          role: i.role as OrgRole,
          expiresAt: i.expiresAt.toISOString(),
        }))}
      />
    </ShellMainAppDir>
  );
};

export default Page;
