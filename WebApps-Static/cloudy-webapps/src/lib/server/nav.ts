// Server-side (build-time) view models. nav.json / targets.json are GENERATED from the Android build.json ui declarations;
// they are read here, at prerender, so the client only ever receives the slice a page needs (__data.json), never the files.
import wasmBuilds from '../../../../../WebApps-Wasm/wasm-builds.json';
import nav from '@cloudy/ui/nav/nav.json';
import targetsJson from '@cloudy/ui/nav/targets.json';
import routesJson from '@cloudy/ui/nav/routes.json';
import overlay from '@cloudy/ui/nav/nav-overlay.json';
import appLinks from '@cloudy/ui/nav/app-links.json';
import { drawerRows, resolveTarget, joinBase, type ShellData, type Tab, type TileGroup, type TileItem } from '@cloudy/ui';
import shellSeed from '../../apps/superapp/data/shell.json';
import statusBarJson from '@cloudy/ui/nav/status-bar.json';
import { stripChips, stripRight, stripShowsBattery, type StatusBarDecl } from '@cloudy/ui/src/shell/statusBar.ts';

type Page = { id: string; label: string; icon?: string; hidden?: boolean; action?: string; is_action?: boolean; pages?: Page[]; mirror_section?: string; mode?: string; url?: string; separator_before?: boolean; group?: string; subgroup?: string };
type Tile = { id?: string; label: string; icon?: string; target?: string; separator?: boolean; tint?: boolean };
type Section = Record<string, unknown> & { id: string; label: string; icon?: string; pages?: Page[]; tile_groups?: { title: string; tiles: Tile[] }[] };
type App = { id: string; name: string; label: string; icon: string | null; kind: string; wasm: string | null; package: string | null; default_section: string | null; bottom_nav: string[]; top_bar: Record<string, unknown> | null; nav_ui?: { mode?: string; scroll_hide?: boolean } | null; configs_ui?: string[]; sections: (Page & { background?: string })[] };

export const SA = nav.superapp as unknown as { default_section: string; bottom_nav: string[]; sections: Section[]; top_orbs?: { right?: string }; dynamic_island_action?: string; external_apps: { id: string; install_package?: string; hub_package?: string }[]; [k: string]: unknown };
export const APPS = nav.apps as unknown as App[];
export const ROUTES = routesJson.routes as { path: string; kind: string; section?: string; app?: string; page?: string[]; of?: string; label?: string }[];
const TARGETS = targetsJson.targets as Record<string, string>;
const PACKAGES: Record<string, string> = Object.fromEntries(APPS.filter((a) => a.package).map((a) => [a.package as string, a.id]));
const sectionById = new Map(SA.sections.map((s) => [s.id, s]));

export function href(base: string, target: string | undefined | null): { href: string | null; external: boolean } {
  const r = resolveTarget(target, TARGETS, PACKAGES);
  if (r.kind === 'path') return { href: joinBase(base, r.path), external: false };
  if (r.kind === 'url') return { href: r.url, external: true };
  return { href: null, external: false };
}

// #1326: every fleet app resolves to its real web service (data/app-links.json -> app-links.json, GENERATED).
export type AppLink = { id: string; kind: 'container' | 'webapp' | 'external' | 'phone-only'; href: string | null; reason: string; about?: boolean; mesh?: boolean; service?: string; entries_open_app?: boolean; backend?: { label: string; href: string; mesh: boolean; service: string } };
export const LINKS = new Map((appLinks.links as AppLink[]).map((l) => [l.id, l]));
/** The mapping entry a tile resolves through: its `extapp:<app>[#page:..]` app, else its own id (c3-bot, ai-chat). */
export function linkOf(t: Tile): AppLink | undefined {
  const m = /^extapp:([a-z0-9-]+)/.exec(t.target ?? '');
  return m ? LINKS.get(m[1]) : t.id && !t.target?.startsWith('page:') && !t.target?.startsWith('section:') ? LINKS.get(t.id) : undefined;
}
/** TileStrip input: a separator rides on the previous tile (separatorAfter). */
export function tileItems(base: string, tiles: Tile[]): TileItem[] {
  const out: TileItem[] = [];
  for (const t of tiles ?? []) {
    if (t.separator || t.label === '|') { if (out.length) out[out.length - 1].separatorAfter = true; continue; }
    const l = linkOf(t);
    if (l) {
      const id = t.id ?? t.label;
      if (l.kind === 'phone-only') out.push({ id, label: t.label, icon: t.icon ?? null, href: joinBase(base, `${l.id}/about/`), external: false, grey: true });
      else out.push({ id, label: t.label, icon: t.icon ?? null, href: l.href, external: l.kind === 'container' || l.kind === 'external', mesh: !!l.mesh });
      continue;
    }
    const h = href(base, t.target ?? t.id);
    out.push({ id: t.id ?? t.label, label: t.label, icon: t.icon ?? null, href: h.href, external: h.external });
  }
  return out;
}

/** The address of an app's Kotlin/Wasm build on the Pages site (the one the APK opens in its embedded browser). */
export const WASM_BASE = 'https://diegonmarcos.github.io/cloud-web/apps';

export function cloudGroups(base: string): TileGroup[] {
  const cloud = sectionById.get('cloud');
  const groups: TileGroup[] = (cloud?.tile_groups ?? []).map((g) => ({ title: g.title, ...((g as { glyph?: string }).glyph ? { glyph: (g as { glyph?: string }).glyph } : {}), tiles: tileItems(base, g.tiles) }));
  // GroupedTilesFragment draws the star's Actions ring (build.json circular_menu.actions) as the last row of Cloud > App
  const actions = (SA as unknown as { circular_actions?: { label: string; target: string }[] }).circular_actions ?? [];
  if (actions.length) groups.push({ title: 'Actions', tiles: actions.map((a, i) => { const h = href(base, a.target); return { id: `action-${i}`, label: a.label, icon: h.external ? 'ic_world' : 'ic_suite', href: h.href, external: h.external }; }) });
  return groups;
}

/** The Kotlin/Wasm builds PUBLISHED on Pages, app id -> slug: nav.json apps[].wasm, i.e. only the wasm generated from an app's own source (#2456). */
export const webBuilds = (): Map<string, string> => new Map(APPS.filter((a) => a.wasm && !retiredApps().includes(a.id)).map((a) => [a.id, a.wasm as string]));
const webOverlay = (overlay as unknown as { web_builds: { service_web: string[]; retired: string[] } }).web_builds;
export const retiredApps = (): string[] => webOverlay.retired;

/** Cloud > WebApps (#2456): the Cloud > Apps tiles that have a generated wasm, in their own groups with the "wasm" badge and the build's sha and date,
 *  then 'Service web', the services' own web clients. An app with neither is not listed here (it stays in Apps). */
export function webappsGroups(base: string): TileGroup[] {
  const wasm = webBuilds();
  const srcGroups = sectionById.get('cloud')?.tile_groups ?? [];
  const groups: TileGroup[] = [];
  const services: TileItem[] = [];
  // one tile per app: several Cloud > Apps tiles open pages of one app (Me - Buro, Cloud - Infra, ...) and would all open the same wasm; the first stays
  const listed = new Set<string>();
  cloudGroups(base).forEach((g, gi) => {
    const src = (srcGroups[gi]?.title === g.title ? srcGroups[gi].tiles : []).filter((t) => !(t.separator || t.label === '|'));
    const tiles = g.tiles.flatMap((t, i): TileItem[] => {
      const app = src[i] ? (linkOf(src[i])?.id ?? src[i].id ?? '') : '';   // #2212 the SuperApp tile targets app://, its id is the published slug
      if (webOverlay.service_web.includes(app)) services.push({ ...t, separatorAfter: false });
      const slug = listed.has(app) ? undefined : wasm.get(app);
      const build = slug ? (wasmBuilds.builds as Record<string, { sha: string; date: string }>)[slug] : undefined;
      const w = build ? slug : undefined;   // declared but never published: no page to link, so no tile yet
      if (w) listed.add(app);
      return w ? [{ ...t, href: `${WASM_BASE}/${w}/`, external: true, grey: false, badge: 'wasm', build: build }] : [];
    });
    if (tiles.length) groups.push({ ...g, tiles });
  });
  if (services.length) groups.push({ title: 'Service web', tiles: services });
  return groups;
}

const STATUS_BAR = statusBarJson.statusBar as unknown as StatusBarDecl;

export function shellData(base: string): ShellData {
  const seed = shellSeed as unknown as { app: { name: string; build: string; user: ShellData['app']['user'] }; statusBar: { left: { label: string; active: boolean }[]; right: { label: string; value: string }[] } };
  const left = seed.statusBar.left;
  const on = (l: string) => left.find((c) => c.label === l)?.active ?? false;
  return {
    bottom: SA.bottom_nav.map((id) => {
      const s = sectionById.get(id);
      return { id, label: s?.label ?? id, icon: (s?.icon as string) ?? 'ic_home', href: joinBase(base, id === 'home' ? '' : `${id}/`) };
    }),
    drawer: drawerRows(SA as never).map((r) => ({ ...r, href: r.target ? href(base, r.target).href : null })),
    homeHref: joinBase(base, ''),
    orbHref: href(base, SA.top_orbs?.right).href,
    islandHref: href(base, SA.dynamic_island_action).href,
    // The bar is RENDERED FROM build.json::home_status_bar (nav/status-bar.json): the elements, their cluster, order and
    // visibility are the declaration's; only the mock state (on/off, dots, values) is the replica's own.
    chips: stripChips(STATUS_BAR, {
      cellular: { on: on('5G'), dots: 4 }, wifi: { on: on('WiFi'), dots: 3 }, bluetooth: { on: on('BT'), dots: 1 },
      mesh: { on: on('WG'), dots: 0 }, kde: { on: on('KDE'), dots: 0 }, adb: { on: false, dots: -1 },
      data: { on: on('USB'), dots: -1 }, hotspot: { on: false, dots: -1 }, gps: { on: false, dots: 0 },
    }),
    right: stripRight(STATUS_BAR, Object.fromEntries(seed.statusBar.right.map((r) => [{ R: 'ram', S: 'storage', C: 'cpu' }[r.label] ?? r.label, r.value]))),
    battery: stripShowsBattery(STATUS_BAR) ? parseInt(seed.statusBar.right.find((r) => r.label === 'BAT')?.value ?? '84', 10) : 0,
    app: { name: seed.app.name, build: seed.app.build, stamp: 'web mimic · #1320', user: seed.app.user },
  };
}

/** NavDecl: a page's label defaults to its id (o.text("label", id)). */
const labelOf = (p: { id: string; label?: string }) => p.label ?? p.id;
const visible = (pages: Page[] | undefined) => (pages ?? []).filter((p) => !p.hidden);

function tabsOf(base: string, prefix: string, pages: Page[]): Tab[] {
  return visible(pages).map((p) => ({
    id: p.id,
    label: labelOf(p),
    href: p.action ? href(base, p.action).href : joinBase(base, `${prefix}${p.id}/`),
    action: !!(p.action || p.is_action),
    separatorBefore: !!p.separator_before,
  }));
}

export type Body = { groups?: TileGroup[] };
export type SuperAppView = {
  kind: 'superapp'; section: string; sectionLabel: string; atHome: boolean; backHref: string | null;
  tabs: Tab[]; tabSelected: string | null; subtabs: Tab[]; subSelected: string | null; tabHrefs: string[];
  title: string; body: Body; detail: Body | null; path: string;
};
function back(base: string, parts: string[], section: Section): string | null {
  if (parts.length <= 1) return joinBase(base, '');
  const first = visible(section.pages)[0]?.id;
  if (parts.length > 2) return joinBase(base, `${parts[0]}/${parts[1]}/`);
  return parts[1] === first ? joinBase(base, '') : joinBase(base, `${parts[0]}/${first}/`);
}

export function superappView(base: string, path: string): SuperAppView | null {
  if (!ENTRY_PATHS.includes(path)) return null;
  const parts = path.split('/').filter(Boolean);
  const section = sectionById.get(parts[0])!;
  const page = section.pages!.find((p) => p.id === parts[1])!;
  const tabs = tabsOf(base, `${section.id}/`, section.pages!);
  return {
    kind: 'superapp', section: section.id, sectionLabel: section.label, atHome: false, backHref: back(base, parts, section),
    tabs, tabSelected: page.id, subtabs: [], subSelected: null, tabHrefs: tabs.map((t) => t.href ?? ''),
    title: [page.label, section.label].join(' · '),
    // Cloud > WebApps (#2148, EMBEDDED WEBPAGE by owner order 2026-12-17: the APK shows THIS route in a WebView, never a native grid): ONLY the
    // Kotlin/Wasm web builds of the Cloud APKs, the Cloud > Apps groups and icons narrowed to those apps, no child pages, one tile per app.
    body: { groups: webappsGroups(base) }, detail: null, path,
  };
}

/** #2456 every page this site still prerenders. */
export const ENTRY_PATHS = ['cloud/webapps/'];
