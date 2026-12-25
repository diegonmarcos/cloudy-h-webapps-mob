// #2438 tokens.css ships only the custom properties the web reads: a token new on Android adds no CSS until a page uses it.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

const SKIP = new Set(['node_modules', 'dist', 'build', 'tokens', '.svelte-kit']);
const walk = (d) => readdirSync(d).filter((n) => !SKIP.has(n)).flatMap((n) => { const p = join(d, n); return statSync(p).isDirectory() ? walk(p) : [p]; });
/** Every `--name` written in the sources of packages/* and WebApps-Static/* (names are written out in full, never built at run time). */
export function usedVars(root) {
  const used = new Set();
  for (const f of ['packages', 'WebApps-Static'].flatMap((d) => walk(join(root, d))))
    if (/\.(svelte|ts|js|mjs|css|html)$/.test(f)) for (const m of readFileSync(f, 'utf8').matchAll(/--[\w-]+/g)) used.add(m[0]);
  return used;
}
/** The `  --name: value;` lines somebody reads: the sources (`used`) or the other CSS of the same file (`also`, the theme blocks). */
export function prune(lines, used, also = '') {
  const own = new Set([...used, ...[...also.matchAll(/var\((--[\w-]+)\)/g)].map((m) => m[1])]);
  return lines.filter((l) => own.has(/--[\w-]+/.exec(l)[0]));
}
