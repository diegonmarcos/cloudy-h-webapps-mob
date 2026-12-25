#!/usr/bin/env bash
# publish-live.sh (#2441) — regenerate.yml runs this BEFORE the staleness check, so the run that finds the live tiles stale publishes them.
#  1. the committed dists lag the published wasm: rebuild them (test.yml commits them; the workflow's GITHUB_TOKEN is enough)
#  2. the Pages mirror lives in diegonmarcos.github.io: only GH_TOKEN_REPO may dispatch it (#2385)
#  3. wait for the live page
set -euo pipefail
cd "$(dirname "$0")/.."
check="${CHECK:-node scripts/test-wasm-staleness.mjs}"
page=WebApps-Static/cloudy-webapps/dist/cloud/webapps/index.html
pause="${POLL_SLEEP:-60}"
$check && exit 0
running() { gh api "repos/$GITHUB_REPOSITORY/actions/workflows/test.yml/runs?branch=main&per_page=10" --jq '[.workflow_runs[]|select(.status!="completed")]|length'; }
git pull -q --ff-only origin main
# twice: a run already under way may have started before the newest data was committed
for try in 1 2; do
  LIVE_URL="$page" $check && break
  [ "$(running)" != 0 ] || { gh workflow run test.yml -f android_ref="$(cat packages/cloudy-ui/nav/android-ref.txt)"; sleep "$pause"; }
  for _ in $(seq 40); do [ "$(running)" = 0 ] && break; sleep "$pause"; done
  git pull -q --ff-only origin main
done
LIVE_URL="$page" $check || { echo "::error::test.yml did not commit fresh dists: see its latest run on main"; exit 1; }
if [ -z "${GH_TOKEN_REPO:-}" ]; then
  echo "::error::dists are fresh but the Pages mirror cannot be dispatched: GH_TOKEN_REPO is not set here (#2385). Owner step: set the GH_TOKEN_REPO secret in _git-repos-master and run its propagate-gh-token-repo workflow once."
  exit 1
fi
GH_TOKEN="$GH_TOKEN_REPO" gh api -X POST repos/diegonmarcos/diegonmarcos.github.io/dispatches -f event_type=cloud-webapps-bump
for _ in $(seq 15); do sleep "$pause"; $check && exit 0; done
echo "::error::the Pages mirror was dispatched but the live page is still stale"
exit 1
