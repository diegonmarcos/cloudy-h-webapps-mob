#!/usr/bin/env node
// test-redirect-targets.mjs (#2456): the stubs gen-redirects.mjs writes send a deleted page to the app's generated wasm when the release holds
// one (WebApps-Wasm/wasm-builds.json), else to its store entry. Read from the data, never listed here: an app that starts to publish flips by
// itself. Mutants: a stub pinned to the store, or to a wasm page, must go red.
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => JSON.parse(readFileSync(join(root, p), 'utf8'));
const { store } = read('data/retired-pages.json');
const builds = read('WebApps-Wasm/wasm-builds.json').builds;
const want = (app) => (builds[app] ? `/cloud-web/apps/${app}/` : `${store}#${app}`);
const unpublished = read('packages/cloudy-ui/nav/nav.json').apps.map((a) => a.id).find((id) => !builds[id] && id !== 'cloud-superapp');
// stub file -> the app whose page it replaced
const PAGES = {
  'cloud-superapp/apps/calc/calculator/graph/index.html': 'cloud-calc',
  'cloud-superapp/apps/c3/infra/machines/index.html': 'cloud-c3',
  'cloud/products.html': 'cloud-c3',
  'cloudy-c3/index.html': 'cloud-c3',
  'cloud-desktop/cloud-mail/index.html': 'cloud-mail',
  ...(unpublished ? { [`cloud-webapps/${unpublished}/index.html`]: unpublished } : {}),
};

const site = mkdtempSync(join(tmpdir(), 'targets-'));
execFileSync('node', [join(root, 'scripts/gen-redirects.mjs'), site], { stdio: ['ignore', 'ignore', 'inherit'] });
const wrong = () => Object.entries(PAGES).filter(([f, app]) => !readFileSync(join(site, f), 'utf8').includes(`url=${want(app)}"`)).map(([f, app]) => `${f} does not redirect to ${want(app)}`);
const bad = wrong();
for (const [f, app] of Object.entries(PAGES)) {
  const file = join(site, f), good = readFileSync(file, 'utf8');
  writeFileSync(file, good.replaceAll(want(app), builds[app] ? `${store}#${app}` : `/cloud-web/apps/${app}/`));
  if (wrong().length <= bad.length) bad.push(`mutant: ${f} sent to the other target stayed green`);
  writeFileSync(file, good);
}
rmSync(site, { recursive: true, force: true });
if (bad.length) { console.error(`test-redirect-targets: FAIL\n  ${bad.join('\n  ')}`); process.exit(1); }
console.log(`ok: ${Object.keys(PAGES).length} deleted pages redirect by what their app publishes (${Object.keys(PAGES).length} mutants red)`);
