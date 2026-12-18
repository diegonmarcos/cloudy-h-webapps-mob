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
  it('Cloud > WebApps lists exactly the apps that have a Kotlin/Wasm build', () => {
    // #2148 follow-up: the tile set is the PUBLISHED builds (nav-overlay.json web_builds), not the build.json wasm declarations: no retired app (Cloud Account 404s), and the
    // retired-kind builds still live (Calc, C3) are listed. Every tile has a real glyph (the Cloud > Apps tile's), never the fallback.
    const wb = overlay.web_builds as { published_extra: string[]; retired: string[] };
    const slugs = new Set(nav.apps.filter((a) => a.wasm && !wb.retired.includes(a.id)).map((a) => a.id).concat(wb.published_extra));
    expect(slugs.size).toBe(17);
    expect(slugs.has('cloud-account')).toBe(false);
    for (const id of ['cloud-calc', 'cloud-c3', 'cloud-camera', 'cloud-dialer', 'cloud-nav']) expect(slugs.has(id), id).toBe(true);
    const tileIcons = new Map<string, string>();
    for (const sec of nav.superapp.sections.filter((x) => x.id === 'cloud')) for (const g of (sec as unknown as { tile_groups: { tiles: { target?: string; icon?: string }[] }[] }).tile_groups) for (const t of g.tiles) { const m = /^extapp:([^#]+)/.exec(t.target ?? ''); if (m && t.icon && !tileIcons.has(m[1])) tileIcons.set(m[1], t.icon); }
    for (const id of slugs) expect(tileIcons.get(id) ?? nav.apps.find((a) => a.id === id)?.icon, `${id} has a real icon`).toBeTruthy();
    const src = readFileSync(join(root, 'sites/cloudy-webapps/src/lib/server/nav.ts'), 'utf8');
    expect(src).toContain("page.id === 'webapps') return { groups: webappsGroups(base) }");
    expect(src).toContain('${WASM_BASE}/${w}/');
  });
});
