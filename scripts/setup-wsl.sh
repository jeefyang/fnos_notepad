#!/bin/bash
# 一次性安装 WSL 内置后端构建工具链（在 WSL 内以 root 执行）：
#   wsl -d Ubuntu -u root -- bash /mnt/d/my/fnos_notepad/scripts/setup-wsl.sh
set -euo pipefail
export DEBIAN_FRONTEND=noninteractive
apt-get update -y
apt-get install -y --no-install-recommends build-essential musl-tools pkg-config ca-certificates curl file
if [ ! -x /root/.cargo/bin/rustup ]; then
  curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs -o /root/rustup-init.sh
  sh /root/rustup-init.sh -y --profile minimal --default-toolchain stable --no-modify-path
fi
export PATH="/root/.cargo/bin:$PATH"
rustup target add x86_64-unknown-linux-musl
rustc --version
cargo --version
musl-gcc --version | head -1
rustup target list --installed
