import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

// #2148 (owner order 2026-12-17): Cloud > WebApps and Phone > WebApps are EMBEDDED WEBPAGES in the SuperApp. The regression of 2026-12-16 was the
// site drawing its OWN tab row (Apps | WebApps | Configs) inside the SuperApp's pane, because the embed layout hid the status strip, top row and
// bottom island but not PageTabs. These checks (plus the Playwright run in tests/e2e/embed.spec.ts) keep that from coming back.
const root = join(__dirname, '..');
const shell = readFileSync(join(root, 'packages/cloudy-ui/src/shell/SuperAppShell.svelte'), 'utf8');
const nav = JSON.parse(readFileSync(join(root, 'packages/cloudy-ui/nav/nav.json'), 'utf8')) as { superapp: { sections: { id: string; pages?: Record<string, unknown>[] }[] }; apps: { id: string; wasm: string | null }[] };
const overlay = JSON.parse(readFileSync(join(root, 'packages/cloudy-ui/nav/nav-overlay.json'), 'utf8')) as { web_builds: unknown };
const embedHidesTabs = (css: string) => /:global\(html\.embed\)\s+\.shell\s+:global\(\.page-tabs-bar\)\s*\{\s*display:\s*none\s*!important/.test(css);

describe('embed layout', () => {
  it('hides the page tab row and sub tab row (PageTabs) when the SuperApp embeds the site', () => {
    expect(embedHidesTabs(shell)).toBe(true);
  });
  it('mutation: dropping the rule is caught', () => {
    expect(embedHidesTabs(shell.replace(/:global\(html\.embed\) \.shell :global\(\.page-tabs-bar\) \{[^}]*\}/, ''))).toBe(false);
  });
  it('the SuperApp embeds both routes with the embed flag and no child pages (nav data from the SuperApp declaration)', () => {
    for (const [sec, path] of [['cloud', 'cloud/webapps/?embed=1'], ['phone', null]] as const) {
      const p = nav.superapp.sections.find((s) => s.id === sec)!.pages!.find((x) => x.id === 'webapps')!;
      expect(p.no_subtabs, sec).toBe(true);
      for (const k of ['sub_pages', 'menu', 'tabs', 'hub_sections']) expect(p[k], `${sec} ${k}`).toBeFalsy();
      if (path) { expect(p.webapps_base).toBe('https://diegonmarcos.github.io/cloud-webapps'); expect(p.webapps_path).toBe(path); }
    }
  });
  it('Cloud > WebApps is the WHOLE Cloud > Apps page with the former Kotlin/Wasm pages row merged into the tiles (#2212), never narrowed (field parity against be29f1cab^)', () => {
    const src = readFileSync(join(root, 'WebApps-Static/cloudy-webapps/src/lib/server/nav.ts'), 'utf8');
    expect(src).toContain("page.id === 'webapps') return { groups: webappsGroups(base) }");
    expect(src).toContain('${WASM_BASE}/${w}/');
    // #2212 the separate Kotlin/Wasm pages row is gone: its tiles live in their own groups with a wasm badge, every wasm page stays one tap away
    expect(src).not.toContain("title: 'Kotlin/Wasm pages'");
    expect(src).toContain("badge: 'wasm'");
    // the narrowing be29f1cab introduced: groups rebuilt from the wasm map only, Actions skipped
    expect(src).not.toContain("if (g.title === 'Actions') continue;");
    expect(src).toContain('cloudGroups(base).forEach');
    // owner decision 2026-12-18: an app with no Wasm build is grey and inert, never hidden
    expect(src).toContain('href: null, external: false, grey: true');
    expect(src).not.toMatch(/if \(!w[^)]*\) continue/);
    const base = JSON.parse(readFileSync(join(root, 'scripts/fixtures/webapps-parity-be29f1ca.json'), 'utf8')) as { groups: { title: string; tiles: string[] }[]; actions: string[]; retired: Record<string, string> };
    const cloud = nav.superapp.sections.find((x) => x.id === 'cloud') as unknown as { tile_groups: { title: string; tiles: { label: string }[] }[] };
    const now = new Map(cloud.tile_groups.map((g) => [g.title, g.tiles.map((t) => t.label)]));
    // #2209 the SuperApp Setup quickmark group became Setup Device + Setup C3 (owner order): the old Setup tiles are found in either, the C3 tile reads Cloud C3,
    // and Profile (an alias of the Account tile) and About (the Configs page app-about) are declared drops with their reason in data/parity-declared-drops.json
    const NOW_GROUPS: Record<string, string[]> = { Setup: ['Setup Device', 'Setup C3'] };
    const NOW_LABEL: Record<string, string> = { C3: 'Cloud C3' };
    const declared = JSON.parse(readFileSync(join(root, 'data/parity-declared-drops.json'), 'utf8')) as { tiles: { id: string; reason: string }[] };
    const DROPPED_2209: Record<string, string> = { Profile: 'configs-profile', About: 'configs-about' };
    for (const g of base.groups) for (const t of g.tiles) {
      if (t in base.retired) { expect(Object.keys(base.retired[t]).length, `${t} retired reason`).toBeGreaterThan(0); continue; }
      if (g.title === 'Setup' && t in DROPPED_2209) { expect(declared.tiles.find((d) => d.id === DROPPED_2209[t])?.reason ?? '', `${t} declared drop`).toMatch(/#2209/); continue; }
      // #2369 owner order: Browser moved from Data to be the first tile of Primary (a declared move: it must be there)
      const MOVED_2369: Record<string, string[]> = { 'Data > Browser': ['Primary'] };
      const titles = MOVED_2369[`${g.title} > ${t}`] ?? NOW_GROUPS[g.title] ?? [g.title];
      expect(titles.flatMap((x) => now.get(x) ?? []), `${g.title} > ${t} (on the page at be29f1cab^)`).toContain(g.title === 'Setup' ? (NOW_LABEL[t] ?? t) : t);
    }
  });
  it('every published Kotlin/Wasm build has a tile in its own group (the merged former row, #2212): the tile set is the PUBLISHED builds (nav-overlay.json web_builds): Calc and C3 in, retired Cloud Account out, a real icon each', () => {
    const wb = overlay.web_builds as { published_extra: string[]; retired: string[] };
    const slugs = new Set(nav.apps.filter((a) => a.wasm && !wb.retired.includes(a.id)).map((a) => a.id).concat(wb.published_extra));
    expect(slugs.size).toBe(41);   // c3-morpheus, c3-watchdog, c3-watchtower and cloud-terminal-termux got a Cloud > Apps tile (#2275) + 16 nav.json wasm builds (Cloud Account left nav.json with its retirement) + Calc + C3 + SuperApp + KG Store + Canvas + SuperIntel + Keyboard + Shopping + Wiki + CG-Omniverse + BioMed + CAD (#2212) + the 9 default web builds with a tile (#2275)
    expect(slugs.has('cloud-account')).toBe(false);
    for (const id of ['cloud-calc', 'cloud-c3', 'cloud-superapp', 'cloud-camera', 'cloud-dialer', 'cloud-nav']) expect(slugs.has(id), id).toBe(true);
    // parity: every app that was listed in the former row (nav.json wasm apps) has a tile in the Cloud groups, which webappsGroups points at its wasm build
    const cloudTxt = JSON.stringify((nav.superapp.sections.find((x) => x.id === 'cloud') as unknown as { tile_groups: unknown }).tile_groups);
    for (const a of nav.apps.filter((x) => x.wasm && !wb.retired.includes(x.id))) expect(cloudTxt, `${a.id} reachable from its own tile`).toContain(`extapp:${a.id}`);
    // an app outside nav.json apps[] (the SuperApp, #2212) wears the icon of its own Cloud > Apps tile
    const cloudTiles = (nav.superapp.sections.find((x) => x.id === 'cloud') as unknown as { tile_groups: { tiles: { id?: string; icon?: string }[] }[] }).tile_groups.flatMap((g) => g.tiles);
    for (const id of slugs) expect((nav.apps.find((a) => a.id === id) as unknown as { icon?: string })?.icon ?? cloudTiles.find((t) => t.id === id)?.icon, `${id} has a real icon`).toBeTruthy();
  });
  it('#2212 P5 every published wasm build has a sha and a date, the tile carries them and the merge dropped no field', () => {
    const wb = overlay.web_builds as { published_extra: string[]; retired: string[] };
    const slugs = [...new Set(nav.apps.filter((a) => a.wasm && !wb.retired.includes(a.id)).map((a) => a.id).concat(wb.published_extra))];
    const builds = (JSON.parse(readFileSync(join(root, 'WebApps-Wasm/wasm-builds.json'), 'utf8')) as { builds: Record<string, { sha: string | null; date: string | null }> }).builds;
    for (const s of slugs) { expect(builds[s]?.sha, `${s} sha`).toMatch(/^[0-9a-f]{8}$/); expect(builds[s]?.date, `${s} date`).toBeTruthy(); }
    const src = readFileSync(join(root, 'WebApps-Static/cloudy-webapps/src/lib/server/nav.ts'), 'utf8');
    // field parity: the wasm tile is the Cloud > Apps tile itself (every field spread), plus href/external/badge/build only
    expect(src).toContain("{ ...t, href: `${WASM_BASE}/${w}/`, external: true, grey: false, badge: 'wasm', build:");
    const tiles = readFileSync(join(root, 'packages/cloudy-ui/src/shell/Tiles.svelte'), 'utf8');
    for (const f of ['data-build-sha={t.build?.sha}', 'data-build-date={t.build?.date}', 'data-testid="wasm-badge"', '{t.badge}']) expect(tiles, f).toContain(f);
    expect(readFileSync(join(root, '.github/workflows/regenerate.yml'), 'utf8')).toMatch(/cron: '\d+,\d+ \* \* \* \*'/);
  });
});
