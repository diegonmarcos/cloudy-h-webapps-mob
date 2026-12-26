// The Pages deploy of this repo, in a temp dir (diegonmarcos.github.io ship.yml): the published folders, the service fallback pages, the shared
// nav, then gen-redirects.mjs. resolves(site, url) -> what a visitor of `url` gets is a real page, a published wasm, or the store (one redirect hop).
import { cpSync, existsSync, mkdtempSync, readdirSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { STORE } from './retired.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
export const LAYOUT = { 'cloud-webapps': 'WebApps-Static/cloudy-webapps/dist', 'cloud-search': 'WebApps-Static/cloud-search/dist' };
const WASM = new Set(Object.keys(JSON.parse(readFileSync(join(root, 'WebApps-Wasm/wasm-builds.json'), 'utf8')).builds));

export function deploy(layout = LAYOUT) {
  const site = mkdtempSync(join(tmpdir(), 'site-'));
  for (const [name, dir] of Object.entries(layout)) if (existsSync(join(root, dir))) cpSync(join(root, dir), join(site, name), { recursive: true });
  for (const slug of readdirSync(join(root, 'services'))) {
    const dist = join(root, 'services', slug, 'dist'), to = join(site, 'cloud-webapps', slug);
    if (existsSync(join(dist, 'index.html')) && !existsSync(to)) cpSync(dist, to, { recursive: true });
  }
  for (const f of ['nav.js', 'nav.css']) cpSync(join(root, '_shared/dist', f), join(site, 'cloud-webapps', f), { recursive: true });
  execFileSync('node', [join(root, 'scripts/gen-redirects.mjs'), site], { stdio: ['ignore', 'ignore', 'pipe'] });
  return site;
}

const fileOf = (site, url) => join(site, url.endsWith('/') ? `${url}index.html` : url);
/** where a stub sends the visitor, or null when the file is the page itself */
function movedTo(file, url) {
  const text = readFileSync(file, 'utf8');
  if (url.endsWith('__data.json')) { const d = JSON.parse(text); return d.type === 'redirect' ? d.location : null; }
  return /<title>Moved<\/title>.*?url=([^"]+)"/.exec(text)?.[1] ?? null;
}
const real = (site, url) => {
  if (url.startsWith(`${STORE}#`)) return true;
  const path = url.split(/[?#]/)[0];
  const wasm = /^\/cloud-web\/apps\/([^/]+)\/$/.exec(path);
  if (wasm) return WASM.has(wasm[1]);
  const file = fileOf(site, path);
  return existsSync(file) && movedTo(file, path) === null;
};
export function resolves(site, url) {
  if (real(site, url)) return true;
  const file = fileOf(site, url);
  if (!existsSync(file)) return false;
  const to = movedTo(file, url);
  return to !== null && real(site, to);
}
