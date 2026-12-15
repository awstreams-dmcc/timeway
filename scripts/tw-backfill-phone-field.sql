-- t_ade54940 (J3-2 item 3): additive, idempotent backfill of the system phone booking field
-- (attendeePhoneNumber, same shape as SEED_PHONE_FIELD in packages/features/tw-onboarding/seed.ts, #367)
-- onto every existing EventType that lacks one. Existing fields are never modified or removed; the phone
-- field is prepended. NULL / non-array bookingFields become [phone] (getBookingFields merges the code
-- defaults under stored fields, as #367 relies on).
--
--   dry run: psql "$DB" -v ON_ERROR_STOP=1 -f scripts/tw-backfill-phone-field.sql
--   apply:   psql "$DB" -v ON_ERROR_STOP=1 -v apply=1 -f scripts/tw-backfill-phone-field.sql
-- Prints would_change / changed, then a readback (total, with exactly one phone field, with none, with >1).
\if :{?apply}
\else
\set apply 0
\endif

BEGIN;

CREATE TEMP TABLE _phone_target AS
SELECT e.id
FROM "EventType" e
WHERE NOT EXISTS (
  SELECT 1
  FROM jsonb_array_elements(CASE WHEN jsonb_typeof(e."bookingFields") = 'array' THEN e."bookingFields" ELSE '[]'::jsonb END) f
  WHERE f->>'name' = 'attendeePhoneNumber'
);

SELECT count(*) AS would_change FROM _phone_target \gset
\echo would_change=:would_change

\if :apply
WITH upd AS (
  UPDATE "EventType" e
  SET "bookingFields" = jsonb_build_array(
        jsonb_build_object(
          'defaultLabel', 'phone_number', 'type', 'phone', 'name', 'attendeePhoneNumber',
          'required', true, 'hidden', false, 'editable', 'system-but-optional',
          'sources', jsonb_build_array(jsonb_build_object('label', 'Default', 'id', 'default', 'type', 'default'))
        )
      ) || CASE WHEN jsonb_typeof(e."bookingFields") = 'array' THEN e."bookingFields" ELSE '[]'::jsonb END
  FROM _phone_target t
  WHERE e.id = t.id
  RETURNING e.id
)
SELECT count(*) AS changed FROM upd \gset
\echo changed=:changed
\endif

SELECT count(*) AS total,
       count(*) FILTER (WHERE n = 1) AS exactly_one,
       count(*) FILTER (WHERE n = 0) AS none,
       count(*) FILTER (WHERE n > 1) AS duplicated,
       count(*) FILTER (WHERE n >= 1 AND shown) AS shown
FROM (
  SELECT e.id,
         (SELECT count(*) FROM jsonb_array_elements(CASE WHEN jsonb_typeof(e."bookingFields")='array' THEN e."bookingFields" ELSE '[]'::jsonb END) f WHERE f->>'name'='attendeePhoneNumber') AS n,
         NOT EXISTS (SELECT 1 FROM jsonb_array_elements(CASE WHEN jsonb_typeof(e."bookingFields")='array' THEN e."bookingFields" ELSE '[]'::jsonb END) f WHERE f->>'name'='attendeePhoneNumber' AND (f->>'hidden')::boolean) AS shown
  FROM "EventType" e
) q;

COMMIT;
