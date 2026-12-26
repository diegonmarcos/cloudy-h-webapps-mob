#!/usr/bin/env node
// Writes redirect stubs for URLs that moved, into the deploy dir (arg 1, default _site) (#1320 M7):
//   every old URL in scripts/old-urls.txt (the /cloud-superapp/ replica, /cloud/ C3 portal, /cloud-web/, the old per-app
//   stub folders, /cloud-mobile/) -> its new page (scripts/lib/old-paths.mjs), query + hash kept so ?embed=1 survives;
//   /c__Cloud/, /c__Cloud/<group>/, /c__Cloud/<group>/<app>/ -> the listing / the app.
// #2456 a target on a deleted site goes on to the app's wasm page or store entry (lib/retired.mjs), in one hop.
// A stub never replaces a page the deploy already has (until the cut-over the old sites still publish theirs), except
// FORCE: the two the APK's history depends on, and the /cloud-web/ grid (its Wasm pages under /cloud-web/apps/ stay).
import { mkdirSync, writeFileSync, readFileSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { oldUrlTarget } from './lib/old-paths.mjs';
import { retiredTarget, appTarget, LISTING, WASM } from './lib/retired.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const site = process.argv[2] ?? '_site';
const routes = new Set(JSON.parse(readFileSync(join(root, 'packages/cloudy-ui/nav/routes.json'), 'utf8')).routes.map((r) => r.path));
const GROUPS = {
  c_agi: 'ai-chat cloud-code cloud-myterminal cloud-search cloud-terminal cloud-tools-small-llms',
  c_configs: 'cloud-c3 cloud-store cloud-superapp',
  c_inboxes: 'c3-bot cloud-chat cloud-dialer cloud-mail cloud-matrix cloud-news',
  'c_data-apps': 'cloud-contacts cloud-drive cloud-gallery cloud-media cloud-notes cloud-office cloud-tasks cloud-vault',
  c_tools: 'cloud-browser cloud-calc cloud-camera cloud-keyboard cloud-me cloud-nav cloud-wallet cloud-writer',
};
const FORCE = { '/cloud-mobile/': LISTING, '/cloud-superapp/cloud/apps/': LISTING, '/cloud-web/': LISTING };
export const stub = (to) => `<!DOCTYPE html><html><head><meta charset="utf-8"><title>Moved</title><meta http-equiv="refresh" content="0; url=${to}"><link rel="canonical" href="${to.startsWith('/') ? 'https://diegonmarcos.github.io' : ''}${to}"><script>location.replace(${JSON.stringify(to)}+${to.includes('#') ? "''" : 'location.search+location.hash'})</script></head><body>Moved to <a href="${to}">${to}</a></body></html>\n`;
let written = 0, kept = 0;
const put = (url, to, force = false) => {
  const file = join(site, url.endsWith('/') ? `${url}index.html` : url);
  if (!force && existsSync(file)) { kept++; return; }
  if (to === url) { kept++; return; }
  mkdirSync(dirname(file), { recursive: true });
  // a moved SvelteKit page's data file answers with SvelteKit's own redirect record, so client-side navigation follows too
  writeFileSync(file, url.endsWith('__data.json') ? JSON.stringify({ type: 'redirect', location: to }) : stub(to)); written++;
};

const lines = (f) => readFileSync(join(root, f), 'utf8').split('\n').filter((l) => l.startsWith('/'));
for (const url of lines('scripts/old-urls.txt')) {
  if (FORCE[url]) { put(url, FORCE[url], true); continue; }
  const to = oldUrlTarget(url, routes);
  if (!to) throw new Error(`gen-redirects: no target for ${url}`);
  put(url, retiredTarget(to) ?? to);
}
put('/c__Cloud/', LISTING);
for (const [g, apps] of Object.entries(GROUPS)) {
  put(`/c__Cloud/${g}/`, LISTING);
  for (const a of apps.split(' ')) put(`/c__Cloud/${g}/${a}/`, retiredTarget(oldUrlTarget(`/cloud-webapps/${a}/`, routes) ?? `/cloud-webapps/${a}/`));
}
// #2456 every published URL of a deleted hand-made page redirects (data/retired-pages.json). A page that had an offline worker gets one that
// drops its caches and unregisters, or a returning browser would keep drawing the deleted page.
const killSw = (prefix) => `self.addEventListener('install',()=>self.skipWaiting());self.addEventListener('activate',(e)=>e.waitUntil((async()=>{for(const n of await caches.keys())if(n.startsWith(${JSON.stringify(prefix)}))await caches.delete(n);await self.registration.unregister();for(const c of await self.clients.matchAll({type:'window'}))c.navigate(c.url);})()));\n`;
const asset = (url, body) => {
  const file = join(site, url);
  if (existsSync(file)) return;
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, body); written++;
};
for (const url of lines('scripts/published-urls.txt')) {
  const to = retiredTarget(url);
  if (!to) continue;
  const name = url.split('/').pop();
  if (name === 'service-worker.js') asset(url, killSw(`${url.split('/')[1]}-`));
  else if (name === 'favicon.svg' || name === 'manifest.webmanifest') asset(url, readFileSync(join(root, 'WebApps-Static/cloudy-webapps/static', name), 'utf8'));
  else if (name === '' || name === '__data.json' || name.endsWith('.html')) put(url, to);
}
const read = (p) => JSON.parse(readFileSync(join(root, p), 'utf8'));
for (const { id } of read('data/parity-declared-drops.json').wasm_builds) {
  if (WASM.has(id)) continue;
  const to = retiredTarget(`/cloud-webapps/${id === 'cloud-superapp' ? '' : `${id}/`}`) ?? appTarget(id);
  put(`/cloud-web/apps/${id}/`, to, true);
  writeFileSync(join(site, `cloud-web/apps/${id}/c3-sw.js`), killSw(`${id}@`));
}
console.log(`redirect stubs written to ${site}: ${written} (${kept} kept: the deploy already serves them)`);
