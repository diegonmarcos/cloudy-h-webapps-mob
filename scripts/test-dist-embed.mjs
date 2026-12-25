// #2148 dist freshness: Pages serves the COMMITTED dist, so an embed rule that is in the source but not in the dist never reaches the owner
// (2026-12-17: the SuperApp showed a duplicated APP | WEBAPPS | SETUP row because the dist predated the rule).
//   node scripts/test-dist-embed.mjs            checks the dist in the working tree (right after the build)
//   node scripts/test-dist-embed.mjs --committed checks the dist committed at HEAD (after the "Commit fresh dists back" step)
// Includes a mutation: the same check on the CSS with the rule removed must fail.
import { execSync } from 'node:child_process';
import { readFileSync, readdirSync } from 'node:fs';
const dir = 'WebApps-Static/cloudy-webapps/dist/_app/immutable/assets';
const committed = process.argv.includes('--committed');
const css = committed
  ? execSync(`git ls-tree -r --name-only HEAD ${dir}`, { encoding: 'utf8' }).split('\n').filter((f) => f.endsWith('.css')).map((f) => execSync(`git show HEAD:${f}`, { encoding: 'utf8' })).join('\n')
  : readdirSync(dir).filter((f) => f.endsWith('.css')).map((f) => readFileSync(`${dir}/${f}`, 'utf8')).join('\n');
const RULE = /html\.embed\s+\.shell(?:\.svelte-[\w-]+)?\s+\.page-tabs-bar\s*\{[^}]*display:\s*none\s*!important[^}]*\}/;
if (!css.length) { console.error('FAIL: no dist css found'); process.exit(1); }
if (!RULE.test(css)) { console.error(`FAIL: the ${committed ? 'committed' : 'built'} dist lacks the html.embed .page-tabs-bar { display:none } rule that the source declares`); process.exit(1); }
if (RULE.test(css.replace(new RegExp(RULE.source, 'g'), ''))) { console.error('FAIL: mutation (rule removed) was not caught'); process.exit(1); }
console.log(`ok: ${committed ? 'committed' : 'built'} dist hides .page-tabs-bar in the embed layout; mutation caught`);
