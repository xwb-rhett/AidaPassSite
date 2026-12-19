#!/usr/bin/env bash
# Daily backup: SQLite online snapshot + player-uploaded article images.
set -euo pipefail
cd /opt/aidapass/current
env DATABASE_PATH=/var/lib/aidapass/aidapass.sqlite \
  @NODE@ dist-server/cli.js backup /var/lib/aidapass/backups

if [[ -d /var/lib/aidapass/uploads ]]; then
  stamp="$(date -u +%Y%m%dT%H%M%SZ)"
  tar -czf "/var/lib/aidapass/backups/uploads-${stamp}.tar.gz" \
    -C /var/lib/aidapass uploads
  ls -1t /var/lib/aidapass/backups/uploads-*.tar.gz 2>/dev/null \
    | tail -n +8 | xargs -r rm -f
fi
