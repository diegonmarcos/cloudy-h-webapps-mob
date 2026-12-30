#!/usr/bin/env bash
# publish-live.sh (#2441) — regenerate.yml runs this BEFORE the staleness check, so the run that finds the live tiles stale publishes them.
#  1. the dists lag the published wasm: re-read the release into WebApps-Wasm/ (a rebuild alone changes nothing), commit it, and have
#     test.yml rebuild and commit the dists (same repo: the workflow's GITHUB_TOKEN is enough)
#  2. the Pages mirror lives in diegonmarcos.github.io: only GH_TOKEN_REPO may dispatch it (#2385)
#  3. wait for the live page; a wasm published meanwhile starts the next round
# A refused push drops the commit, resets to the fresh origin/main and re-reads the release (5 tries), as commit-regen.sh does.
# The braces make bash read the whole script before a reset or pull can rewrite it.
{
set -euo pipefail
cd "$(dirname "$0")/.."
check="${CHECK:-node scripts/test-wasm-staleness.mjs}"
refresh_data="${REGEN:-node scripts/gen-wasm-builds.mjs}"
page=WebApps-Static/cloudy-webapps/dist/cloud/webapps/index.html
pause="${POLL_SLEEP:-60}"
$check && exit 0
running() { gh api "repos/$GITHUB_REPOSITORY/actions/workflows/test.yml/runs?branch=main&per_page=10" --jq '[.workflow_runs[]|select(.status!="completed")]|length'; }
# 0 when newer published builds were committed and pushed (called in a condition, so every failure exits by hand)
refresh() {
  for try in 1 2 3 4 5; do
    $refresh_data || exit 1
    git add WebApps-Wasm || exit 1
    if git diff --cached --quiet; then return 1; fi
    git config user.name "github-actions[bot]"
    git config user.email "41898282+github-actions[bot]@users.noreply.github.com"
    git commit -q -m "auto: resync published wasm builds #2441" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_0172rQF2sCRHaeMtr1E7pzQ8" || exit 1
    git push -q origin HEAD:main && return 0
    [ "$try" = 5 ] && break
    echo "push $try refused, re-reading the published builds on the fresh main"
    sleep "${RETRY_SLEEP:-10}"
    git fetch -q origin main || exit 1
    git reset -q --hard FETCH_HEAD || exit 1
  done
  echo "::error::the published wasm builds were not pushed after 5 tries"; exit 1
}
for round in 1 2 3; do
  git pull -q --ff-only origin main
  if ! LIVE_URL="$page" $check; then
    # new data always needs its own run; without it a run already under way is enough
    if refresh || [ "$(running)" = 0 ]; then gh workflow run test.yml -f android_ref="$(cat packages/cloudy-ui/nav/android-ref.txt)"; sleep "$pause"; fi
    for _ in $(seq 40); do [ "$(running)" = 0 ] && break; sleep "$pause"; done
    git pull -q --ff-only origin main
    LIVE_URL="$page" $check || continue
  fi
  if [ -z "${GH_TOKEN_REPO:-}" ]; then
    echo "::error::dists are fresh but the Pages mirror cannot be dispatched: GH_TOKEN_REPO is not set here (#2385). Owner step: set the GH_TOKEN_REPO secret in _git-repos-master and run its propagate-gh-token-repo workflow once."
    exit 1
  fi
  GH_TOKEN="$GH_TOKEN_REPO" gh api -X POST repos/diegonmarcos/diegonmarcos.github.io/dispatches -f event_type=cloud-webapps-bump
  for _ in $(seq 15); do
    sleep "$pause"; $check && exit 0
    LIVE_URL="$page" $check || break   # newer wasm than the dists: waiting longer cannot help
  done
  echo "::warning::round $round: the live page is still stale"
done
echo "::error::the live page is still stale after 3 rounds: see the latest test.yml run on main and the Pages mirror"
exit 1
}
