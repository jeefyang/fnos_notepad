#!/bin/bash
# 在 WSL 内以 TCP 开发模式启动后端（127.0.0.1:7311，供 Windows 上的 Vite dev server 代理 /api）。
# 用法：wsl -d Ubuntu -u root -- bash /mnt/d/my/fnos_notepad/scripts/dev-backend.sh
set -euo pipefail
export PATH="/root/.cargo/bin:/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin"
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
BIN="${CARGO_TARGET_DIR:-/root/fnpad-target}/x86_64-unknown-linux-musl/release/fnpad-backend"
if [ ! -x "$BIN" ] || [ "${FNPAD_REBUILD:-0}" = "1" ]; then
  bash "$ROOT/scripts/wsl-build.sh"
fi
mkdir -p /tmp/fnpad-dev
export TRIM_APPDEST=/tmp/fnpad-dev
export TRIM_PKGVAR=/tmp/fnpad-dev
export FNPAD_LOG_FILE=/tmp/fnpad-dev/app.log
export FNPAD_ADDR="${FNPAD_ADDR:-127.0.0.1:7311}"
export GATEWAY_PREFIX="${GATEWAY_PREFIX:-}"
echo "[dev-backend] listening on tcp://$FNPAD_ADDR (log: $FNPAD_LOG_FILE)"
exec "$BIN"
