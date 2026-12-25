#!/usr/bin/env bash
# commit-dists.sh (#2212) — test.yml commits the freshly built dists back to main, however far main moved during the ~20-min run.
# Main is merged and the push retried, never forced. The run stands aside only when main already carries other dists, or the merge
# conflicts: then the newer run publishes.
set -euo pipefail
sha="${GITHUB_SHA:?}"
dists=(WebApps-Static/cloudy-webapps/dist WebApps-Static/cloudy-c3/dist)
msg="auto: rebuild dists from ${sha::9} [skip ci]"
git add "${dists[@]}" package-lock.json tests/visual/__screenshots__
if git diff --cached --quiet; then echo "dists current"; exit 0; fi
git diff --cached --stat | tail -3
git config user.name "github-actions[bot]"
git config user.email "41898282+github-actions[bot]@users.noreply.github.com"
git commit -q -m "$msg"
# --keep puts HEAD back on the built commit, so the step after this one can still fast-forward
stand_aside() { echo "$1: the newer run commits the dists"; git reset -q --keep "$sha"; exit 0; }
for try in 1 2 3 4 5; do
  git fetch -q origin main
  git diff --quiet "$sha" FETCH_HEAD -- "${dists[@]}" || stand_aside "main already carries other dists than ${sha::9}"
  if ! git merge -q --no-edit -m "$msg" FETCH_HEAD; then
    git merge --abort
    stand_aside "main does not merge with these dists"
  fi
  if git push -q origin HEAD:main; then gh workflow run bump-pages.yml; exit 0; fi
  echo "push $try refused, merging main again"
  sleep "${RETRY_SLEEP:-10}"
done
echo "::error::the dists were not pushed after 5 tries"
exit 1
