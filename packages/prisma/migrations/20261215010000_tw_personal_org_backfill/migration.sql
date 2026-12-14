-- TW-ONBOARD-ORG: give every org-less user a personal tw_organization (owner member) and stamp their rows.
-- Additive and idempotent (only users.twOrgId IS NULL; org slug 'u-<id>' is unique per user). No DROP/DELETE.
-- Legacy users (ids 9-13 on prod) and any sign-up made while sign-up created no org.
SELECT set_config('app.tw_platform', 'on', true);

INSERT INTO "public"."tw_organization" ("id", "slug", "name", "updatedAt")
SELECT gen_random_uuid(), 'u-' || u."id", COALESCE(NULLIF(u."name", ''), NULLIF(u."username", ''), u."email"), CURRENT_TIMESTAMP
FROM "public"."users" u
WHERE u."twOrgId" IS NULL
ON CONFLICT ("slug") DO NOTHING;

INSERT INTO "public"."tw_organization_member" ("id", "orgId", "userId", "role")
SELECT gen_random_uuid(), o."id", u."id", 'owner'
FROM "public"."users" u
JOIN "public"."tw_organization" o ON o."slug" = 'u-' || u."id"
WHERE u."twOrgId" IS NULL
ON CONFLICT ("orgId", "userId") DO NOTHING;

UPDATE "public"."users" u SET "twOrgId" = o."id"
FROM "public"."tw_organization" o
WHERE u."twOrgId" IS NULL AND o."slug" = 'u-' || u."id";

UPDATE "public"."Schedule" s SET "twOrgId" = u."twOrgId" FROM "public"."users" u
WHERE s."userId" = u."id" AND s."twOrgId" IS NULL AND u."twOrgId" IS NOT NULL;
UPDATE "public"."EventType" e SET "twOrgId" = u."twOrgId" FROM "public"."users" u
WHERE e."userId" = u."id" AND e."twOrgId" IS NULL AND u."twOrgId" IS NOT NULL;
UPDATE "public"."Credential" c SET "twOrgId" = u."twOrgId" FROM "public"."users" u
WHERE c."userId" = u."id" AND c."twOrgId" IS NULL AND u."twOrgId" IS NOT NULL;
UPDATE "public"."Booking" b SET "twOrgId" = u."twOrgId" FROM "public"."users" u
WHERE b."userId" = u."id" AND b."twOrgId" IS NULL AND u."twOrgId" IS NOT NULL;
