#!/bin/sh
# Start Nnwom from the source folder on macOS or Linux:  sh start.sh
set -e
cd "$(dirname "$0")"
PY=.venv/bin/python
if ! "$PY" -c "import fastapi, uvicorn, websockets, rapidfuzz, segno" 2>/dev/null; then
  echo "First-time setup (needs the internet once)..."
  rm -rf .venv
  python3 -m venv .venv
  "$PY" -m pip install -r backend/requirements.txt
fi
PYTHONPATH=backend exec "$PY" -m app "$@"
