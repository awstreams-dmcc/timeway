-- Event-type metadata.twWhatsapp: backfill missing keys with the J3-2 default workflow
-- (enabled true, confirmation true, reminderWindows [1440]); existing values are never overwritten.
-- Additive: only adds absent JSON keys on rows that already carry a twWhatsapp object. No schema change.
-- Not applied to the live timeway DB by this PR (migration = Gosi's effect step, verified backup <= 24 h first).
-- Idempotent: a second run matches no rows.
UPDATE "public"."EventType"
SET "metadata" = jsonb_set(
  "metadata"::jsonb,
  '{twWhatsapp}',
  jsonb_build_object('enabled', true, 'confirmation', true, 'reminderWindows', jsonb_build_array(1440))
    || ("metadata"::jsonb -> 'twWhatsapp')
)::jsonb
WHERE jsonb_typeof("metadata"::jsonb -> 'twWhatsapp') = 'object'
  AND NOT ("metadata"::jsonb -> 'twWhatsapp' ?& ARRAY['enabled', 'confirmation', 'reminderWindows']);
