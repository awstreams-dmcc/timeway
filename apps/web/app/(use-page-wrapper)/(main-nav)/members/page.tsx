import { getServerSession } from "@calcom/features/auth/lib/getServerSession";
import { canManageMembers, type OrgRole } from "@calcom/features/tw-members/members";
import { prisma } from "@calcom/prisma";
import { withTwOrg } from "@calcom/prisma/tw-org-context";
import { buildLegacyRequest } from "@lib/buildLegacyCtx";
import { _generateMetadata } from "app/_utils";
import { ShellMainAppDir } from "app/(use-page-wrapper)/(main-nav)/ShellMainAppDir";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { MembersClient } from "~/members/members-client";

export const dynamic = "force-dynamic";

export const generateMetadata = async () =>
  await _generateMetadata(
    () => "Members",
    () => "Invite people and manage their roles",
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

  const { members, invites } = await withTwOrg(prisma, orgId, async (tx) => ({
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

  const me = members.find((m) => m.userId === userId);
  const myRole = (me?.role ?? null) as OrgRole | null;

  return (
    <ShellMainAppDir heading="Members" subtitle="Invite people and manage their roles">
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
