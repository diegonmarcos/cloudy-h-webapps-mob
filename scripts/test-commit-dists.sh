#!/usr/bin/env bash
# test-commit-dists.sh (#2212) — runs commit-dists.sh against a local origin, from a depth-1 checkout like CI's.
# Holds: main unmoved or moved by a source commit (before the run's commit, or between its fetch and push) still publishes the dists and
# keeps the other commit; other dists on main, or a conflict, make the run stand aside; nothing is forced; test.yml calls the script.
# Mutant (must go red): the old "main moved, give up" rule.
set -euo pipefail
root=$(cd "$(dirname "$0")/.." && pwd)
T=$(mktemp -d)
trap 'rm -rf "$T"' EXIT
export GIT_AUTHOR_NAME=t GIT_AUTHOR_EMAIL=t@t GIT_COMMITTER_NAME=t GIT_COMMITTER_EMAIL=t@t GIT_CONFIG_GLOBAL=/dev/null RETRY_SLEEP=0
mkdir "$T/bin"
printf '#!/bin/sh\necho "$*" >> "%s/gh"\n' "$T" > "$T/bin/gh"
chmod +x "$T/bin/gh"
export PATH="$T/bin:$PATH"
fail() { echo "FAIL commit-dists: $1" >&2; exit 1; }

setup() { # a fresh origin, a second writer, and the run's checkout with rebuilt dists
  rm -rf "$T/origin" "$T/other" "$T/run" "$T/gh"
  : > "$T/gh"
  git init -q --bare -b main "$T/origin"
  git clone -q "$T/origin" "$T/other" 2>/dev/null
  ( cd "$T/other"
    mkdir -p WebApps-Static/cloudy-webapps/dist WebApps-Static/cloudy-c3/dist tests/visual/__screenshots__
    for f in WebApps-Static/cloudy-webapps/dist/a WebApps-Static/cloudy-c3/dist/a tests/visual/__screenshots__/a package-lock.json src; do echo 1 > "$f"; done
    git add . && git commit -qm base && git push -q origin main )
  git clone -q --depth 1 "file://$T/origin" "$T/run"
  built=$(git -C "$T/run" rev-parse HEAD)
  echo built > "$T/run/WebApps-Static/cloudy-c3/dist/a"
}
move() { ( cd "$T/other" && echo "$2" > "$1" && git add "$1" && git commit -qm "move $1" && git push -q origin main ); } # <file> <content>
run() { ( cd "$T/run" && GITHUB_SHA="$built" bash "${SCRIPT:-$root/scripts/commit-dists.sh}" ) > "$T/out" 2>&1; }
on_main() { git -C "$T/origin" show "main:$1"; }
published() { [ "$(on_main WebApps-Static/cloudy-c3/dist/a)" = built ] && grep -q 'workflow run bump-pages.yml' "$T/gh"; }

setup; run || fail "unmoved main: $(cat "$T/out")"
published || fail "unmoved main not published"

setup; move src 2; run || fail "moved main: $(cat "$T/out")"
published || fail "a source commit during the run stopped the publish"
[ "$(on_main src)" = 2 ] || fail "the other commit was lost"
git -C "$T/origin" log -1 --format=%s main | grep -q '^auto: rebuild dists .*\[skip ci\]$' || fail "the head of main is not the dist commit"

setup # main moves between this run's fetch and its push: the first push is refused
printf '#!/bin/sh\n[ -e "%s/raced" ] && exit 0\n: > "%s/raced"\nunset GIT_DIR GIT_QUARANTINE_PATH GIT_OBJECT_DIRECTORY GIT_ALTERNATE_OBJECT_DIRECTORIES\ncd "%s/other" && echo 3 > src && git commit -qam race && git push -q origin main\n' "$T" "$T" "$T" > "$T/run/.git/hooks/pre-push"
chmod +x "$T/run/.git/hooks/pre-push"
rm -f "$T/raced"; run || fail "raced push: $(cat "$T/out")"
grep -q 'push 1 refused' "$T/out" || fail "the race did not refuse the first push"
published || fail "a refused push was not retried"
[ "$(on_main src)" = 3 ] || fail "the racing commit was lost"

setup; move WebApps-Static/cloudy-c3/dist/a newer; run || fail "newer dists: $(cat "$T/out")"
[ "$(on_main WebApps-Static/cloudy-c3/dist/a)" = newer ] && [ ! -s "$T/gh" ] || fail "newer dists on main were overwritten"
[ "$(git -C "$T/run" rev-parse HEAD)" = "$built" ] || fail "standing aside left the dist commit on HEAD"

setup; echo mine > "$T/run/package-lock.json"; move package-lock.json theirs; run || fail "conflict: $(cat "$T/out")"
[ "$(on_main package-lock.json)" = theirs ] && [ ! -s "$T/gh" ] || fail "a conflicting main was not left alone"

# the mutant: give up whenever main moved
sed 's|^  git fetch -q origin main$|&\n  [ "$(git rev-parse FETCH_HEAD)" = "$sha" ] \|\| stand_aside moved|' "$root/scripts/commit-dists.sh" > "$T/mutant.sh"
setup; move src 2; SCRIPT="$T/mutant.sh" run || fail "mutant did not run: $(cat "$T/out")"
if published; then fail "the give-up-when-main-moved mutant stayed green"; fi

grep -qF 'run: bash scripts/commit-dists.sh' "$root/.github/workflows/test.yml" || fail "test.yml does not call commit-dists.sh"
echo "ok: dists are published however main moves (merge and retry, never forced; aside only for newer dists or a conflict; 1 mutant red)"
