#!/usr/bin/env node
// test-cloud-search.mjs (#2371) — the Cloud Search page as published: dist == src, the owner's title and prototype footer, the
// canonical URL, the font self-hosted (no third-party call), every font file present. `--live [url]` fetches the public address.
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const check = (html) => {
  const e = [];
  if (!html.includes('<title>Patchbay search engine</title>')) e.push('title');
  if (!html.includes('Design prototype. Results, timings, outlets and answers are sample content; nothing leaves this page.')) e.push('prototype footer');
  if (!html.includes('<link rel="canonical" href="https://search.diegonmarcos.com/">')) e.push('canonical URL');
  if (/fonts\.(googleapis|gstatic)\.com/.test(html)) e.push('third-party font call');
  if (/<(script|img|iframe)[^>]+src=["']https?:|<link[^>]+rel=["']stylesheet["'][^>]+href=["']https?:|url\(\s*["']?https?:/i.test(html)) e.push('third-party resource');
  if ((html.match(/url\(fonts\//g) ?? []).length !== 2) e.push('self-hosted font faces');
  return e;
};

if (process.argv.includes('--live')) {
  const base = process.argv[process.argv.indexOf('--live') + 1] ?? 'https://search.diegonmarcos.com';
  const res = await fetch(`${base}/`, { redirect: 'manual' });
  const e = res.status === 200 ? check(await res.text()) : [`status ${res.status}`];
  const font = (await fetch(`${base}/fonts/schibsted-grotesk-latin.woff2`, { redirect: 'manual' })).status;
  if (font !== 200) e.push(`font ${font}`);
  const unknown = (await fetch(`${base}/no-such-page-2371`, { redirect: 'manual' })).status;
  if (unknown !== 404) e.push(`unknown path ${unknown}, not 404`);
  if (e.length) { console.error(`test-cloud-search --live ${base}: FAIL ${e.join(', ')}`); process.exit(1); }
  console.log(`test-cloud-search --live: ok, ${base} serves the page`);
  process.exit(0);
}

const root = join(dirname(fileURLToPath(import.meta.url)), '..', 'WebApps-Static/cloud-search');
const html = readFileSync(join(root, 'src/index.html'), 'utf8');
const bad = check(html);
const files = (d, p = '') => readdirSync(join(d, p), { withFileTypes: true }).flatMap((n) => n.isDirectory() ? files(d, join(p, n.name)) : [join(p, n.name)]).sort();
const [src, dist] = [join(root, 'src'), join(root, 'dist')];
if (files(src).join() !== files(dist).join() || files(src).some((f) => !readFileSync(join(src, f)).equals(readFileSync(join(dist, f))))) bad.push('dist is not a byte copy of src');
for (const m of html.matchAll(/url\((fonts\/[^)]+)\)/g)) if (!existsSync(join(src, m[1]))) bad.push(`missing ${m[1]}`);
if (!existsSync(join(src, 'fonts/OFL.txt'))) bad.push('font licence');
// mutants
for (const [name, mutant] of [['title', html.replace('Patchbay search engine</title>', 'x</title>')], ['footer', html.replace('Design prototype.', '')], ['canonical', html.replace('rel="canonical"', 'rel="x"')], ['google font', `${html}<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=X">`], ['external script', `${html}<script src="https://example.com/a.js"></script>`]])
  if (!check(mutant).length) bad.push(`mutant '${name}' stayed green`);
if (bad.length) { console.error(`test-cloud-search: FAIL ${bad.join(', ')}`); process.exit(1); }
console.log('test-cloud-search: ok');
