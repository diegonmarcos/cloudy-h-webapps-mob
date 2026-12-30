import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

// #2148 (owner order 2026-12-17): Cloud > WebApps and Phone > WebApps are EMBEDDED WEBPAGES in the SuperApp. The regression of 2026-12-16 was the
// site drawing its OWN tab row (Apps | WebApps | Configs) inside the SuperApp's pane, because the embed layout hid the status strip, top row and
// bottom island but not PageTabs. These checks (plus the Playwright run in tests/e2e/listing.spec.ts) keep that from coming back.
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
  it('#2456 Cloud > WebApps lists only generated wasm and, under Service web, the services\' own web clients', () => {
    const src = readFileSync(join(root, 'WebApps-Static/cloudy-webapps/src/lib/server/nav.ts'), 'utf8');
    expect(src).toContain('body: { groups: webappsGroups(base) }');
    expect(src).toContain('${WASM_BASE}/${w}/');
    expect(src).toContain("badge: 'wasm'");
    expect(src).toContain("title: 'Service web'");
    expect(src).not.toContain('grey: true }) : t];');
    expect(src).not.toContain('published_extra');
    const wb = overlay.web_builds as { service_web: string[]; published_extra?: string[] };
    expect(wb.published_extra).toBeUndefined();
    expect(wb.service_web).toEqual(['cloud-chat', 'cloud-contacts', 'cloud-gallery', 'cloud-mail', 'cloud-matrix', 'cloud-tasks']);
  });
  it('every published Kotlin/Wasm build has a tile in its own group and none disappears undeclared (#2212, #2456)', () => {
    const wb = overlay.web_builds as { retired: string[] };
    const slugs = new Set(nav.apps.filter((a) => a.wasm && !wb.retired.includes(a.id)).map((a) => a.id));
    const read = (p: string) => JSON.parse(readFileSync(join(root, p), 'utf8'));
    const before = read('scripts/fixtures/wasm-builds-before-2456.json').ids as string[];
    const declared = new Map((read('data/parity-declared-drops.json').wasm_builds as { id: string; reason: string }[]).map((d) => [d.id, d.reason]));
    expect(before.length).toBe(41);
    const lost = (published: Set<string>, drops = declared) => before.filter((id) => !published.has(id) && !/#\d+/.test(drops.get(id) ?? ''));
    expect(lost(slugs), 'published before, gone and not declared').toEqual([]);
    expect(lost(new Set([...slugs].filter((id) => id !== 'c3-morpheus')), new Map([...declared].filter(([id]) => id !== 'c3-morpheus'))), 'mutant: an undeclared loss is seen').toEqual(['c3-morpheus']);
    expect([...declared.keys()].filter((id) => !before.includes(id)), 'a declared drop that was never published').toEqual([]);
    const cloud = (nav.superapp.sections.find((x) => x.id === 'cloud') as unknown as { tile_groups: { tiles: { id?: string; icon?: string }[] }[] }).tile_groups;
    const cloudTxt = JSON.stringify(cloud);
    const cloudTiles = cloud.flatMap((g) => g.tiles);
    for (const id of slugs) {
      expect(cloudTxt, `${id} reachable from its own tile`).toContain(`extapp:${id}`);
      expect((nav.apps.find((a) => a.id === id) as unknown as { icon?: string })?.icon ?? cloudTiles.find((t) => t.id === id)?.icon, `${id} has a real icon`).toBeTruthy();
    }
  });
  it('#2212 P5 every published wasm build has a sha and a date, the tile carries them and the merge dropped no field', () => {
    const wb = overlay.web_builds as { retired: string[] };
    const slugs = [...new Set(nav.apps.filter((a) => a.wasm && !wb.retired.includes(a.id)).map((a) => a.id))];
    const builds = (JSON.parse(readFileSync(join(root, 'WebApps-Wasm/wasm-builds.json'), 'utf8')) as { builds: Record<string, { sha: string | null; date: string | null }> }).builds;
    // an app that declares a wasm before its first ship has no entry (and no tile); every entry is a declared app with a complete build
    const published = Object.keys(builds);
    expect(published.length).toBeGreaterThan(0);
    expect(published.filter((s) => !slugs.includes(s))).toEqual([]);
    for (const s of published) { expect(builds[s].sha, `${s} sha`).toMatch(/^[0-9a-f]{8}$/); expect(builds[s].date, `${s} date`).toBeTruthy(); }
    const src = readFileSync(join(root, 'WebApps-Static/cloudy-webapps/src/lib/server/nav.ts'), 'utf8');
    // field parity: the wasm tile is the Cloud > Apps tile itself (every field spread), plus href/external/badge/build only
    expect(src).toContain("{ ...t, href: `${WASM_BASE}/${w}/`, external: true, grey: false, badge: 'wasm', build:");
    const tiles = readFileSync(join(root, 'packages/cloudy-ui/src/shell/Tiles.svelte'), 'utf8');
    for (const f of ['data-build-sha={t.build?.sha}', 'data-build-date={t.build?.date}', 'data-testid="wasm-badge"', '{t.badge}']) expect(tiles, f).toContain(f);
    expect(readFileSync(join(root, '.github/workflows/regenerate.yml'), 'utf8')).toMatch(/cron: '\d+,\d+ \* \* \* \*'/);
  });
});
