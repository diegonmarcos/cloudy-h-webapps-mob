#!/usr/bin/env bash
# regen.sh — every generator regenerate.yml commits; commit-regen.sh runs it again after a push race.
# The generators read the public SuperApp repo through the GitHub API; a transient 5xx must not fail the 30-minute cycle: up to 3 tries.
set -uo pipefail
cd "$(dirname "$0")/.."
gen() {
  node scripts/gen-tokens.mjs && node scripts/gen-navdata.mjs && node scripts/gen-icons.mjs && node scripts/gen-app-links.mjs \
    && node scripts/gen-cloud-apps.mjs && node scripts/gen-phone-apps.mjs && node scripts/gen-finterm.mjs && node scripts/gen-nav.mjs \
    && node scripts/gen-fallback.mjs && node scripts/gen-wasm-builds.mjs
}
for try in 1 2 3; do gen && break || { [ "$try" = 3 ] && exit 1; echo "::warning::generator failed (try $try of 3), retrying"; sleep 20; }; done
