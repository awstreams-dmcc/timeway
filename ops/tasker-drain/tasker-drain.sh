#!/bin/bash
# t_9edff018: drain the Timeway tasker queue once. Host cron runs this every minute.
# Calls GET /api/tasks/cron INSIDE the running timeway-web container, so the Bearer value is read from the
# container's own env (CRON_SECRET, set in Coolify) and never lands on the host disk, in argv or in a log.
# Exit 0 only on HTTP 2xx. Logs one line per run: timestamp, container, http code.
set -uo pipefail
APP_UUID="${TIMEWAY_WEB_UUID:-poyzdsncp9jsvc3gr4hkitaf}"
LOG="${TASKER_DRAIN_LOG:-/var/log/timeway-tasker-drain.log}"
exec 9>/var/lock/timeway-tasker-drain.lock
flock -n 9 || exit 0   # previous drain still running: skip, never stack
c=$(docker ps --filter "name=^${APP_UUID}-" --format '{{.Names}}' | head -1)
ts=$(date -u +%FT%TZ)
if [ -z "$c" ]; then echo "$ts no-container uuid=$APP_UUID" >> "$LOG"; exit 1; fi
code=$(docker exec "$c" sh -c '
  [ -n "${CRON_SECRET:-}" ] || { echo 000; exit 0; }
  curl -s -o /dev/null -m 55 -w "%{http_code}" -H "Authorization: Bearer ${CRON_SECRET}" "http://127.0.0.1:${PORT:-3000}/api/tasks/cron"' 2>/dev/null)
echo "$ts $c http=${code:-000}" >> "$LOG"
case "$code" in 2??) exit 0;; *) exit 1;; esac
