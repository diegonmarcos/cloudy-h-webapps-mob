#!/usr/bin/env node
// test-android-ref-pin.mjs (#2212) — regenerate and test.yml read ONE cloudy-u-android snapshot.
// regenerate resolves main's sha once, renders from it (CLOUD_U_ANDROID_REF) and passes it to test.yml (-f android_ref), whose drift
// check reads the same sha. Checked against moving main, every Android push in between turned test.yml red, so the dists and the live
// WebApps tiles stayed unpublished (12-22 17:40 to 12-23: the staleness job saw 12 h). Holds:
//   1. scripts/lib/android-src.mjs reads the pinned ref in both gh calls (file read and dir listing), main when unset (stub python3, i.e. cloud_ci_fetch, on PATH);
//   2. regenerate.yml exports the resolved sha before Regenerate and passes it to test.yml;
//   3. regenerate records the sha beside the data (packages/cloudy-ui/nav/android-ref.txt) only with a data change;
//   4. test.yml's drift step reads the input, else the recorded sha, else main (a push run checks the same snapshot too).
// Mutants (each must go red): android-src with the ref hard-coded to main; a drift step that ignores the recorded sha; a regenerate that records none.
import { mkdtempSync, writeFileSync, readFileSync, chmodSync, cpSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const bad = [];
const T = mkdtempSync(join(tmpdir(), 'refpin-'));
mkdirSync(join(T, 'bin'));
// the stub stands for cloud_ci_fetch: it records every argument list and answers a file read with text, a listing with the contents API's JSON
writeFileSync(join(T, 'bin', 'python3'), `#!/bin/sh\necho "$*" >> "${T}/calls"\ncase "$*" in *vnd.github.raw*) echo x;; *) echo '[{"name":"a"}]';; esac\n`);
chmodSync(join(T, 'bin', 'python3'), 0o755);

function refsSeen(lib, ref) {
  writeFileSync(join(T, 'calls'), '');
  const env = { ...process.env, PATH: `${join(T, 'bin')}:${process.env.PATH}`, CLOUD_U_ANDROID: '' };
  if (ref == null) delete env.CLOUD_U_ANDROID_REF; else env.CLOUD_U_ANDROID_REF = ref;
  execFileSync(process.execPath, ['--input-type=module', '-e',
    `const m = await import(${JSON.stringify('file://' + lib)}); m.readRaw('aa_cloud-superapp/build.json'); m.listDir('aa_cloud-superapp');`], { env, stdio: ['ignore', 'pipe', 'pipe'] });
  return readFileSync(join(T, 'calls'), 'utf8').split('\n').filter(Boolean).map((l) => /\?ref=(\S+)/.exec(l)?.[1] ?? 'none');
}
const lib = join(root, 'scripts/lib/android-src.mjs');
const sha = '0123456789abcdef0123456789abcdef01234567';
const pinned = refsSeen(lib, sha);
if (pinned.length !== 2 || pinned.some((r) => r !== sha)) bad.push(`android-src with CLOUD_U_ANDROID_REF=${sha.slice(0, 7)} read refs ${pinned.join(',')}`);
const dflt = refsSeen(lib, null);
if (dflt.length !== 2 || dflt.some((r) => r !== 'main')) bad.push(`android-src with no ref read ${dflt.join(',')}, want main`);
// M1: the ref hard-coded back to main
const m1 = join(T, 'm1', 'scripts/lib');
mkdirSync(m1, { recursive: true });
cpSync(lib, join(m1, 'android-src.mjs'));
writeFileSync(join(m1, 'android-src.mjs'), readFileSync(lib, 'utf8').replaceAll('?ref=${REF}', '?ref=main'));
if (refsSeen(join(m1, 'android-src.mjs'), sha).every((r) => r === sha)) bad.push('M1 android-src reading main despite the pin stayed green');

const wf = (n) => readFileSync(join(root, '.github/workflows', n), 'utf8');
function checkWorkflows(regen, test) {
  const out = [];
  const pin = regen.indexOf('echo "CLOUD_U_ANDROID_REF=$sha" >> "$GITHUB_ENV"');
  if (pin < 0 || pin > regen.indexOf('- name: Regenerate')) out.push('regenerate.yml does not pin CLOUD_U_ANDROID_REF before Regenerate');
  if (!regen.includes('gh workflow run test.yml -f android_ref="$CLOUD_U_ANDROID_REF"')) out.push('regenerate.yml does not pass the pinned sha to test.yml');
  const commit = regen.slice(regen.indexOf('- name: Commit'));
  const quiet = commit.indexOf('echo "generated data current"; exit 0'), rec = commit.indexOf('"$CLOUD_U_ANDROID_REF" > packages/cloudy-ui/nav/android-ref.txt');
  if (rec < 0 || quiet < 0 || rec < quiet) out.push('regenerate.yml does not record the rendered sha beside the data (only with a data change)');
  if (!/workflow_dispatch:\n\s+inputs:\n\s+android_ref:/.test(test)) out.push('test.yml declares no android_ref input');
  const drift = test.slice(test.indexOf('- name: Drift'), test.indexOf('- name: Portal probe'));
  if (!drift.includes('ANDROID_REF_INPUT: ${{ inputs.android_ref }}') || !drift.includes('ref="$ANDROID_REF_INPUT"')) out.push("test.yml's drift step does not read the android_ref input");
  if (!drift.includes('cat packages/cloudy-ui/nav/android-ref.txt') || !drift.includes('export CLOUD_U_ANDROID_REF="$ref"')) out.push("test.yml's drift step does not fall back to the recorded sha");
  return out;
}
// regenerate's commit step lives in scripts/commit-regen.sh
const regenSrc = wf('regenerate.yml') + readFileSync(join(root, 'scripts/commit-regen.sh'), 'utf8');
bad.push(...checkWorkflows(regenSrc, wf('test.yml')));
// M2: the drift step without the input
if (!checkWorkflows(regenSrc, wf('test.yml').replace('cat packages/cloudy-ui/nav/android-ref.txt', 'echo main')).length)
  bad.push('M2 a drift step that ignores the recorded sha stayed green');
// M3: regenerate that stops recording the sha
if (!checkWorkflows(regenSrc.replace(' > packages/cloudy-ui/nav/android-ref.txt', ' > /dev/null'), wf('test.yml')).length)
  bad.push('M3 a regenerate that records no sha stayed green');

if (bad.length) { console.error('FAIL android ref pin:\n  ' + bad.join('\n  ')); process.exit(1); }
console.log('ok: regenerate and test.yml read one cloudy-u-android snapshot (pinned sha in both gh calls, main when unset, the sha recorded beside the data; 3 mutants red)');
