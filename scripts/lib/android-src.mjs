// Read-only access to the Android sources the web generators derive from (#1320 C.1).
//   default            : diegonmarcos/cloudy-u-android main through `gh api` (CI: GH_TOKEN = github.token)
//   --android <dir>    : a local cloudy-u-android checkout (also env CLOUD_U_ANDROID)
//   CLOUD_U_ANDROID_REF: the commit read through `gh api` (default main). #2212 regenerate pins the sha it renders from and hands it to
//                        test.yml, so the drift check compares against that same snapshot: an Android push in between is the next
//                        cycle's change, not a red test that leaves the dists and the live tiles unpublished.
// Every generator writes a GENERATED header and supports --check (exit 1 when the committed output
// differs from a fresh render), so an Android-side change fails CI instead of drifting silently.
import { existsSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

export const REPO = 'diegonmarcos/cloudy-u-android';
const FETCH = fileURLToPath(new URL('../lint/cloud_ci_fetch.py', import.meta.url));
const args = process.argv.slice(2);
export const CHECK = args.includes('--check');
const li = args.indexOf('--android');
export const LOCAL = li >= 0 ? resolve(args[li + 1]) : process.env.CLOUD_U_ANDROID || '';
export const REF = process.env.CLOUD_U_ANDROID_REF || 'main';

const cache = new Map();
/** Raw text of <rel> in cloudy-u-android, or null when the file does not exist. */
export function readRaw(rel) {
  if (cache.has(rel)) return cache.get(rel);
  const own = readRawExact(rel);
  if (own != null) return own;
  // #2212 a lib source moves between Kotlin source sets (src/main/kotlin <-> src/commonMain/kotlin) when it is made wasm-safe: the generators
  // read the file wherever the lib keeps it, so that move is not a red regenerate.
  const alt = rel.includes('/src/main/kotlin/') ? rel.replace('/src/main/kotlin/', '/src/commonMain/kotlin/') : rel.includes('/src/commonMain/kotlin/') ? rel.replace('/src/commonMain/kotlin/', '/src/main/kotlin/') : null;
  const out = alt ? readRawExact(alt) : null;
  cache.set(rel, out);
  return out;
}
function readRawExact(rel) {
  let out = null;
  if (LOCAL) out = existsSync(join(LOCAL, rel)) ? readFileSync(join(LOCAL, rel), 'utf8') : null;
  else {
    try {
      out = execFileSync('python3', [FETCH, '-H', 'Accept: application/vnd.github.raw', `https://api.github.com/repos/${REPO}/contents/${rel}?ref=${REF}`],
        { maxBuffer: 256 * 1024 * 1024, stdio: ['ignore', 'pipe', 'pipe'] }).toString('utf8');
    } catch (e) {
      if (e.status !== 44) throw e; // 44 = the file does not exist; anything else is a failed fetch
    }
  }
  cache.set(rel, out);
  return out;
}
/** Like readRaw, but a missing source is an error naming the file (a rename on Android must fail loudly). */
export function need(rel) {
  const t = readRaw(rel);
  if (t == null) throw new Error(`source missing in ${REPO}: ${rel}`);
  return t;
}
/** Directory listing (names) of <rel> in cloudy-u-android. */
export function listDir(rel) {
  if (LOCAL) return execFileSync('ls', [join(LOCAL, rel)]).toString().split('\n').filter(Boolean);
  const j = JSON.parse(execFileSync('gh', ['api', '--paginate', `repos/${REPO}/contents${rel ? `/${rel}` : ''}?ref=${REF}`, '--jq', '[.[].name]'],
    { maxBuffer: 64 * 1024 * 1024 }).toString().replace(/\]\s*\[/g, ','));
  return j;
}

/** Write (or, with --check, compare) a set of generated files. Returns the list of stale paths. */
export function emit(root, files, label) {
  const stale = [];
  for (const [rel, text] of Object.entries(files)) {
    const p = join(root, rel);
    if (CHECK) { if (!existsSync(p) || readFileSync(p, 'utf8') !== text) stale.push(rel); }
    else { mkdirSync(dirname(p), { recursive: true }); writeFileSync(p, text); }
  }
  if (CHECK && stale.length) {
    console.error(`${label} is OUT OF SYNC with ${REPO} ${REF}: ${stale.slice(0, 12).join(', ')}${stale.length > 12 ? ` (+${stale.length - 12})` : ''}\nFix: node scripts/${label}.mjs`);
    process.exit(1);
  }
  return stale;
}
