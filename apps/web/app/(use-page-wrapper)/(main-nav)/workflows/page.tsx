import { getServerSession } from "@calcom/features/auth/lib/getServerSession";
import { readWaSettings } from "@calcom/features/tw-whatsapp/settings";
import { whatsaffConfigFromEnv } from "@calcom/features/tw-whatsapp/sender";
import { listWhatsaffNumbers } from "@calcom/features/tw-whatsapp/senderResolver";
import { prisma } from "@calcom/prisma";
import { withTwOrg } from "@calcom/prisma/tw-org-context";
import { buildLegacyRequest } from "@lib/buildLegacyCtx";
import { _generateMetadata, getTranslate } from "app/_utils";
import { ShellMainAppDir } from "app/(use-page-wrapper)/(main-nav)/ShellMainAppDir";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { WorkflowsClient } from "~/workflows/workflows-client";

export const dynamic = "force-dynamic";

export const generateMetadata = async () =>
  await _generateMetadata(
    (t) => t("tw_wa_title"),
    (t) => t("tw_wa_meta_description"),
    undefined,
    undefined,
    "/workflows"
  );

const Page = async () => {
  const session = await getServerSession({ req: buildLegacyRequest(await headers(), await cookies()) });
  const orgId = session?.user?.twOrgId;
  const userId = session?.user?.id;
  if (!userId) return redirect("/auth/login?callbackUrl=/workflows");
  if (!orgId) return redirect("/settings/my-account/profile");

  const data = await withTwOrg(prisma, orgId, async (tx) => {
    const member = await tx.organizationMember.findFirst({
      where: { orgId, userId },
      select: { role: true },
    });
    const isAdmin = member?.role === "owner" || member?.role === "admin";
    const eventTypes = await tx.eventType.findMany({
      where: isAdmin ? {} : { userId },
      orderBy: { id: "asc" },
      select: { id: true, title: true, slug: true, metadata: true, bookingFields: true },
    });
    const org = await tx.organization.findUnique({
      where: { id: orgId },
      select: {
        waSenderMode: true,
        waSenderPhoneNumberId: true,
        waSenderDisplayNumber: true,
        waSenderVerifiedAt: true,
      },
    });
    return { isAdmin, eventTypes, org };
  });

  let numbers: { id: string; display: string }[] = [];
  const cfg = whatsaffConfigFromEnv();
  if (data.isAdmin && cfg) numbers = await listWhatsaffNumbers(cfg).catch(() => []);

  const t = await getTranslate();
  return (
    <ShellMainAppDir heading={t("tw_wa_title")} subtitle={t("tw_wa_subtitle")}>
      <WorkflowsClient
        isAdmin={data.isAdmin}
        sender={{
          mode: data.org?.waSenderMode === "own" ? "own" : "shared",
          phoneNumberId: data.org?.waSenderPhoneNumberId ?? null,
          displayNumber: data.org?.waSenderDisplayNumber ?? null,
          verified: !!data.org?.waSenderVerifiedAt,
          numbers,
        }}
        eventTypes={data.eventTypes.map((e) => ({
          id: e.id,
          title: e.title,
          slug: e.slug,
          settings: readWaSettings(e.metadata, e.bookingFields),
        }))}
      />
    </ShellMainAppDir>
  );
};

export default Page;
