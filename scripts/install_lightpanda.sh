#!/usr/bin/env bash
# Install Lightpanda (non-Chromium headless browser) into <repo>/.tools.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
VERSION="${LIGHTPANDA_VERSION:-1.0.5}"
OS="$(uname -s)"
ARCH="$(uname -m)"
case "$OS/$ARCH" in
  Darwin/arm64) ASSET="lightpanda-aarch64-macos" ;;
  Darwin/x86_64) ASSET="lightpanda-x86_64-macos" ;;
  Linux/aarch64 | Linux/arm64) ASSET="lightpanda-aarch64-linux" ;;
  Linux/x86_64 | Linux/amd64) ASSET="lightpanda-x86_64-linux" ;;
  *) echo "unsupported platform: $OS/$ARCH" >&2; exit 1 ;;
esac

mkdir -p "$ROOT/.tools"
URL="https://github.com/lightpanda-io/browser/releases/download/${VERSION}/${ASSET}"
echo "Downloading $URL"
curl -fL --retry 3 --connect-timeout 20 -o "$ROOT/.tools/lightpanda" "$URL"
chmod +x "$ROOT/.tools/lightpanda"
"$ROOT/.tools/lightpanda" version
echo "Installed $ROOT/.tools/lightpanda"
