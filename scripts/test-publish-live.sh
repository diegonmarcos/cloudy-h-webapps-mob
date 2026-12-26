#!/usr/bin/env bash
# test-publish-live.sh (#2441) — regenerate publishes before it checks staleness. Stubbed gh/git/check, no network; mutants must go red.
set -euo pipefail
cd "$(dirname "$0")/.."
root=$(mktemp -d); trap 'rm -rf "$root"' EXIT
mkdir -p "$root/bin" "$root/repo/scripts" "$root/repo/packages/cloudy-ui/nav"
echo ref > "$root/repo/packages/cloudy-ui/nav/android-ref.txt"
# state: data = WebApps-Wasm carries the latest published builds; pushed = it is on main; dist = built from it; live = mirrored
cat > "$root/bin/git" <<'STUB'
#!/bin/sh
case "$*" in
  'diff --cached --quiet') [ ! -f "$S/data" ] || [ -f "$S/committed" ] ;;
  commit*) touch "$S/committed" ;;
  push*) [ ! -f "$S/committed" ] || touch "$S/pushed" ;;
esac
STUB
printf '#!/bin/sh\ntouch "$S/data"\n' > "$root/bin/regen"
# gh: a test.yml run builds what main holds; the bump dispatch publishes the dists. MIDPUB: one more wasm is published during that deploy
cat > "$root/bin/gh" <<'STUB'
#!/bin/sh
case "$*" in
  *'workflow run test.yml'*) [ ! -f "$S/pushed" ] || touch "$S/dist" ;;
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
  run() { PATH="$root/bin:$PATH" S="$s" CHECK=check REGEN=regen POLL_SLEEP=0 GITHUB_REPOSITORY=o/r GH_TOKEN_REPO="$1" bash "$script" >/dev/null 2>&1; }
  # a stale live page and stale dists: a successful run leaves the live page fresh
  rm -rf "$s"; mkdir "$s"; run t || return 1; [ -f "$s/live" ] || return 1
  # a wasm published while the page deploys: the same run publishes it too
  rm -rf "$s"; mkdir "$s"; MIDPUB=1 run t || return 1; [ -f "$s/midpub" ] && [ -f "$s/live" ] || return 1
  # no GH_TOKEN_REPO: dists still rebuilt, the run is red
  rm -rf "$s"; mkdir "$s"; if run ''; then return 1; fi; [ -f "$s/dist" ] || return 1
  # the workflow publishes first and checks after, even when publishing failed
  awk '/bash scripts\/publish-live\.sh/{p=NR} /run: node scripts\/test-wasm-staleness\.mjs/{c=NR} END{exit !(p && c && p<c)}' "$2" || return 1
  grep -B4 'run: node scripts/test-wasm-staleness.mjs' "$2" | grep -q 'if: always()'
}
wf=.github/workflows/regenerate.yml
scenarios scripts/publish-live.sh "$wf" || { echo "FAIL publish-live contract"; exit 1; }
mutant() { if cmp -s "$2" scripts/publish-live.sh && cmp -s "$3" "$wf"; then echo "FAIL mutant $1 changed nothing"; exit 1; fi; if scenarios "$2" "$3"; then echo "FAIL mutant survived: $1"; exit 1; fi; }
sed 's/^  GH_TOKEN="\$GH_TOKEN_REPO" gh api .*/  exit 0/' scripts/publish-live.sh > "$root/m.sh"
mutant "stale live page left by a successful run" "$root/m.sh" "$wf"
sed 's/^  \$refresh_data || exit 1/  :/' scripts/publish-live.sh > "$root/m.sh"
mutant "rebuild without re-reading the published builds" "$root/m.sh" "$wf"
sed 's/^for round in 1 2 3; do/for round in 1; do/' scripts/publish-live.sh > "$root/m.sh"
mutant "one round: a publish during the deploy stays stale" "$root/m.sh" "$wf"
awk '/run: node scripts\/test-wasm-staleness\.mjs/{next} /- name: Publish a stale live page/{print "        run: node scripts/test-wasm-staleness.mjs"} {print}' "$wf" > "$root/m.yml"
mutant "check before publishing" scripts/publish-live.sh "$root/m.yml"
echo "ok: regenerate publishes before the staleness check (4 mutants red)"
