import { createHash, randomBytes } from "node:crypto";
import process from "node:process";

import { WEBAPP_URL } from "@calcom/lib/constants";
import { prisma } from "@calcom/prisma";

/** next-auth's email provider stores sha256(token + secret); the callback hashes the same way. */
export const hashEmailSignInToken = (token: string, secret: string) =>
  createHash("sha256").update(`${token}${secret}`).digest("hex");

/**
 * J9: a verified email address proved mailbox ownership, so the verify link signs the user in.
 * Mints a one-time next-auth email-provider token and returns the callback URL that turns it into a session
 * (the token is consumed there; it expires in 5 minutes and is created only after the verification token matched).
 */
export async function buildVerifiedSignInUrl({
  email,
  callbackUrl,
}: {
  email: string;
  callbackUrl: string;
}): Promise<string | null> {
  const secret = process.env.NEXTAUTH_SECRET;
  if (!secret) {
    // Without the secret no sign-in token can be minted: the verify link falls back to the login wall (the old bounce).
    console.warn("[verifiedSignInUrl] NEXTAUTH_SECRET is unset: the verify link cannot sign the user in and will land on login");
    return null;
  }
  const identifier = email.toLowerCase();
  const token = randomBytes(32).toString("hex");
  await prisma.verificationToken.create({
    data: {
      identifier,
      token: hashEmailSignInToken(token, secret),
      expires: new Date(Date.now() + 5 * 60 * 1000),
    },
  });
  const params = new URLSearchParams({ callbackUrl, token, email: identifier });
  return `${WEBAPP_URL}/api/auth/callback/email?${params.toString()}`;
}
