#!/usr/bin/env node
// test-url-parity.mjs (#2371) — every published URL (scripts/published-urls.txt) keeps being served. Offline (default, run after
// `npm run build`): each URL is served or redirected by what the Pages deploy publishes (lib/deploy-sim.mjs), and a mutant
// layout must go red. `--live [base]`: each URL answers 200 on the published site.
import { readFileSync, rmSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { deploy, resolves, LAYOUT } from './lib/deploy-sim.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const lines = (f) => readFileSync(join(root, f), 'utf8').split('\n').map((l) => l.trim()).filter((l) => l.startsWith('/'));
const urls = lines('scripts/published-urls.txt');
const dropped = new Set(lines('scripts/published-urls-dropped.txt'));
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
  const queue = urls.filter((u) => !dropped.has(u)), bad = [];
  const total = queue.length;
  await Promise.all(Array.from({ length: 12 }, async () => {
    for (let u; (u = queue.pop()) !== undefined;) { const s = await status(u); if (s !== 200) bad.push(`${s} ${u}`); }
  }));
  if (bad.length) { console.error(`test-url-parity --live: ${bad.length} of ${total} FAIL\n  ${bad.slice(0, 40).join('\n  ')}`); process.exit(1); }
  console.log(`test-url-parity --live: ok, ${total} URLs answer 200 on ${base}`);
  process.exit(0);
}

// the Pages layout plus the redirect stubs: every URL is a real page or redirects (one hop) to one, to a published wasm, or to the store (#2456)
const missing = (layout) => {
  const site = deploy(layout);
  const out = urls.filter((u) => !dropped.has(u) && !resolves(site, u));
  rmSync(site, { recursive: true, force: true });
  return out;
};
const bad = missing(LAYOUT);
// mutants: each published folder moved away must be seen
for (const name of Object.keys(LAYOUT)) {
  if (missing({ ...LAYOUT, [name]: 'sites/moved-away/dist' }).length <= bad.length) bad.push(`mutant: ${name} published from a wrong folder stayed green`);
}
if (bad.length) { console.error(`test-url-parity: ${bad.length} FAIL (a removal on purpose is declared in scripts/published-urls-dropped.txt)\n  ${bad.slice(0, 40).join('\n  ')}`); process.exit(1); }
console.log(`test-url-parity: ok, ${urls.length} published URLs are served or redirected`);
