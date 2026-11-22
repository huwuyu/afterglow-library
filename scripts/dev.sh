#!/usr/bin/env bash
# Start the FastAPI API and the nsh web dev server.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"
PORT="${PORT:-8790}"
API_PORT="${API_PORT:-8001}"

if [ ! -x .venv/bin/uvicorn ]; then
  echo "Creating .venv and installing server requirements…"
  python3 -m venv .venv
  .venv/bin/pip install -r server/requirements.txt
fi

if ! curl -fsS "http://127.0.0.1:${API_PORT}/api/health" >/dev/null 2>&1; then
  echo "Starting API on http://127.0.0.1:${API_PORT} …"
  .venv/bin/uvicorn server.app:app --host 127.0.0.1 --port "$API_PORT" \
    > /tmp/afterglow-api.log 2>&1 &
  API_PID=$!
  trap 'kill "$API_PID" 2>/dev/null || true' EXIT
  for _ in $(seq 1 30); do
    if curl -fsS "http://127.0.0.1:${API_PORT}/api/health" >/dev/null 2>&1; then break; fi
    sleep 0.3
  done
else
  echo "API already running on ${API_PORT}."
fi

if [ -x "$ROOT/../.tools/nsh/bin/nsh" ]; then
  NSH="$ROOT/../.tools/nsh/bin/nsh"
elif command -v nsh >/dev/null 2>&1; then
  NSH="$(command -v nsh)"
else
  echo "nsh CLI not found. Install it: curl -fsSL https://nsh.dev/install.sh | sh" >&2
  exit 1
fi

echo "Starting nsh web on http://127.0.0.1:${PORT} …"
NSH_CACHE="${NSH_CACHE:-$ROOT/../.tools/cache}" "$NSH" run . --target web --port "$PORT"
