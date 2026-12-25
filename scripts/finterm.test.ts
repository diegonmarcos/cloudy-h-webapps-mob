import { describe, expect, it } from 'vitest';
import { execFileSync, spawnSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
// @ts-expect-error plain .mjs generator
import { buildFinterm, slugOf } from './gen-finterm.mjs';

// #1342: the web FinTerm declarations are GENERATED from the Android app's data (gen-finterm.mjs, `--check` in CI), never retyped.
const root = join(__dirname, '..');
const J = (p: string) => JSON.parse(readFileSync(join(root, p), 'utf8'));
const fin = J('packages/cloudy-ui/nav/finterm.json');

const ANDROID = {
  sources: { sources: [
    { id: 'cloud_fincept', name: 'Cloud', priority: 0, primary: true, endpoint: '', fleet_endpoint: 'fin-api', paths: { health: '/health', peek: '/p/{topic}' }, auth: { type: 'none', note: 'x' }, feeds: [{ tab: 'fi', entries: ['*'] }], _doc: 'prose' },
    { id: 'fred', name: 'FRED', priority: 10, endpoint: 'https://f.test/g.csv', auth: { type: 'none' }, connector: 'fred_series', feeds: [{ tab: 'fi', entries: ['Yield Curves'] }] },
  ] },
  dashboards: { _doc: 'x', dashboards: [{ id: 'yield_curves', entry: 'Yield Curves', tab: 'fi', panels: [{ id: 'ust', title: 'UST', source: 'fred', view: 'curve' }] }] },
  build: { ui: { bottom_nav: ['cb', 'fi', 'eq', 'nw', 'pm', 'hg', 'my-pm'], stacks: {
    cb: [], fi: [{ kind: 'dashboard', title: 'Yield Curves', subtitle: 'Sub', dashboard: 'yield_curves' }], eq: [], hg: [], nw: [], pm: [{ kind: 'section_title', title: 'T' }] } } },
  services: { services: [{ slug: 'fin-api', mesh: 'fin-api.mesh.example.test' }] },
  appId: 'the-app',
};
const clone = () => JSON.parse(JSON.stringify(ANDROID));

describe('gen-finterm (pure)', () => {
  it('maps every stack entry to its dashboard, derives the mesh base from the containers declaration, strips _doc prose', () => {
    const o = buildFinterm(ANDROID);
    expect(o.mesh).toEqual({ 'fin-api': 'https://fin-api.mesh.example.test' });
    expect(o.dashboards[0]).toMatchObject({ id: 'yield_curves', slug: 'yield-curves', subtitle: 'Sub', tab: 'fi' });
    expect(JSON.stringify(o)).not.toContain('prose');
    expect(o.app_id).toBe('the-app');
  });
  it('#1478 a pm_table entry needs its table in data/pm.json and is emitted with it', () => {
    const a = clone(); a.build.ui.stacks.pm = [{ kind: 'pm_table', title: 'Vol', subtitle: 's', page: 'pm-vol', table: 'vol' }];
    expect(() => buildFinterm(a)).toThrow(/no table vol/);
    const o = buildFinterm({ ...a, pm: { _doc: 'prose', vol: { columns: ['A'] } } });
    expect(o.stacks.pm[0]).toMatchObject({ kind: 'pm_table', page: 'pm-vol', table: 'vol' });
    expect(o.pm).toEqual({ vol: { columns: ['A'] } });
  });
  it('embeds exactly the declared data files a panel reads through an asset: source, and fails loudly on a missing one (#1351)', () => {
    const a = clone();
    a.sources.sources.push({ id: 'cb', name: 'CB', priority: 10, endpoint: 'asset:', auth: { type: 'none' }, connector: 'declared_events', feeds: [{ tab: 'fi', entries: ['Yield Curves'] }] });
    a.dashboards.dashboards[0].panels.push({ id: 'm', title: 'M', source: 'cb', view: 'calendar', derive: 'events', fetch: { provider: 'declared_events', path: 'banks.json' } });
    expect(() => buildFinterm(a)).toThrow(/declared data file banks.json/);
    const o = buildFinterm({ ...a, declared: { 'banks.json': { _doc: 'prose', banks: [] }, 'other.json': {} } });
    expect(o.declared).toEqual({ 'banks.json': { banks: [] } });
  });
  it('carries the per-source cors flag through (false = a browser cannot read it), and leaves it out when undeclared', () => {
    const a = clone(); a.sources.sources[1].cors = false;
    const o = buildFinterm(a);
    expect(o.sources.find((s: { id: string }) => s.id === 'fred').cors).toBe(false);
    expect('cors' in o.sources.find((s: { id: string }) => s.id === 'cloud_fincept')).toBe(false);
  });
  it('fails loudly on a contradiction: unknown dashboard, entry/tab mismatch, unmapped dashboard, unknown source, undeclared container', () => {
    let a = clone(); a.build.ui.stacks.fi[0].dashboard = 'nope'; expect(() => buildFinterm(a)).toThrow(/no dashboard nope/);
    a = clone(); a.build.ui.stacks.fi[0].title = 'Other'; expect(() => buildFinterm(a)).toThrow(/ui.stacks says/);
    a = clone(); a.dashboards.dashboards.push({ id: 'extra', entry: 'E', tab: 'eq', panels: [] }); expect(() => buildFinterm(a)).toThrow(/maps 1/);
    a = clone(); a.dashboards.dashboards[0].panels[0].source = 'ghost'; expect(() => buildFinterm(a)).toThrow(/unknown source ghost/);
    a = clone(); a.services.services = []; expect(() => buildFinterm(a)).toThrow(/not declared in cloudy-u-containers/);
  });
  it('fails when a PM portfolio has no market, no tier, or a tier its market and equity share do not take (#1462)', () => {
    const a = clone();
    a.dashboards.pm_risk_tabs = { tabs: [{ id: 'all', label: 'All' }, { id: 'dm_low', label: 'DM Low', header: 'DM Low risk', market: 'DM', equity_max: 30 },
      { id: 'dm_mid', label: 'DM Mid', header: 'DM Middle risk', market: 'DM', equity_max: 100 }, { id: 'em', label: 'EM', header: 'EM risk', market: 'EM', equity_max: 100 }] };
    a.dashboards.dashboards.push({ id: 'p1', entry: 'P1', tab: 'pm', market: 'DM', equity_pct: 40, em_pct: 0, risk: 'dm_mid', panels: [] });
    a.build.ui.stacks.pm.push({ kind: 'dashboard', title: 'P1', subtitle: 's', dashboard: 'p1' });
    const ok = buildFinterm(a);
    expect(ok.risk_tabs.map((t: { id: string }) => t.id)).toEqual(['all', 'dm_low', 'dm_mid', 'em']);
    const bad = (f: (d: Record<string, unknown>) => void, re: RegExp) => { const b = JSON.parse(JSON.stringify(a)); f(b.dashboards.dashboards[1]); expect(() => buildFinterm(b)).toThrow(re); };
    bad((d) => { delete d.market; }, /no market/);
    bad((d) => { delete d.risk; }, /no risk tier/);
    bad((d) => { d.risk = 'dm_low'; }, /does not follow its market DM and equity share 40/);
    bad((d) => { d.market = 'EM'; }, /does not follow its market EM/);
  });
  it('slug: lower-case, underscores to dashes', () => { expect(slugOf('mp_70_30_DM_EM')).toBe('mp-70-30-dm-em'); });
});

// #1399 the one-row sub-page nav, each tab's Homepage (Home first, a card per dashboard) and the removed Market Monitor's redirect
describe('FinTerm nav: Homepages, one row, Market Monitor redirect (#1399)', () => {
  const withNav = () => {
    const a = clone();
    a.build.ui.nav_ui = { mode: 'classic' };
    a.build.ui.sections = ['cb', 'fi', 'eq', 'nw', 'pm', 'hg'].map((id) => ({ id, nav_mode: 'horizontal_one_row', pages: [{ id: `${id}-home`, label: 'Home', icon: 'home' }, ...(id === 'fi' ? [{ id: 'yield-curves', label: 'Yield Curves', icon: 'timeline' }] : [])] }));
    a.build.ui.redirects = [{ from: 'market_monitor', tab: 'fi', to: 'home' }];
    return a;
  };
  it('a tab Homepage lists every dashboard of the tab with its icon and description, and the removed page redirects to it', () => {
    const o = buildFinterm(withNav());
    expect(o.homes.fi).toEqual([{ slug: 'yield-curves', title: 'Yield Curves', icon: 'timeline', subtitle: 'Sub' }]);
    expect(o.redirects).toEqual([{ slug: 'market-monitor', tab: 'fi', to: 'fi-home' }]);
  });
  it('fails on: a tab that does not open on Home, a missing sub-page, more than one row, the clean chrome, a redirect to a live page', () => {
    let a = withNav(); a.build.ui.sections[1].pages.shift(); expect(() => buildFinterm(a)).toThrow(/first sub-page is not home/);
    a = withNav(); a.build.ui.sections[1].pages.pop(); expect(() => buildFinterm(a)).toThrow(/Homepage pages/);
    a = withNav(); a.build.ui.sections[2].nav_mode = 'horizontal_two_rows'; expect(() => buildFinterm(a)).toThrow(/not one row/);
    a = withNav(); a.build.ui.nav_ui.mode = 'clean'; expect(() => buildFinterm(a)).toThrow(/only classic/);
    a = withNav(); a.build.ui.redirects[0].from = 'yield_curves'; expect(() => buildFinterm(a)).toThrow(/still exists/);
  });
  it('#1539 a redirect may land on a sub-page of its tab (the CM / PM Commodities links open EQ Commodity prices); an unknown page fails; app-only pages are listed', () => {
    const a = withNav();
    a.build.ui.stacks.eq = [{ kind: 'quote_board', title: 'Commodity Prices', subtitle: 's', page: 'commodity-prices', view: 'commodities' }];
    a.build.ui.sections.find((s: { id: string }) => s.id === 'eq').pages.push({ id: 'commodity-prices', label: 'Commodity Prices', icon: 'inventory_2' });
    a.build.ui.redirects = [{ from: 'cm', tab: 'eq', to: 'commodity-prices' }];
    const o = buildFinterm(a);
    expect(o.redirects).toEqual([{ slug: 'cm', tab: 'eq', to: 'commodity-prices' }]);
    expect(o.stacks.eq[0]).toMatchObject({ kind: 'quote_board', page: 'commodity-prices', view: 'commodities' });
    expect(o.homes.eq).toEqual([{ slug: 'commodity-prices', title: 'Commodity Prices', icon: 'inventory_2', subtitle: 's' }]);
    a.build.ui.redirects[0].to = 'no-such-page';
    expect(() => buildFinterm(a)).toThrow(/Homepage or one of its sub-pages/);
  });
  it('#1786 the PM Index (home_grid) is an app-only sub-page and the home_page pointer is ignored', () => {
    const a = withNav();
    a.build.ui.stacks.eq = [{ kind: 'home_page', home: 'eq-index', title: 'Home', subtitle: 'h' }, { kind: 'home_grid', title: 'Index', subtitle: 'cards', page: 'eq-index' }];
    a.build.ui.sections.find((s: { id: string }) => s.id === 'eq').pages.push({ id: 'eq-index', label: 'Index', icon: 'apps' });
    const o = buildFinterm(a);
    expect(o.stacks.eq).toHaveLength(1);
    expect(o.stacks.eq[0]).toMatchObject({ kind: 'home_grid', page: 'eq-index' });
    expect(o.homes.eq).toEqual([{ slug: 'eq-index', title: 'Index', icon: 'apps', subtitle: 'cards' }]);
  });
  it('the committed declarations: every tab opens on Home listing all its dashboards; Market Monitor is gone and redirected', () => {
    for (const tab of fin.tabs) {
      const dash = fin.stacks[tab].filter((e: { kind: string; detail?: boolean }) => e.kind === 'pm_table' || e.kind === 'cb_table' || ['quote_board', 'futures_board', 'hedge_calc', 'perf_portfolio', 'home_grid'].includes(e.kind) || (e.kind === 'dashboard' && !e.detail)).map((e: { dashboard: string; page?: string }) => e.page ?? slugOf(e.dashboard));
      expect(fin.homes[tab].map((c: { slug: string }) => c.slug), tab).toEqual(dash);
      for (const c of fin.homes[tab]) expect(c.icon && c.title && c.subtitle, `${tab}/${c.slug}`).toBeTruthy();
    }
    expect(fin.dashboards.some((d: { id: string }) => d.id === 'market_monitor')).toBe(false);
    expect(fin.redirects).toContainEqual({ slug: 'market-monitor', tab: 'fi', to: 'fi-home' });
  });
});

describe('gen-finterm --check (the CI drift guard)', () => {
  const sandbox = () => {
    const t = mkdtempSync(join(tmpdir(), 'finterm-'));
    const android = join(t, 'android/ad_Capital-Test'); const site = join(t, 'site');
    mkdirSync(join(android, 'data'), { recursive: true }); mkdirSync(join(site, 'packages/cloudy-ui/nav'), { recursive: true }); mkdirSync(join(site, 'scripts'), { recursive: true });
    const put = (f: string, v: unknown) => writeFileSync(f, JSON.stringify(v));
    put(join(android, 'data/sources.json'), ANDROID.sources); put(join(android, 'data/dashboards.json'), ANDROID.dashboards); put(join(android, 'build.json'), ANDROID.build);
    put(join(site, 'packages/cloudy-ui/nav/nav.json'), { apps: [{ id: 'the-app', dir: 'ad_Capital-Test' }] }); put(join(site, 'scripts/fallback-services.json'), ANDROID.services);
    return { t, android: join(t, 'android'), site, file: join(site, 'packages/cloudy-ui/nav/finterm.json') };
  };
  const run = (s: ReturnType<typeof sandbox>, ...extra: string[]) => spawnSync('node', [join(root, 'scripts/gen-finterm.mjs'), '--android', s.android, '--root', s.site, ...extra], { encoding: 'utf8' });
  it('passes right after a generation, fails when the committed file is edited, fails when the Android data moves', () => {
    const s = sandbox();
    expect(run(s).status).toBe(0);
    expect(run(s, '--check').status).toBe(0);
    writeFileSync(s.file, readFileSync(s.file, 'utf8').replace('"Sub"', '"Hand edited"'));
    expect(run(s, '--check').status).toBe(1);
    expect(run(s).status).toBe(0);
    const b = JSON.parse(readFileSync(join(s.android, 'ad_Capital-Test/data/dashboards.json'), 'utf8'));
    b.dashboards[0].panels[0].title = 'Changed upstream';
    writeFileSync(join(s.android, 'ad_Capital-Test/data/dashboards.json'), JSON.stringify(b));
    expect(run(s, '--check').status).toBe(1);
  });
});

describe('the committed web FinTerm declarations', () => {
  it('34 dashboards: CB 8, EQ 6, HG 3, NW 3, PM 14, FI none (the APK entries; #1756 the eight bond dashboards moved from FI to CB and FI holds only app-only perf_portfolio pages; #1539 the Commodities dashboard moved from EX to EQ; #1399 FI Market Monitor removed; #1447 PM A1, B1, C1, D1, D0; #1478 A2 dropped; #1612 EQ DM US / EM / Quotes merged into World Indices Equity, Equity Quote and Watchlist), each with at least one panel', () => {
    const by = (t: string) => fin.dashboards.filter((d: { tab: string }) => d.tab === t).length;
    // the launcher moved the Commodities dashboard from EQ to HG (EQ 5, HG 4); nothing was removed
    expect([by('fi'), by('eq'), by('hg'), by('nw'), by('pm'), by('cb')]).toEqual([0, 5, 4, 3, 14, 8]);
    expect(fin.dashboards).toHaveLength(34);
    for (const d of fin.dashboards) expect(d.panels.length, d.id).toBeGreaterThan(0);
  });
  it('every panel is a live fetch, a dashed placeholder or a static allocation; every source named exists', () => {
    const ids = new Set(fin.sources.map((s: { id: string }) => s.id));
    for (const d of fin.dashboards) for (const p of d.panels) {
      expect(Number(Boolean(p.fetch)) + Number(Boolean(p.placeholder)) + Number(p.view === 'alloc'), `${d.id}/${p.id}`).toBe(1);
      expect(ids.has(p.source), `${d.id}/${p.id}`).toBe(true);
    }
  });
  it('the mesh base is derived from the cloudy-u-containers declaration, never a public host', () => {
    const svc = J('scripts/fallback-services.json').services.find((s: { slug: string }) => s.slug === 'capital-stack-finterm-api');
    expect(fin.mesh['capital-stack-finterm-api']).toBe(`https://${svc.mesh}`);
    expect(svc.hosts).not.toContain(new URL(fin.mesh['capital-stack-finterm-api']).host);
  });
  it('the Backend (mesh) link is derived too: lock badge data, no typed url in the mapping', () => {
    const map = J('data/app-links.json').links.find((l: { id: string }) => l.id === fin.app_id);
    expect(map.kind).toBe('webapp');
    expect(map.backend.href).toBeUndefined(); expect(map.backend.url).toBeUndefined();
    const l = J('packages/cloudy-ui/nav/app-links.json').links.find((x: { id: string }) => x.id === fin.app_id);
    expect(l.kind).toBe('webapp');
    expect(l.href).toBe(`/cloud-webapps/${fin.app_id}/`);
    expect(l.backend).toMatchObject({ label: 'Backend (mesh)', mesh: true, href: `${fin.mesh['capital-stack-finterm-api']}/api/v1/info` });
    expect(l.alias_ids).toBeUndefined();
    expect(J('data/app-links.json').links.find((x: { id: string }) => x.id === fin.app_id).alias_ids).toContain('capital-finterm');
  });
});

describe('no hand-typed URLs in the web terminal code', () => {
  const walk = (d: string): string[] => readdirSync(d).flatMap((n) => { const p = join(d, n); return statSync(p).isDirectory() ? walk(p) : [p]; });
  const files = [
    ...walk(join(root, 'packages/cloudy-ui/src/finterm')).filter((f) => /\.(ts|svelte)$/.test(f) && !/\.test\./.test(f)),
    ...walk(join(root, 'WebApps-Static/cloudy-webapps/src/routes/[app=fintermApp]')),
    join(root, 'WebApps-Static/cloudy-webapps/src/params/fintermApp.ts'),
  ];
  it('finds the code under test', () => { expect(files.length).toBeGreaterThanOrEqual(5); });
  it('no http(s):// or wss:// literal in code (addresses come from finterm.json: endpoint + path + params)', () => {
    for (const f of files) {
      const code = readFileSync(f, 'utf8').split('\n').filter((l) => !/^\s*(\/\/|\*|\/\*)/.test(l)).join('\n');
      expect(code, f).not.toMatch(/(https?|wss?):\/\//);
    }
  });
  it('every endpoint in the declarations is https (or wss) and every request address is endpoint + path', () => {
    // 'asset:' is a data file declared in the app (declared_events, #1351), embedded under `declared`: never fetched over the network
    const asset = new Set(fin.sources.filter((s: { endpoint: string; connector?: string }) => s.endpoint === 'asset:' && s.connector === 'declared_events').map((s: { id: string }) => s.id));
    for (const s of fin.sources) if (s.endpoint && !asset.has(s.id)) expect(s.endpoint, s.id).toMatch(/^(https|wss):\/\//);
    for (const d of fin.dashboards) for (const p of d.panels) {
      const routes = p.fetch ? [{ source: p.source, path: p.fetch.path }, ...(p.fetch.fallbacks ?? [])] : [];
      for (const r of routes) if (r.path) {
        if (asset.has(r.source)) expect(Object.keys(fin.declared ?? {}), `${d.id}/${p.id}`).toContain(r.path);
        else expect(r.path, `${d.id}/${p.id}`).toMatch(/^\//);
      }
    }
  });
});
