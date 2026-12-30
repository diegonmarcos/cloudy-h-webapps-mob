#!/usr/bin/env bash
# commit-regen.sh — regenerate.yml commits the generated data, whoever else pushes to main meanwhile.
# A refused push drops the commit, resets to the fresh origin/main and runs the generators again (5 tries). Generated files are never
# merged or resolved by hand; nothing is rebased or forced.
# The braces make bash read the whole script before the reset can rewrite it.
{
set -euo pipefail
cd "$(dirname "$0")/.."
regen="${REGEN:-bash scripts/regen.sh}"
for try in 1 2 3 4 5; do
  git add -A
  if git diff --cached --quiet; then echo "generated data current"; exit 0; fi
  # #2212 the data changed: record the cloudy-u-android commit it was rendered from, beside it, so every test.yml run (push included)
  # checks the committed data against that same snapshot (written only with a data change: a quiet cycle commits nothing)
  printf '%s\n' "$CLOUD_U_ANDROID_REF" > packages/cloudy-ui/nav/android-ref.txt
  git add packages/cloudy-ui/nav/android-ref.txt
  git diff --cached --stat | tail -8
  git config user.name "github-actions[bot]"
  git config user.email "41898282+github-actions[bot]@users.noreply.github.com"
  git commit -q -m "auto: resync generated data with cloudy-u-android main (SuperApp declarations, phone-apps service URLs, published wasm builds) #2176 #2212" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_0172rQF2sCRHaeMtr1E7pzQ8"
  if git push -q origin HEAD:main; then gh workflow run test.yml -f android_ref="$CLOUD_U_ANDROID_REF"; exit 0; fi
  [ "$try" = 5 ] && break
  echo "push $try refused, regenerating on the fresh main"
  sleep "${RETRY_SLEEP:-10}"
  git fetch -q origin main
  git reset -q --hard FETCH_HEAD
  $regen
done
echo "::error::the generated data was not pushed after 5 tries"
exit 1
}
