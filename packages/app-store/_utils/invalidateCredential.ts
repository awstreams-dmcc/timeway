import prisma from "@calcom/prisma";
import type { CredentialPayload } from "@calcom/types/Credential";

/** Returns true only when this call flipped the credential from valid to invalid. */
export const invalidateCredential = async (credentialId: CredentialPayload["id"]): Promise<boolean> => {
  const credential = await prisma.credential.findUnique({
    where: {
      id: credentialId,
    },
  });

  if (credential) {
    await prisma.credential.update({
      where: {
        id: credentialId,
      },
      data: {
        invalid: true,
      },
    });
    return !credential.invalid;
  }
  return false;
};
