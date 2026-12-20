#!/bin/bash
# 在 WSL 内构建 musl 静态后端并拷贝到打包目录。
# 由 scripts/build.mjs 通过 wsl.exe 调用，也可在 WSL 里手动执行。
set -euo pipefail
export PATH="/root/.cargo/bin:/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin"

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
export CARGO_TARGET_DIR="${CARGO_TARGET_DIR:-/root/fnpad-target}"

cd "$ROOT/backend"
cargo build --release "$@"

OUT="$CARGO_TARGET_DIR/x86_64-unknown-linux-musl/release/fnpad-backend"
DEST="$ROOT/packaging/fnpad/app/server/fnpad-backend"
mkdir -p "$(dirname "$DEST")"
cp -f "$OUT" "$DEST"
chmod 755 "$DEST"
echo "[wsl-build] binary: $DEST"
ls -la "$DEST"
file "$DEST"
