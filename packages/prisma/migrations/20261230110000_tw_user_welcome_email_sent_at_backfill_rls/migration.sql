-- TW-WELCOME-EMAIL / t_b3573cf4, corrective backfill (t_85e97680). Additive and idempotent: one UPDATE of
-- "welcomeEmailSentAt" only; no DDL, nothing dropped, no other column touched. Needs a verified backup <= 24 h.
--
-- Why this exists: 20261225140000 added the column and ran the same UPDATE, but "users" has FORCE ROW LEVEL
-- SECURITY (20261105120200) with policy users_tw_org_isolation, so even the owner (timeway_owner) only sees rows
-- when app.tw_platform = 'on' or twOrgId matches app.tw_org_id. The migration session set neither, so the policy
-- evaluated false/NULL for every row and the UPDATE matched 0 rows.
--
-- Fix: the platform scope the app uses for trusted provisioning code (set_config 'app.tw_platform' = 'on'), set
-- for this session only and reset at the end. Re-running is a no-op (predicate welcomeEmailSentAt IS NULL).
SELECT set_config('app.tw_platform', 'on', false);

UPDATE "public"."users" SET "welcomeEmailSentAt" = NOW() WHERE "emailVerified" IS NOT NULL AND "welcomeEmailSentAt" IS NULL;

SELECT set_config('app.tw_platform', '', false);
