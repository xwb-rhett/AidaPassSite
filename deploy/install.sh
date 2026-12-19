#!/usr/bin/env bash
# Run as root on the target host. Does not enable Nginx or expose a new site.
set -euo pipefail
[[ "$EUID" -eq 0 ]] || { echo 'Run with sudo.' >&2; exit 1; }
source_dir="$(cd -- "$(dirname -- "$0")/.." && pwd -P)"
bash "$source_dir/deploy/preflight.sh"
release_id="${1:?Usage: sudo bash deploy/install.sh RELEASE_ID}"
[[ "$release_id" =~ ^[a-zA-Z0-9][a-zA-Z0-9._-]{0,63}$ ]] || { echo 'Invalid release ID.' >&2; exit 1; }
target="/opt/aidapass/releases/$release_id"
[[ ! -e "$target" ]] || { echo 'Release already exists; choose a new ID.' >&2; exit 1; }
node_binary="$(command -v node)"
[[ "$node_binary" == /usr/bin/node || "$node_binary" == /usr/local/bin/node ]] || { echo 'Node must be installed system-wide in /usr/bin or /usr/local/bin.' >&2; exit 1; }
[[ -f "$source_dir/dist-server/index.js" && -f "$source_dir/dist/index.html" ]] || { echo 'Incomplete release package.' >&2; exit 1; }
node "$source_dir/scripts/verify-release.mjs"
config=/etc/aidapass/aidapass.env
if [[ -f "$config" ]]; then
  node --env-file="$config" -e 'if(!/^[a-fA-F0-9]{64}$/.test(process.env.AIDAPASS_AUTH_KEY || "")) {console.error("Configure AIDAPASS_AUTH_KEY in /etc/aidapass/aidapass.env before upgrading. See docs/DEPLOYMENT.md.");process.exit(1)}'
elif [[ -f /var/lib/aidapass/aidapass.sqlite ]]; then
  echo 'Restore /etc/aidapass/aidapass.env and its original key before using an existing database.' >&2
  exit 1
fi
id aidapass >/dev/null 2>&1 || useradd --system --user-group --home-dir /var/lib/aidapass --shell /usr/sbin/nologin aidapass
install -d -m 755 /opt/aidapass /opt/aidapass/releases "$target"
install -d -m 700 -o aidapass -g aidapass /var/lib/aidapass /var/lib/aidapass/backups /var/lib/aidapass/uploads
install -d -m 750 -o root -g aidapass /etc/aidapass
cp -a "$source_dir/." "$target/"
cd "$target"
# Native modules are installed for Linux here; no Windows node_modules are packaged.
chown -R aidapass:aidapass "$target"
runuser -u aidapass -- env PATH=/usr/local/bin:/usr/bin:/bin npm_config_cache=/var/lib/aidapass/npm-cache npm ci --omit=dev --no-audit --no-fund
chown -R root:root "$target"
chmod -R a+rX "$target/dist"
if [[ ! -f "$config" ]]; then
  install -m 640 -o root -g aidapass deploy/aidapass.env.example "$config"
  # Only on a completely new site. Do not emit the key to stdout or the command line.
  node -e 'const fs=require("node:fs"), p=process.argv[1], key=require("node:crypto").randomBytes(32).toString("hex"); fs.writeFileSync(p,fs.readFileSync(p,"utf8").replace(/^AIDAPASS_AUTH_KEY=$/m,"AIDAPASS_AUTH_KEY="+key))' "$config"
fi
if [[ -f /var/lib/aidapass/aidapass.sqlite ]]; then
  runuser -u aidapass -- env DATABASE_PATH=/var/lib/aidapass/aidapass.sqlite "$node_binary" dist-server/cli.js backup /var/lib/aidapass/backups
fi
runuser -u aidapass -- env DATABASE_PATH=/var/lib/aidapass/aidapass.sqlite "$node_binary" dist-server/cli.js migrate
for unit in aidapass.service aidapass-backup.service; do sed "s|@NODE@|$node_binary|g" "deploy/$unit" > "/etc/systemd/system/$unit"; done
install -m 644 deploy/aidapass-backup.timer /etc/systemd/system/aidapass-backup.timer
sed "s|@NODE@|$node_binary|g" deploy/backup.sh > /usr/local/sbin/aidapass-backup
chmod 755 /usr/local/sbin/aidapass-backup
# Atomic switch, database remains outside releases.
ln -s "$target" /opt/aidapass/current.next
mv -Tf /opt/aidapass/current.next /opt/aidapass/current
systemctl daemon-reload
systemctl enable aidapass.service aidapass-backup.timer
systemctl restart aidapass.service
systemctl start aidapass-backup.timer
for attempt in {1..15}; do
  if curl --fail --silent http://127.0.0.1:3001/api/health; then
    echo; echo 'API ready. Configure origin, email, owner and Nginx/TLS using docs/DEPLOYMENT.md.'; exit 0
  fi
  sleep 1
done
echo 'API health check failed. See journalctl -u aidapass; previous release is retained for rollback.' >&2
exit 1
