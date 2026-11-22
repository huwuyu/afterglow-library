#!/usr/bin/env bash
# Drop the local database so the next API start recreates the demo library.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
DB="$ROOT/data/afterglow.db"
for f in "$DB" "$DB-wal" "$DB-shm"; do
  [ -e "$f" ] && rm -f "$f"
done
echo "Removed the local database. Restart the API to reseed the demo."
