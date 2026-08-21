#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

if [ ! -x "node_modules/.bin/electron" ]; then
  "$ROOT_DIR/scripts/install.sh"
fi

exec npm run desktop
