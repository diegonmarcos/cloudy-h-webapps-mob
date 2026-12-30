#!/usr/bin/env bash
# test-commit-regen.sh — the push-race retry of commit-regen.sh. Stubbed git/gh/generators, no network; mutants must go red.
set -euo pipefail
cd "$(dirname "$0")/.."
root=$(mktemp -d); trap 'rm -rf "$root"' EXIT
mkdir -p "$root/bin" "$root/repo/scripts" "$root/repo/packages/cloudy-ui/nav"
# state: dirty = the tree differs from HEAD; refuse = pushes still to be refused; CURRENT = the other publisher already pushed this data
cat > "$root/bin/git" <<'STUB'
#!/bin/sh
echo "git $*" | head -1 >> "$S/log"
case "$*" in
  'diff --cached --quiet') [ ! -f "$S/dirty" ] ;;
  commit*) rm "$S/dirty" ;;
  push*) n=$(cat "$S/refuse"); [ "$n" = 0 ] || { echo $((n - 1)) > "$S/refuse"; exit 1; } ;;
  'reset -q --hard FETCH_HEAD') rm -f "$S/dirty" ;;
esac
STUB
printf '#!/bin/sh\necho regen >> "$S/log"\n[ -n "${CURRENT:-}" ] || touch "$S/dirty"\n' > "$root/bin/regen"
printf '#!/bin/sh\necho "gh $*" >> "$S/log"\n' > "$root/bin/gh"
chmod +x "$root/bin/"*

s="$root/state"
run() { # <script> <refused pushes>
  rm -rf "$s"; mkdir "$s"; : > "$s/log"; touch "$s/dirty"; echo "$2" > "$s/refuse"
  cp "$1" "$root/repo/scripts/commit-regen.sh"
  PATH="$root/bin:$PATH" S="$s" REGEN=regen RETRY_SLEEP=0 CLOUD_U_ANDROID_REF=abc bash "$root/repo/scripts/commit-regen.sh" >/dev/null 2>&1
}
count() { grep -c "^$1" "$s/log" || true; }
dispatched() { grep -qxF 'gh workflow run test.yml -f android_ref=abc' "$s/log"; }
# the calls that matter, in order
steps() { sed -nE 's/^git (commit|push|fetch|reset).*/\1/p; s/^regen$/regen/p; s/^gh .*/dispatch/p' "$s/log" | tr '\n' ' '; }
scenarios() {
  run "$1" 0 || return 1; [ "$(steps)" = 'commit push dispatch ' ] && dispatched || return 1
  run "$1" 1 || return 1; [ "$(steps)" = 'commit push fetch reset regen commit push dispatch ' ] && dispatched || return 1
  # bounded: always refused is red, with no dispatch
  if run "$1" 99; then return 1; fi; [ "$(count 'git push')" = 5 ] && [ "$(count gh)" = 0 ] || return 1
  # the fresh main already carries this data: no second (empty) commit
  CURRENT=1 run "$1" 1 || return 1; [ "$(steps)" = 'commit push fetch reset regen ' ] || return 1
  ! grep -qE '^git (rebase|pull|merge)|--force| -f | \+' <(grep '^git' "$s/log")
}
scenarios scripts/commit-regen.sh || { echo "FAIL commit-regen retry contract"; exit 1; }
mutant() { sed "$2" scripts/commit-regen.sh > "$root/m.sh"; if cmp -s "$root/m.sh" scripts/commit-regen.sh; then echo "FAIL mutant $1 changed nothing"; exit 1; fi; if scenarios "$root/m.sh"; then echo "FAIL mutant survived: $1"; exit 1; fi; }
mutant "no retry" 's/^for try in 1 2 3 4 5; do/for try in 1; do/'
mutant "retry without the fresh main" 's/^  git reset -q --hard FETCH_HEAD/  :/'
mutant "retry without regenerating" 's/^  \$regen$/  :/'
mutant "rebase instead of regenerating" 's/^  git reset -q --hard FETCH_HEAD/  git pull -q --rebase origin main/'
grep -qF 'run: bash scripts/commit-regen.sh' .github/workflows/regenerate.yml || { echo "FAIL regenerate.yml does not call commit-regen.sh"; exit 1; }
echo "ok: a refused push regenerates on the fresh main and commits again (bounded, no rebase or force; 4 mutants red)"
