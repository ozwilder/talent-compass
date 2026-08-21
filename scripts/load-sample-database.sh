#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
SOURCE_DB="$ROOT_DIR/sample-data/talent-compass-sample.db"
DATA_DIR="$HOME/Library/Application Support/talentcompass"
TARGET_DB="$DATA_DIR/talent-compass.db"

if [ ! -f "$SOURCE_DB" ]; then
  echo "Sample database not found: $SOURCE_DB" >&2
  exit 1
fi

echo "Close Talent Compass before loading sample data."
read -r -p "Replace the local database with the synthetic sample database? [y/N] " CONFIRM
if [[ ! "$CONFIRM" =~ ^[Yy]$ ]]; then
  echo "Cancelled."
  exit 0
fi

mkdir -p "$DATA_DIR"
if [ -f "$TARGET_DB" ]; then
  BACKUP="$TARGET_DB.backup-$(date +%Y%m%d-%H%M%S)"
  cp "$TARGET_DB" "$BACKUP"
  echo "Existing database backed up to: $BACKUP"
fi

cp "$SOURCE_DB" "$TARGET_DB"
rm -f "$TARGET_DB-wal" "$TARGET_DB-shm"
echo "Synthetic sample data loaded."
