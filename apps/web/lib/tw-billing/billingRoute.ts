import { getServerSession } from "@calcom/features/auth/lib/getServerSession";
import { CustomHostnameRepository } from "@calcom/features/customHostnames/repositories/CustomHostnameRepository";
import { WEBAPP_URL } from "@calcom/lib/constants";
import { twOrgIdOf } from "@calcom/lib/server/tw-org-scope/session";
import { prisma } from "@calcom/prisma";
import { buildLegacyRequest } from "@lib/buildLegacyCtx";
import { cookies, headers } from "next/headers";
import { NextResponse } from "next/server";
import { getOrProvisionExternalRef } from "./externalRef";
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
      getExternalRef: (orgId) => getOrProvisionExternalRef(orgId, passportConfigFromEnv()),
      passport: passportConfigFromEnv(),
      getOwnerPhone: async (userId) =>
        (await prisma.verifiedNumber.findFirst({ where: { userId }, orderBy: { id: "desc" }, select: { phoneNumber: true } }))
          ?.phoneNumber ?? null,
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
