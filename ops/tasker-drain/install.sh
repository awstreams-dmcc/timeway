#!/bin/bash
# Idempotent install on the Coolify host (62.171.141.202). Additive: one script, one /etc/cron.d file, one logrotate file.
set -euo pipefail
D="$(cd "$(dirname "$0")" && pwd)"
install -d -m 755 /opt/timeway-tasker-drain
install -m 755 "$D/tasker-drain.sh" /opt/timeway-tasker-drain/tasker-drain.sh
install -m 644 "$D/timeway-tasker-drain.cron" /etc/cron.d/timeway-tasker-drain
printf '/var/log/timeway-tasker-drain.log {\n  weekly\n  rotate 4\n  compress\n  missingok\n  notifempty\n}\n' > /etc/logrotate.d/timeway-tasker-drain
echo installed
