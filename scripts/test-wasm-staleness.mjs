#!/usr/bin/env node
// test-wasm-staleness.mjs (#2212 P5) — the LIVE Cloud > WebApps page must not lag the latest published wasm build by more than one cycle.
// Reads the live page (every wasm tile carries data-build-sha / data-build-date) and the release `latest` of diegonmarcos/cloudy-u-android
// (<slug>.wasm.zip upload time). Red when, for any slug, the published build is newer than the tile's build date by more than
// LAG_MIN minutes (regenerate cycle 30 min + the test/dist/Pages deploy allowance) or the tile is missing a sha/date.
import { readFileSync } from 'node:fs';
const LAG_MIN = Number(process.env.LAG_MIN ?? 60);
const LIVE = process.env.LIVE_URL ?? 'https://diegonmarcos.github.io/cloud-webapps/cloud/webapps/';
const headers = { Accept: 'application/vnd.github+json', ...(process.env.GH_TOKEN ? { Authorization: `Bearer ${process.env.GH_TOKEN}` } : {}) };
// LIVE_URL may be a committed dist page: publish-live.sh (#2441) asks whether the dists need a rebuild
const html = /^https?:/.test(LIVE) ? await (await fetch(LIVE)).text() : readFileSync(LIVE, 'utf8');
const live = new Map();
for (const m of html.matchAll(/<a\b[^>]*>/g)) {
  const tag = m[0];
  const href = /href="https:\/\/diegonmarcos\.github\.io\/cloud-web\/apps\/([a-z0-9-]+)\/"/.exec(tag);
  if (!href) continue;
  live.set(href[1], { sha: /data-build-sha="([^"]*)"/.exec(tag)?.[1] ?? null, date: /data-build-date="([^"]*)"/.exec(tag)?.[1] ?? null });
}
const rel = await (await fetch('https://api.github.com/repos/diegonmarcos/cloudy-u-android/releases/tags/latest', { headers })).json();
// an unreadable release (rate limit, outage) is red, never "no published build"
if (!Array.isArray(rel.assets)) { console.error('FAIL wasm staleness: release latest unreadable', rel.message ?? ''); process.exit(1); }
const pub = new Map(rel.assets.filter((a) => a.name.endsWith('.wasm.zip')).map((a) => [a.name.replace(/\.wasm\.zip$/, '').toLowerCase(), a]));
const bad = [];
// no wasm tile is right only when nothing is published (wasm-builds.json empty) and the page really is the listing
const expected = Object.keys(JSON.parse(readFileSync(new URL('../WebApps-Wasm/wasm-builds.json', import.meta.url), 'utf8')).builds).length;
if (!live.size && (expected || !html.includes('data-tile'))) bad.push('the live page lists no wasm tile (or it is unreachable)');
for (const [slug, l] of live) {
  const p = pub.get(slug);
  if (!l.sha || !l.date) { bad.push(`${slug}: live tile shows no build sha/date`); continue; }
  if (!p) continue;
  const lag = (Date.parse(p.updated_at) - Date.parse(l.date)) / 60000;
  if (lag > LAG_MIN) bad.push(`${slug}: live build ${l.sha} (${l.date}) lags the published wasm (${p.updated_at}) by ${Math.round(lag)} min > ${LAG_MIN}`);
}
if (bad.length) { console.error('FAIL wasm staleness:\n  ' + bad.join('\n  ')); process.exit(1); }
console.log(`ok: ${live.size} live wasm tiles within ${LAG_MIN} min of the published builds`);
