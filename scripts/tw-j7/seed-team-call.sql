-- J7 fixture (t_d285fc73): event type "Team call" (round-robin) on team Sales QA (Team.id 8, slug sales-qa).
-- Hosts: A = awstreams-qa (users.id 31, Google calendar connected), B = md@awstreams.com (users.id 32).
-- Usage (psql as DB owner/superuser, test tenant only):
--   psql "$URL" -X -v ON_ERROR_STOP=1 -v mode=dry-run -f seed-team-call.sql   (BEGIN..ROLLBACK)
--   psql "$URL" -X -v ON_ERROR_STOP=1 -v mode=apply   -f seed-team-call.sql   (BEGIN..COMMIT)
-- Additive only, idempotent (re-run reuses the existing row), no DELETE/DDL. Prod apply only after
-- a verified backup <= 24 h and after the deploy that carries #388 (md joins the org on invite accept).
\set QUIET on
\if :{?mode}
\else
  \set mode dry-run
\endif
SELECT (:'mode' IN ('apply','dry-run')) AS mode_ok, (:'mode' = 'apply') AS is_apply \gset
\if :mode_ok
\else
  \echo 'mode must be dry-run or apply'
  \quit 3
\endif
BEGIN;
-- the team's org = its owner's org; the twOrgId column default reads this setting
SELECT set_config('app.tw_org_id', u."twOrgId"::text, true) FROM users u WHERE u.id = 31;
CREATE TEMP TABLE m(k text, v text) ON COMMIT DROP;
DO $$
DECLARE et int; t8 int; a_ok boolean; b_ok boolean; b_org boolean;
BEGIN
  SELECT id INTO t8 FROM "Team" WHERE id = 8 AND slug = 'sales-qa';
  IF t8 IS NULL THEN RAISE EXCEPTION 'team sales-qa (id 8) missing'; END IF;
  SELECT EXISTS (SELECT 1 FROM "Membership" WHERE "teamId"=8 AND "userId"=31 AND accepted) INTO a_ok;
  IF NOT a_ok THEN RAISE EXCEPTION 'host A (31) is not an accepted member of team 8'; END IF;
  -- B must already be in A's org (arrives via the #388 invite accept); never forge that here
  SELECT EXISTS (SELECT 1 FROM users b JOIN users a ON a.id=31 WHERE b.id=32 AND b."twOrgId" = a."twOrgId") INTO b_org;
  IF NOT b_org THEN RAISE EXCEPTION 'md (32) is not in the Sales QA org yet: #388 not live / invite not accepted'; END IF;
  SELECT EXISTS (SELECT 1 FROM "Membership" WHERE "teamId"=8 AND "userId"=32 AND accepted) INTO b_ok;
  IF NOT b_ok THEN
    INSERT INTO "Membership"("teamId","userId",role,accepted) VALUES (8,32,'MEMBER',true);
  END IF;
  SELECT id INTO et FROM "EventType" WHERE "teamId"=8 AND slug='team-call';
  IF et IS NULL THEN
    INSERT INTO "EventType"(title,slug,length,"teamId","schedulingType","scheduleId",locations,"minimumBookingNotice",hidden,"bookingFields")
    VALUES ('Team call','team-call',30,8,'roundRobin',NULL,
      '[{"type":"integrations:google:meet"}]'::jsonb, 60, false,
      '[{"name":"attendeePhoneNumber","type":"phone","hidden":false,"sources":[{"id":"default","type":"default","label":"Default"}],"editable":"system-but-optional","required":false,"defaultLabel":"phone_number"}]'::jsonb)
    RETURNING id INTO et;
  END IF;
  INSERT INTO "Host"("userId","eventTypeId","isFixed")
    SELECT x, et, false FROM unnest(ARRAY[31,32]) x
    WHERE NOT EXISTS (SELECT 1 FROM "Host" h WHERE h."eventTypeId"=et AND h."userId"=x);
  INSERT INTO m VALUES ('team_id','8'),('event_type_id',et::text),
    ('hosts',(SELECT string_agg("userId"::text,',' ORDER BY "userId") FROM "Host" WHERE "eventTypeId"=et));
END $$;
SELECT k||'='||v FROM m;
\if :is_apply
COMMIT;
\else
ROLLBACK;
\endif
