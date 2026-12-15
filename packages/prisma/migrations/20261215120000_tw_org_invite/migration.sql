-- TW-MEMBERS (/members): pending organization invites.
-- Additive only: one new table, two indexes, one FK, RLS on the new table. No existing table is altered.
-- Not applied to the live timeway DB by this PR (migration = Gosi's effect step, backup <= 24 h first).

-- CreateTable
CREATE TABLE "public"."tw_organization_invite" (
    "id" UUID NOT NULL,
    "orgId" UUID NOT NULL,
    "email" TEXT NOT NULL,
    "role" "public"."OrganizationMemberRole" NOT NULL DEFAULT 'member',
    "tokenHash" TEXT NOT NULL,
    "invitedById" INTEGER NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "acceptedAt" TIMESTAMP(3),
    "lastSentAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "tw_organization_invite_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "tw_organization_invite_tokenHash_key" ON "public"."tw_organization_invite"("tokenHash");

-- CreateIndex
CREATE UNIQUE INDEX "tw_organization_invite_orgId_email_key" ON "public"."tw_organization_invite"("orgId", "email");

-- AddForeignKey
ALTER TABLE "public"."tw_organization_invite" ADD CONSTRAINT "tw_organization_invite_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "public"."tw_organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Row-level security: same fail-closed NULLIF policy as the TW-T9.2d tables (20261105120200).
ALTER TABLE "public"."tw_organization_invite" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."tw_organization_invite" FORCE ROW LEVEL SECURITY;
CREATE POLICY "tw_organization_invite_isolation" ON "public"."tw_organization_invite"
  USING (
    current_setting('app.tw_platform', true) = 'on'
    OR "orgId" = NULLIF(current_setting('app.tw_org_id', true), '')::uuid
  )
  WITH CHECK (
    current_setting('app.tw_platform', true) = 'on'
    OR "orgId" = NULLIF(current_setting('app.tw_org_id', true), '')::uuid
  );
