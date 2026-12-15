"use server";

import { getServerSession } from "@calcom/features/auth/lib/getServerSession";
import { createOrganization, type CreateOrganizationResult } from "@calcom/lib/server/tw-org-scope/createOrganization";
import { prisma } from "@calcom/prisma";
import { runWithTwPlatform } from "@calcom/prisma/tw-org-context";
import { buildLegacyRequest } from "@lib/buildLegacyCtx";
import { cookies, headers } from "next/headers";

export async function createOrganizationAction(input: {
  name: string;
  slug: string;
  logoUrl?: string | null;
}): Promise<CreateOrganizationResult | { ok: false; field: "form"; code: "unauthenticated" }> {
  // userId comes from the signed session only, never from the request body.
  const session = await getServerSession({ req: buildLegacyRequest(await headers(), await cookies()) });
  const userId = session?.user?.id;
  if (!userId) return { ok: false, field: "form", code: "unauthenticated" };
  // Reviewed platform scope: the caller may have no org yet, and the new org row cannot pre-exist in any org scope.
  return await runWithTwPlatform("org-create", async () =>
    createOrganization(prisma, {
      userId,
      name: String(input.name ?? ""),
      slug: String(input.slug ?? ""),
      logoUrl: input.logoUrl ? String(input.logoUrl) : null,
    })
  );
}
