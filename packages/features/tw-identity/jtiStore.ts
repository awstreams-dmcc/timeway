const IDENTIFIER = "passport-jti";

interface JtiPrisma {
  verificationToken: {
    create(args: { data: { identifier: string; token: string; expires: Date } }): Promise<unknown>;
    deleteMany(args: { where: { identifier: string; expires: { lt: Date } } }): Promise<unknown>;
  };
}

/**
 * Durable one-time claim for Passport grant ids (shared by every app instance through the DB).
 * Uses VerificationToken (token is unique), so a second claim of the same jti fails on the unique
 * constraint. Any other DB error propagates: sign-in fails closed rather than skipping the guard.
 */
export function makePrismaClaimJti(db: JtiPrisma) {
  return async function claimJti(jti: string, ttlSeconds: number): Promise<boolean> {
    const now = new Date();
    await db.verificationToken.deleteMany({ where: { identifier: IDENTIFIER, expires: { lt: now } } });
    try {
      await db.verificationToken.create({
        data: { identifier: IDENTIFIER, token: `${IDENTIFIER}:${jti}`, expires: new Date(now.getTime() + ttlSeconds * 1000) },
      });
      return true;
    } catch (e) {
      if ((e as { code?: string })?.code === "P2002") return false;
      throw e;
    }
  };
}
