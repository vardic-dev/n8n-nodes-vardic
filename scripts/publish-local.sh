#!/bin/bash
# Local web-auth npm publish (the founder approves one npmjs.com link with Face ID).
# This makes n8n-nodes-vardic installable from the n8n Community nodes screen. It does NOT
# qualify for n8n verification: verified nodes must be published from GitHub Actions with provenance.
# Usage: scripts/publish-local.sh   (run from anywhere)
set -euo pipefail
cd "$(dirname "$0")/.."
RC="$(mktemp -t vardic-npmrc)"; trap 'rm -f "$RC"' EXIT
export NPM_CONFIG_USERCONFIG="$RC" BROWSER=true

echo "1/3 Lint, test, build"
~/.config/tyche/heavy node -- npm run lint
~/.config/tyche/heavy node -- npm test

echo "2/3 npm web login: approve the printed npmjs.com/auth/cli link on the phone (it expires in about a minute)"
( sleep 900 | script -q /dev/null npx -y npm@11.6.2 login --auth-type=web ) &
LOGIN=$!
for i in $(seq 1 150); do
  grep -q authToken "$RC" 2>/dev/null && break
  sleep 2
done
pkill -P $LOGIN sleep 2>/dev/null || true; kill $LOGIN 2>/dev/null || true

echo "3/3 Publish (approve the second link if npm prints one)"
script -q /dev/null npx -y npm@11.6.2 publish --access public --provenance=false --auth-type=web
echo "Done. A 0.0.0-stage placeholder can show for a few minutes."
