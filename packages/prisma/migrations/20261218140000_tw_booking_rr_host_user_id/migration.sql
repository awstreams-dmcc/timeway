-- J7 / t_ae0176a0 (expand): explicit round-robin host on Booking. Additive: nullable column + index, no backfill,
-- no data rewritten. Legacy rows (NULL) keep the organiser/attendee credit logic. Applied by Gosi's effect step.
ALTER TABLE "public"."Booking" ADD COLUMN IF NOT EXISTS "rrHostUserId" INTEGER;
CREATE INDEX IF NOT EXISTS "Booking_eventTypeId_rrHostUserId_idx" ON "public"."Booking"("eventTypeId", "rrHostUserId");
