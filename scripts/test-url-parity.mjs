#!/usr/bin/env node
// test-url-parity.mjs (#2371) — every published URL (scripts/published-urls.txt) keeps being served. Offline (default, run after
// `npm run build`): each URL maps to a file of the layout the Pages deploy publishes (diegonmarcos.github.io ship.yml), and a mutant
// layout must go red. `--live [base]`: each URL answers 200 on the published site. A page whose route the Android declarations no
// longer carry (routes.json) is reported, not failed; a declared route or any other URL that is not served fails.
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const lines = (f) => readFileSync(join(root, f), 'utf8').split('\n').map((l) => l.trim()).filter((l) => l.startsWith('/'));
const urls = lines('scripts/published-urls.txt');
const dropped = new Set(lines('scripts/published-urls-dropped.txt'));
const routes = new Set(JSON.parse(readFileSync(join(root, 'packages/cloudy-ui/nav/routes.json'), 'utf8')).routes.map((r) => r.path));
const MIN = 5000;
if (urls.length < MIN) { console.error(`published-urls.txt has only ${urls.length} URLs`); process.exit(1); }
/** a /cloud-webapps/ page (or its __data.json) whose route is no longer declared */
const undeclared = (u) => {
  const m = /^\/cloud-webapps\/(.+\/)(?:__data\.json)?$/.exec(u);
  return !!m && !routes.has(m[1]) && !existsSync(join(root, 'services', m[1].split('/')[0], 'dist'));
};

if (process.argv.includes('--live')) {
  const base = process.argv[process.argv.indexOf('--live') + 1] ?? 'https://diegonmarcos.github.io';
  const status = async (u) => {
    let last;
    for (let i = 0; i < 4; i++) {
      try { last = (await fetch(base + encodeURI(u), { method: 'HEAD' })).status; if (last < 429) return last; } catch (e) { last = e.message; }
      await new Promise((r) => setTimeout(r, 3000 * (i + 1)));
    }
    return last;
  };
  const queue = urls.filter((u) => !dropped.has(u)), bad = [], gone = [];
  const total = queue.length;
  await Promise.all(Array.from({ length: 12 }, async () => {
    for (let u; (u = queue.pop()) !== undefined;) { const s = await status(u); if (s !== 200) (undeclared(u) ? gone : bad).push(`${s} ${u}`); }
  }));
  if (gone.length) console.warn(`::warning::${gone.length} URLs of routes no longer declared do not answer:\n  ${gone.slice(0, 20).join('\n  ')}`);
  if (bad.length) { console.error(`test-url-parity --live: ${bad.length} of ${total} FAIL\n  ${bad.slice(0, 40).join('\n  ')}`); process.exit(1); }
  console.log(`test-url-parity --live: ok, ${total - gone.length} of ${total} URLs answer 200 on ${base}`);
  process.exit(0);
}

// the Pages layout: the same folders diegonmarcos.github.io ship.yml copies
const LAYOUT = { '/cloud-webapps/': 'WebApps-Static/cloudy-webapps/dist', '/cloudy-c3/': 'WebApps-Static/cloudy-c3/dist', '/cloud-search/': 'WebApps-Static/cloud-search/dist' };
const site = mkdtempSync(join(tmpdir(), 'url-parity-'));
execFileSync('node', [join(root, 'scripts/gen-redirects.mjs'), site], { stdio: 'ignore' });
const file = (dir, rest) => join(dir, rest === '' || rest.endsWith('/') ? `${rest}index.html` : rest);
const served = (u, layout) => {
  if (existsSync(file(site, u.slice(1)))) return true;
  for (const [prefix, dir] of Object.entries(layout)) {
    if (!u.startsWith(prefix)) continue;
    const rest = u.slice(prefix.length);
    if (prefix === '/cloud-webapps/') {
      if (rest === 'nav.js' || rest === 'nav.css') return existsSync(join(root, '_shared/dist', rest));
      const [slug, ...tail] = rest.split('/');
      if (!existsSync(file(join(root, dir), rest)) && slug) return existsSync(file(join(root, 'services', slug, 'dist'), tail.join('/')));
    }
    return existsSync(file(join(root, dir), rest));
  }
  return false;
};
const missing = (layout) => urls.filter((u) => !dropped.has(u) && !served(u, layout));
const all = missing(LAYOUT);
const bad = all.filter((u) => !undeclared(u)), gone = all.filter(undeclared);
// mutants: each published folder moved away must be seen
for (const prefix of Object.keys(LAYOUT)) {
  if (missing({ ...LAYOUT, [prefix]: 'sites/moved-away/dist' }).filter((u) => !undeclared(u)).length <= bad.length) bad.push(`mutant: ${prefix} published from a wrong folder stayed green`);
}
rmSync(site, { recursive: true, force: true });
if (gone.length > urls.length / 20) bad.push(`${gone.length} URLs belong to routes no longer declared (over 5%)`);
if (gone.length) console.warn(`::warning::${gone.length} published URLs belong to routes no longer declared:\n  ${gone.slice(0, 20).join('\n  ')}`);
if (bad.length) { console.error(`test-url-parity: ${bad.length} FAIL (a removal on purpose is declared in scripts/published-urls-dropped.txt)\n  ${bad.slice(0, 40).join('\n  ')}`); process.exit(1); }
console.log(`test-url-parity: ok, ${urls.length - gone.length} published URLs are served by the layout`);
