#!/usr/bin/env node
// #2456 the site prerenders ONE page, Cloud > WebApps (the APK embeds it): no hand-made page comes back. Every other route of routes.json and
// every old app page (scripts/old-app-paths.txt) is answered by the redirects. Run after `npm run build`.
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, dirname, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const dist = join(root, 'WebApps-Static/cloudy-webapps/dist');
const walk = (d) => readdirSync(d).flatMap((n) => { const p = join(d, n); return statSync(p).isDirectory() ? walk(p) : [p]; });
const pages = walk(dist).filter((f) => f.endsWith('.html') && !f.endsWith('404.html')).map((f) => relative(dist, f)).sort();
if (pages.join() !== 'cloud/webapps/index.html') { console.error(`FAIL the site prerenders ${pages.length} page(s), want only cloud/webapps/: ${pages.slice(0, 10).join(', ')}`); process.exit(1); }
if (existsSync(join(root, 'WebApps-Static/cloudy-c3'))) { console.error('FAIL WebApps-Static/cloudy-c3 (a hand-made site) is back'); process.exit(1); }
console.log('ok: only cloud/webapps/ is prerendered');

import { oldAppTarget } from './lib/old-paths.mjs';
import { retiredTarget } from './lib/retired.mjs';
const have = new Set(JSON.parse(readFileSync(join(root, 'packages/cloudy-ui/nav/routes.json'), 'utf8')).routes.map((r) => r.path));
const old = readFileSync(join(root, 'scripts/old-app-paths.txt'), 'utf8').split('\n').filter(Boolean);
const lost = old.filter((p) => { const t = oldAppTarget(p, have); return t === null || retiredTarget(`/cloud-webapps/${t}`) === null; });
if (lost.length) { console.error(`FAIL ${lost.length} old app page(s) resolve to nothing: ${lost.slice(0, 8).join(', ')}`); process.exit(1); }
console.log(`ok: ${old.length} old app pages resolve`);
