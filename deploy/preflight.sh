#!/usr/bin/env bash
set -euo pipefail
[[ "$(uname -m)" == x86_64 ]] || { echo 'Expected x86_64. No changes made.' >&2; exit 1; }
source /etc/os-release
[[ "$ID" == ubuntu && "$VERSION_ID" == 20.04 ]] || { echo 'This release targets Ubuntu 20.04.' >&2; exit 1; }
kernel="$(uname -r | cut -d- -f1)"
libc="$(getconf GNU_LIBC_VERSION | awk '{print $2}')"
dpkg --compare-versions "$kernel" ge 4.18 || { echo 'Kernel >=4.18 required.' >&2; exit 1; }
dpkg --compare-versions "$libc" ge 2.28 || { echo 'glibc >=2.28 required.' >&2; exit 1; }
command -v node >/dev/null || { echo 'Install an official Node.js 24 LTS binary, then rerun.' >&2; exit 1; }
[[ "$(node -p 'process.versions.node.split(".")[0]')" == 24 ]] || { echo 'Node.js 24 required.' >&2; exit 1; }
for utility in npm nginx curl systemctl sha256sum; do command -v "$utility" >/dev/null || { echo "Missing: $utility" >&2; exit 1; }; done
echo "Preflight passed: $ID $VERSION_ID / $(uname -m) / Node $(node --version) / glibc $libc"
free -m
df -h /opt /var/lib
