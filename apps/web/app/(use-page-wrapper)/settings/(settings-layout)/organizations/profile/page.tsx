import { getServerSession } from "@calcom/features/auth/lib/getServerSession";
import SettingsHeader from "@calcom/features/settings/appDir/SettingsHeader";
import { prisma } from "@calcom/prisma";
import { runWithTwPlatform } from "@calcom/prisma/tw-org-context";
import { buildLegacyRequest } from "@lib/buildLegacyCtx";
import { _generateMetadata, getTranslate } from "app/_utils";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";

export const generateMetadata = async () =>
  await _generateMetadata(
    (t) => t("profile"),
    (t) => t("org_profile_description"),
    undefined,
    undefined,
    "/settings/organizations/profile"
  );

const Page = async () => {
  const session = await getServerSession({ req: buildLegacyRequest(await headers(), await cookies()) });
  const userId = session?.user?.id;
  if (!userId) redirect("/auth/login");

  // Membership lookup by the session user id; reviewed platform scope (the page is the entry to org creation).
  const memberships = await runWithTwPlatform("org-profile", async () =>
    prisma.organizationMember.findMany({
      where: { userId },
      orderBy: { createdAt: "desc" },
      select: { role: true, org: { select: { name: true, slug: true, logoUrl: true } } },
    })
  );
  // Show the newest organisation the user created (just-created lands here), skipping the auto-provisioned personal one (slug u-<id>).
  const m = memberships.find((x) => !/^u-\d+$/.test(x.org.slug)) ?? null;
  if (!m) redirect("/onboarding/organization/about");

  const t = await getTranslate();
  return (
    <SettingsHeader title={t("profile")} description={t("org_profile_description")} borderInShellHeader={true}>
      <div className="flex flex-col gap-4" data-testid="org-profile">
        {m.org.logoUrl ? <img src={m.org.logoUrl} alt="" className="h-16 w-16 rounded-md object-cover" /> : null}
        <div>
          <p className="text-subtle text-xs">{t("organization_name")}</p>
          <p className="text-emphasis text-base font-medium" data-testid="org-profile-name">
            {m.org.name}
          </p>
        </div>
        <div>
          <p className="text-subtle text-xs">{t("organization_url")}</p>
          <p className="text-default text-sm" data-testid="org-profile-slug">
            {m.org.slug}
          </p>
        </div>
        <a href="/onboarding/organization/about" className="text-emphasis text-sm underline">
          {t("create_org")}
        </a>
      </div>
    </SettingsHeader>
  );
};

export default Page;
