# Timeway tasker drain (t_9edff018)

`GET /api/tasks/cron` runs `TaskProcessor.processQueue()`; nothing in Coolify called it, so tasks (including the
timewayPassportSeat seat-sync add/remove rows) stayed queued. This is the per-minute caller.

## What runs
Host cron `/etc/cron.d/timeway-tasker-drain` -> `/opt/timeway-tasker-drain/tasker-drain.sh` every minute on the
Coolify host. The script `docker exec`s into the running `timeway-web` container (uuid `poyzdsncp9jsvc3gr4hkitaf`)
and curls `http://127.0.0.1:$PORT/api/tasks/cron` with `Authorization: Bearer $CRON_SECRET`, reading the value from
the container env. No secret on host disk, in argv or in the log. `flock` prevents stacking.

## Env name
`CRON_SECRET` on `timeway-web` (Coolify env, production; Infisical `timeway:/` by name). The route accepts only
`Bearer CRON_SECRET`; `CRON_API_KEY` returns 401. Auth behaviour is unchanged by this change.

## Install / update
On the host: `ops/tasker-drain/install.sh` (idempotent, additive).

## Verify
- `tail /var/log/timeway-tasker-drain.log` -> one line per minute: `<utc ts> <container> http=200`.
- `http=000` = `CRON_SECRET` not set in the container; `http=401` = wrong value; `no-container` = app down.
- Queue: rows in `Task` with `succeededAt` set after a run.

## Stop
`rm /etc/cron.d/timeway-tasker-drain` (script and log are inert).
