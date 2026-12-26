#!/usr/bin/env node
// test-old-urls.mjs (#1320 M7): every old URL (scripts/old-urls.txt) redirects, in one hop, to a page that is served, a published wasm, or the
// app's store entry (#2456). Run after `npm run build`.
import { readFileSync, rmSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { deploy, resolves } from './lib/deploy-sim.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const urls = readFileSync(join(root, 'scripts/old-urls.txt'), 'utf8').split('\n').filter((l) => l.startsWith('/'));
const bad = [];
if (urls.length < 350) bad.push(`old-urls.txt has only ${urls.length} URLs`);
const site = deploy();
for (const u of urls) if (!resolves(site, u)) bad.push(u);
rmSync(site, { recursive: true, force: true });
if (bad.length) { console.error(`test-old-urls: ${bad.length} FAIL\n  ${bad.slice(0, 40).join('\n  ')}`); process.exit(1); }
console.log(`test-old-urls: ok, ${urls.length} old URLs land on a served page`);
