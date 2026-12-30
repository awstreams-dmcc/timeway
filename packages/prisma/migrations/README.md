# Migrations

## Data statements on FORCE-RLS tables run under the platform scope

Rule: any data statement (`UPDATE`, `INSERT`, `DELETE`) in a migration that touches a table with
`FORCE ROW LEVEL SECURITY` must, in the same transaction as the statement:

1. call `set_config('app.tw_platform','on',true)` before the statement, and
2. reset it afterward (`set_config('app.tw_platform','',true)`).

Why: FORCE-RLS applies to the table owner too. The migration session sets neither `app.tw_platform` nor
`app.tw_org_id`, so the isolation policy evaluates false/NULL for every row and the statement silently matches
0 rows. The migration "succeeds" and changes nothing.

The third argument must be `true` (transaction-local) so the scope cannot leak past the transaction. It must
be the same transaction as the data statement: a `set_config(..., true)` in an earlier transaction has
already expired. If the migration runner does not already run the file as one transaction, wrap the scope
call, the data statement and the reset in an explicit `BEGIN; ... COMMIT;`.

Pattern to follow: #523, migration `20261230110000_tw_user_welcome_email_sent_at_backfill_rls`, the corrective
backfill for `20261225140000_tw_user_welcome_email_sent_at` (that migration's `UPDATE` on `users` matched 0
rows for the reason above). It sets `app.tw_platform` to `on` around the `UPDATE` and resets it. It passes
`false` (session scope) where this rule requires `true` (transaction scope); use `true` in new migrations.

Counter-example: `20261218120000_tw_whatsapp_metadata_backfill` (`EventType`). Its `UPDATE` carries no
platform scope. The prod read shows 0 rows needing correction (t_85e97680), so this is recorded only and no
remediation is required.

Enforcement: checked in review (Gosi). A data statement on a FORCE-RLS table without the scope is a review
finding.

Schema changes (DDL) are not covered by this rule; it applies to data statements only.
