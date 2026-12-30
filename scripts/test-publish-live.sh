#!/usr/bin/env bash
# test-publish-live.sh (#2441) — regenerate publishes before it checks staleness. Stubbed gh/git/check, no network; mutants must go red.
set -euo pipefail
cd "$(dirname "$0")/.."
root=$(mktemp -d); trap 'rm -rf "$root"' EXIT
mkdir -p "$root/bin" "$root/repo/scripts" "$root/repo/packages/cloudy-ui/nav"
echo ref > "$root/repo/packages/cloudy-ui/nav/android-ref.txt"
# A refused push (the last three scenarios) re-reads the release on the fresh main and commits again, at most 5 times.
# state: data = WebApps-Wasm carries the latest published builds; pushed = it is on main; dist = built from it; live = mirrored
# refuse = pushes still to be refused; CURRENT = the other publisher already pushed these builds
cat > "$root/bin/git" <<'STUB'
#!/bin/sh
echo "git $*" | head -1 >> "$S/log"
case "$*" in
  'diff --cached --quiet') [ ! -f "$S/data" ] || [ -f "$S/committed" ] ;;
  commit*) touch "$S/committed" ;;
  push*) n=$(cat "$S/refuse"); [ "$n" = 0 ] || { echo $((n - 1)) > "$S/refuse"; exit 1; }
    [ ! -f "$S/committed" ] || touch "$S/pushed" ;;
  'reset -q --hard FETCH_HEAD') if [ -n "${CURRENT:-}" ]; then touch "$S/pushed"; else rm -f "$S/data" "$S/committed"; fi ;;
esac
STUB
printf '#!/bin/sh\necho regen >> "$S/log"\ntouch "$S/data"\n' > "$root/bin/regen"
# gh: a test.yml run builds what main holds; the bump dispatch publishes the dists. MIDPUB: one more wasm is published during that deploy
cat > "$root/bin/gh" <<'STUB'
#!/bin/sh
case "$*" in
  *'workflow run test.yml'*) echo dispatch >> "$S/log"; [ ! -f "$S/pushed" ] || touch "$S/dist" ;;
  *dispatches*)
    if [ -n "${MIDPUB:-}" ] && [ ! -f "$S/midpub" ]; then rm -f "$S/data" "$S/committed" "$S/pushed" "$S/dist"; touch "$S/midpub"
    elif [ -f "$S/dist" ]; then touch "$S/live"; fi ;;
  *) echo 0 ;;
esac
STUB
cat > "$root/bin/check" <<'STUB'
#!/bin/sh
if [ -n "${LIVE_URL:-}" ]; then [ -f "$S/dist" ]; else [ -f "$S/live" ]; fi
STUB
chmod +x "$root/bin/"*

# scenarios <publish-live.sh> <regenerate.yml>: 0 when the contract holds
scenarios() {
  local s="$root/state" script="$root/repo/scripts/publish-live.sh"
  cp "$1" "$script"
  fresh() { rm -rf "$s"; mkdir "$s"; : > "$s/log"; echo "${1:-0}" > "$s/refuse"; } # <refused pushes>
  # the calls of the retry, in order
  steps() { sed -nE 's/^git (commit|push|fetch|reset).*/\1/p; /^(regen|dispatch)$/p' "$s/log" | tr '\n' ' '; }
  run() { PATH="$root/bin:$PATH" S="$s" CHECK=check REGEN=regen POLL_SLEEP=0 RETRY_SLEEP=0 GITHUB_REPOSITORY=o/r GH_TOKEN_REPO="$1" bash "$script" >/dev/null 2>&1; }
  # a stale live page and stale dists: a successful run leaves the live page fresh
  fresh; run t || return 1; [ -f "$s/live" ] || return 1
  # a wasm published while the page deploys: the same run publishes it too
  fresh; MIDPUB=1 run t || return 1; [ -f "$s/midpub" ] && [ -f "$s/live" ] || return 1
  # no GH_TOKEN_REPO: dists still rebuilt, the run is red
  fresh; if run ''; then return 1; fi; [ -f "$s/dist" ] || return 1
  # a refused push: fresh main, release re-read, committed again
  fresh 1; run t || return 1; [ -f "$s/live" ] || return 1
  case "$(steps)" in 'regen commit push fetch reset regen commit push dispatch '*) ;; *) return 1 ;; esac
  # bounded: always refused is red, nothing dispatched
  fresh 99; if run t; then return 1; fi; [ "$(grep -c '^git push' "$s/log")" = 5 ] && ! grep -q '^dispatch' "$s/log" || return 1
  # the fresh main already carries these builds: no second (empty) commit
  fresh 1; CURRENT=1 run t || return 1
  case "$(steps)" in 'regen commit push fetch reset regen dispatch '*) ;; *) return 1 ;; esac
  ! grep -qE '^git (rebase|merge)|--rebase|--no-rebase|--force| -f | \+' <(grep '^git' "$s/log") || return 1
  # the workflow publishes first and checks after, even when publishing failed
  awk '/bash scripts\/publish-live\.sh/{p=NR} /run: node scripts\/test-wasm-staleness\.mjs/{c=NR} END{exit !(p && c && p<c)}' "$2" || return 1
  grep -B4 'run: node scripts/test-wasm-staleness.mjs' "$2" | grep -q 'if: always()'
}
wf=.github/workflows/regenerate.yml
scenarios scripts/publish-live.sh "$wf" || { echo "FAIL publish-live contract"; exit 1; }
mutant() { if cmp -s "$2" scripts/publish-live.sh && cmp -s "$3" "$wf"; then echo "FAIL mutant $1 changed nothing"; exit 1; fi; if scenarios "$2" "$3"; then echo "FAIL mutant survived: $1"; exit 1; fi; }
sed 's/^  GH_TOKEN="\$GH_TOKEN_REPO" gh api .*/  exit 0/' scripts/publish-live.sh > "$root/m.sh"
mutant "stale live page left by a successful run" "$root/m.sh" "$wf"
sed 's/^    \$refresh_data || exit 1/    :/' scripts/publish-live.sh > "$root/m.sh"
mutant "rebuild without re-reading the published builds" "$root/m.sh" "$wf"
sed 's/^for round in 1 2 3; do/for round in 1; do/' scripts/publish-live.sh > "$root/m.sh"
mutant "one round: a publish during the deploy stays stale" "$root/m.sh" "$wf"
sed 's/^  for try in 1 2 3 4 5; do/  for try in 1; do/' scripts/publish-live.sh > "$root/m.sh"
mutant "no retry" "$root/m.sh" "$wf"
sed 's/^    git reset -q --hard FETCH_HEAD || exit 1/    :/' scripts/publish-live.sh > "$root/m.sh"
mutant "retry without the fresh main" "$root/m.sh" "$wf"
sed 's/^    git reset -q --hard FETCH_HEAD || exit 1/    git pull -q --rebase origin main/' scripts/publish-live.sh > "$root/m.sh"
mutant "rebase instead of regenerating" "$root/m.sh" "$wf"
awk '/run: node scripts\/test-wasm-staleness\.mjs/{next} /- name: Publish a stale live page/{print "        run: node scripts/test-wasm-staleness.mjs"} {print}' "$wf" > "$root/m.yml"
mutant "check before publishing" scripts/publish-live.sh "$root/m.yml"
echo "ok: regenerate publishes before the staleness check; a refused push regenerates on the fresh main (7 mutants red)"
