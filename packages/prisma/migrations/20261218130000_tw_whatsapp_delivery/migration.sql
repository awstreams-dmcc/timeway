-- WA-METER-b: delivered-message counter. Additive only: one new table, two indexes, one FK, RLS on the new table.
-- Not applied to the live timeway DB by this PR (migration = Gosi's effect step, backup <= 24 h first).

-- CreateTable
CREATE TABLE "public"."tw_whatsapp_delivery" (
    "id" UUID NOT NULL,
    "orgId" UUID NOT NULL,
    "messageId" TEXT NOT NULL,
    "channel" TEXT NOT NULL DEFAULT 'whatsapp',
    "units" INTEGER NOT NULL DEFAULT 1,
    "period" TEXT NOT NULL,
    "deliveredAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "tw_whatsapp_delivery_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "tw_whatsapp_delivery_messageId_key" ON "public"."tw_whatsapp_delivery"("messageId");

-- CreateIndex
CREATE INDEX "tw_whatsapp_delivery_orgId_period_idx" ON "public"."tw_whatsapp_delivery"("orgId", "period");

-- AddForeignKey
ALTER TABLE "public"."tw_whatsapp_delivery" ADD CONSTRAINT "tw_whatsapp_delivery_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "public"."tw_organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Row-level security: same fail-closed NULLIF policy as the TW-T9.2d tables (20261105120200).
ALTER TABLE "public"."tw_whatsapp_delivery" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."tw_whatsapp_delivery" FORCE ROW LEVEL SECURITY;
CREATE POLICY "tw_whatsapp_delivery_isolation" ON "public"."tw_whatsapp_delivery"
  USING (
    current_setting('app.tw_platform', true) = 'on'
    OR "orgId" = NULLIF(current_setting('app.tw_org_id', true), '')::uuid
  )
  WITH CHECK (
    current_setting('app.tw_platform', true) = 'on'
    OR "orgId" = NULLIF(current_setting('app.tw_org_id', true), '')::uuid
  );
