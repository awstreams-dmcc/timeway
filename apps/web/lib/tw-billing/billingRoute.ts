import { getServerSession } from "@calcom/features/auth/lib/getServerSession";
import { CustomHostnameRepository } from "@calcom/features/customHostnames/repositories/CustomHostnameRepository";
import { WEBAPP_URL } from "@calcom/lib/constants";
import { twOrgIdOf } from "@calcom/lib/server/tw-org-scope/session";
import { prisma } from "@calcom/prisma";
import { withTwOrg } from "@calcom/prisma/tw-org-context";
import { buildLegacyRequest } from "@lib/buildLegacyCtx";
import { cookies, headers } from "next/headers";
import { NextResponse } from "next/server";
import { passportConfigFromEnv } from "./entitlement";
import { type BillingAction, startBillingSession } from "./passportBilling";

export async function runBillingRoute(action: BillingAction | null) {
  if (!action) return NextResponse.json({ error: "invalid plan or interval" }, { status: 400 });
  const session = await getServerSession({ req: buildLegacyRequest(await headers(), await cookies()) });
  const result = await startBillingSession(
    session?.user?.id,
    session?.user?.email,
    twOrgIdOf(session?.user),
    action,
    {
      listAdminOrgIds: (userId) => new CustomHostnameRepository(prisma).listAdminOrgIds(userId),
      getExternalRef: async (orgId) => {
        const o = await withTwOrg(prisma, orgId, (tx) =>
          tx.organization.findUnique({ where: { id: orgId }, select: { externalRef: true } })
        );
        return o?.externalRef ?? null;
      },
      passport: passportConfigFromEnv(),
      appUrl: WEBAPP_URL,
    }
  );
  if (result.status !== 200) {
    return NextResponse.json(
      { error: result.error, ...(result.code ? { code: result.code } : {}) },
      { status: result.status }
    );
  }
  if ("preview" in result) return NextResponse.json({ preview: result.preview });
  return NextResponse.json({
    url: result.url,
    ...(result.periodEnd !== undefined
      ? { periodEnd: result.periodEnd, canceledNow: result.canceledNow }
      : {}),
  });
}
