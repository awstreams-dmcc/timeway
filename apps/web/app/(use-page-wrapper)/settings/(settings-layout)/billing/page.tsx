import { getLocale } from "@calcom/features/auth/lib/getLocale";
import { getServerSession } from "@calcom/features/auth/lib/getServerSession";
import { CustomHostnameRepository } from "@calcom/features/customHostnames/repositories/CustomHostnameRepository";
import SettingsHeader from "@calcom/features/settings/appDir/SettingsHeader";
import { twOrgIdOf } from "@calcom/lib/server/tw-org-scope/session";
import { prisma } from "@calcom/prisma";
import { withTwOrg } from "@calcom/prisma/tw-org-context";
import { userMetadata } from "@calcom/prisma/zod-utils";
import { buildLegacyRequest } from "@lib/buildLegacyCtx";
import { loadBillingView } from "@lib/tw-billing/billingView";
import { getOrProvisionExternalRef } from "@lib/tw-billing/externalRef";
import { passportConfigFromEnv } from "@lib/tw-billing/entitlement";
import { _generateMetadata, getTranslate } from "app/_utils";
import { cookies, headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import BillingPlan from "~/settings/billing/billing-plan";

export const dynamic = "force-dynamic";

export const generateMetadata = async () =>
  await _generateMetadata(
    (t) => t("billing"),
    (t) => t("tw_billing_desc"),
    undefined,
    undefined,
    "/settings/billing"
  );

const Page = async ({ searchParams }: { searchParams?: Promise<{ checkout?: string; endsAt?: string }> }) => {
  const sp = await searchParams;
  const checkoutReturned = sp?.checkout === "success";
  const endsAtRaw = Number(sp?.endsAt);
  const endsAt = Number.isInteger(endsAtRaw) && endsAtRaw > 0 ? endsAtRaw : null;
  const session = await getServerSession({ req: buildLegacyRequest(await headers(), await cookies()) });
  const view = await loadBillingView(session?.user?.id, twOrgIdOf(session?.user), {
    listAdminOrgIds: (userId) => new CustomHostnameRepository(prisma).listAdminOrgIds(userId),
    isMemberOfOrg: async (userId, orgId) => {
      const m = await withTwOrg(prisma, orgId, (tx) =>
        tx.organizationMember.findFirst({ where: { userId, orgId }, select: { orgId: true } })
      );
      return !!m;
    },
    getExternalRef: (orgId) => getOrProvisionExternalRef(orgId, passportConfigFromEnv()),
    passport: passportConfigFromEnv(),
    countMembers: (orgId) =>
      withTwOrg(prisma, orgId, (tx) => tx.organizationMember.count({ where: { orgId } })),
    getUsedSince: (orgId, since) =>
      withTwOrg(prisma, orgId, async (tx) => {
        const a = await tx.whatsappDelivery.aggregate({ where: { orgId, deliveredAt: { gte: since } }, _sum: { units: true } });
        return a._sum.units ?? 0;
      }),
    getUsedUnits: (orgId, period) =>
      withTwOrg(prisma, orgId, async (tx) => {
        const a = await tx.whatsappDelivery.aggregate({ where: { orgId, period }, _sum: { units: true } });
        return a._sum.units ?? 0;
      }),
  });
  if (view.kind === "login") redirect("/auth/login");
  if (view.kind === "notFound") notFound();

  const me = await prisma.user.findUnique({ where: { id: session?.user?.id }, select: { metadata: true } });
  const meta = userMetadata.safeParse(me?.metadata);
  const trialEndsAt = meta.success ? (meta.data?.planTrialEndsAt ?? null) : null;

  const t = await getTranslate();
  const locale = await getLocale(buildLegacyRequest(await headers(), await cookies()));
  return (
    <SettingsHeader title={t("billing")} description={t("tw_billing_desc")} borderInShellHeader={true}>
      <BillingPlan
        role={view.role}
        plan={view.plan}
        sub={view.sub}
        meter={view.meter}
        seats={view.seats}
        invoices={view.invoices}
        endsAt={endsAt}
        locale={locale}
        trialEndsAt={trialEndsAt}
        checkoutReturned={checkoutReturned}
        t={t}
      />
    </SettingsHeader>
  );
};

export default Page;
