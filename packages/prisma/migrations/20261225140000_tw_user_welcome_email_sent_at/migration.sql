-- TW-WELCOME-EMAIL / t_b3573cf4 (PR2). Additive: one nullable column on "users", then a one-time backfill of
-- that new column only, so no existing verified user is ever sent a welcome email. No row of any other column
-- is touched, nothing dropped. Needs a verified backup <= 24 h before the carrier applies it.
ALTER TABLE "public"."users" ADD COLUMN IF NOT EXISTS "welcomeEmailSentAt" TIMESTAMP(3);
UPDATE "public"."users" SET "welcomeEmailSentAt" = NOW() WHERE "emailVerified" IS NOT NULL AND "welcomeEmailSentAt" IS NULL;
