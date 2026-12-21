import { prisma } from "@calcom/prisma";
import { withTwOrg } from "@calcom/prisma/tw-org-context";
import type { PassportConfig } from "./entitlement";
import { resolveExternalRef } from "./ensurePassportOrg";

/** Passport org id for a Timeway org, provisioned on first use (see ensurePassportOrg.ts). */
export function getOrProvisionExternalRef(orgId: string, passport: PassportConfig | null): Promise<string | null> {
  return resolveExternalRef(orgId, {
    passport,
    readExternalRef: (id) =>
      withTwOrg(prisma, id, (tx) =>
        tx.organization.findUnique({ where: { id }, select: { externalRef: true, name: true } })
      ),
    storeExternalRef: (id, ref) =>
      withTwOrg(prisma, id, async (tx) => {
        await tx.organization.updateMany({ where: { id, externalRef: null }, data: { externalRef: ref } });
        const o = await tx.organization.findUnique({ where: { id }, select: { externalRef: true } });
        return o?.externalRef ?? ref;
      }),
  });
}
