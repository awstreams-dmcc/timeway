import prisma from "@calcom/prisma";
import type { CredentialPayload } from "@calcom/types/Credential";

/**
 * Atomically flips a credential from valid to invalid with a single conditional UPDATE.
 * Returns true only when this call changed a row; false if the credential was already
 * invalid or does not exist. Callers send the owner notification only on true, so
 * concurrent invalidations of the same credential produce one email.
 */
export const invalidateCredential = async (credentialId: CredentialPayload["id"]): Promise<boolean> => {
  const { count } = await prisma.credential.updateMany({
    where: { id: credentialId, invalid: false },
    data: { invalid: true },
  });
  return count > 0;
};
