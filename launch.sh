#!/usr/bin/env bash
# One-step NodePad launch (macOS / Linux).
# Prefers Node, then Python 3. Opens the default browser.
set -euo pipefail
cd "$(dirname "$0")"

if command -v node >/dev/null 2>&1; then
  exec node ./scripts/launch.mjs "$@"
fi

if command -v python3 >/dev/null 2>&1; then
  exec python3 ./scripts/launch.py "$@"
fi

if command -v python >/dev/null 2>&1; then
  exec python ./scripts/launch.py "$@"
fi

echo ""
echo "NodePad launch failed: no suitable runtime found."
echo ""
echo "Install one of:"
echo "  - Node.js  (https://nodejs.org)  then re-run ./launch.sh"
echo "  - Python 3 (https://www.python.org) then re-run ./launch.sh"
echo ""
echo "Or serve manually from the repo root:"
echo "  python3 -m http.server 8080"
echo "  then open http://localhost:8080 in your browser"
echo ""
exit 1
