import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { BASE, cloudGroups } from './helpers';

// Port of a_Portals/cloud-superapp/test/embed.spec.mjs: the APK opens /cloud-webapps/?embed=1 with the UA marker
// " CloudSuperApp-Embed/1" (aa_cloud-superapp test-cloud-webapps-tab.sh T6, WebAppsEmbedTest).
const chrome = (page: import('@playwright/test').Page) => page.evaluate(() => {
  const vis = (sel: string) => { const e = document.querySelector(sel); if (!e) return false; const cs = getComputedStyle(e); const b = e.getBoundingClientRect(); return cs.display !== 'none' && cs.visibility !== 'hidden' && b.width > 0 && b.height > 0; };
  const c = document.querySelector('.content')?.getBoundingClientRect();
  return { embed: document.documentElement.classList.contains('embed'), topBar: vis('.status-strip') || vis('.app-top-bar'), bottomNav: vis('.bottom-nav'), contentTop: c ? Math.round(c.top) : -1 };
});

for (const path of ['/cloud/', '/cloud-c3/']) {
  test(`default ${path}: full chrome`, async ({ page }) => {
    await page.goto(`${BASE}${path}`);
    const r = await chrome(page);
    expect(r.embed).toBe(false);
    expect(r.topBar).toBe(true);
    if (path === '/cloud/') expect(r.bottomNav).toBe(true);
  });
}
for (const path of ['/cloud/', '/cloud-c3/', '/']) {
  test(`?embed=1 ${path}: chrome hidden, content at the top`, async ({ page }) => {
    await page.goto(`${BASE}${path}?embed=1`);
    const r = await chrome(page);
    expect(r).toMatchObject({ embed: true, topBar: false, bottomNav: false });
    expect(r.contentTop).toBeLessThanOrEqual(0);
  });
  test(`UA marker ${path}: chrome hidden`, async ({ browser }) => {
    const ctx = await browser.newContext({ userAgent: 'Mozilla/5.0 (Linux; Android 16) Chrome/140 CloudSuperApp-Embed/1' });
    const page = await ctx.newPage();
    await page.goto(`${BASE}${path}`);
    expect(await chrome(page)).toMatchObject({ embed: true, topBar: false, bottomNav: false });
    await ctx.close();
  });
}
test('?embed=1 home is the Cloud > Apps grid, and the flag survives a tile click', async ({ page }) => {
  await page.goto(`${BASE}/?embed=1`);
  await expect(page.locator(`.embed-apps [data-group="${cloudGroups[0].title}"]`)).toBeVisible();
  await expect(page.getByTestId('home-cube')).toBeHidden();
  // the first tile that stays inside this site (Navigation now lives in the desktop site, a mesh container opens a new tab)
  await page.locator(`.embed-apps a.tile[href^="${BASE}/"]:not([target="_blank"])`).first().click();
  await page.waitForLoadState('load');
  expect(await page.evaluate(() => document.documentElement.classList.contains('embed'))).toBe(true);
});

// #1958 parity on the drawn page: every group and every tile Cloud > App declares is drawn, in order, then the Actions row.
test('?embed=1 home draws every declared group and tile in order, then Actions', async ({ page }) => {
  await page.goto(`${BASE}/?embed=1`);
  const drawn = await page.locator('.embed-apps [data-group]').evaluateAll((els) => els.map((e) => ({ title: e.getAttribute('data-group'), tiles: [...e.querySelectorAll('.tile__label')].map((l) => l.textContent?.trim()) })));
  expect(drawn.map((g) => g.title)).toEqual([...cloudGroups.map((g) => g.title), 'Actions']);
  cloudGroups.forEach((g, i) => expect(drawn[i].tiles).toEqual(g.tiles.filter((t) => !t.separator).map((t) => t.label)));
});

// #1958b the App page's search bar, All Apps and Smart Folders are on the site (embed and standalone draw the same grid).
test('?embed=1 home has the search bar (filters), All Apps and Smart Folders', async ({ page }) => {
  await page.goto(`${BASE}/?embed=1`);
  await expect(page.locator('.embed-apps [data-testid="app-search"]')).toBeVisible();
  await expect(page.locator('.embed-apps [data-testid="all-apps"] [data-app]').first()).toBeVisible();
  await expect(page.locator('.embed-apps [data-testid="smart-folders"]')).toContainText('Recently Used');
  await expect(page.locator('.embed-apps [data-testid="recent-empty"]')).toBeVisible();
  await page.locator('.embed-apps [data-testid="app-search"]').fill('zzzz-no-such-app');
  await expect(page.locator('.embed-apps [data-group]')).toHaveCount(0);
});

// #2148 (owner order 2026-12-17): Cloud > WebApps and Phone > WebApps are EMBEDDED WEBPAGES in the SuperApp. In the embed layout neither route may draw the
// site's own tab rows (Apps | WebApps | Configs, and sub tabs) or the "Live on the device" placeholder; the body is the icon page.
const NAVJ = JSON.parse(readFileSync('packages/cloudy-ui/nav/nav.json', 'utf8'));
const WB = JSON.parse(readFileSync('packages/cloudy-ui/nav/nav-overlay.json', 'utf8')).web_builds as { published_extra: string[]; retired: string[] };
// the PUBLISHED builds: nav.json wasm minus retired apps (no page), plus the retired-kind builds still live (nav-overlay.json web_builds)
const WASM = [...NAVJ.apps.filter((a: { id: string; wasm?: string }) => a.wasm && !WB.retired.includes(a.id)).map((a: { wasm: string }) => ({ wasm: a.wasm })), ...WB.published_extra.map((id) => ({ wasm: id }))] as { wasm: string }[];
const PHONE = JSON.parse(readFileSync('WebApps-Static/cloudy-webapps/src/apps/phone-apps/phone-apps.json', 'utf8')).groups.flatMap((g: { tiles: { id: string }[] }) => g.tiles) as { id: string; url: string | null }[];
for (const route of ['/cloud/webapps/', '/phone/webapps/']) {
  test(`?embed=1 ${route}: no tab row, no sub tab row, no placeholder, only the icon page`, async ({ page }) => {
    await page.goto(`${BASE}${route}?embed=1`);
    expect(await page.evaluate(() => document.documentElement.classList.contains('embed'))).toBe(true);
    await expect(page.getByTestId('page-tabs')).toBeHidden();
    await expect(page.getByTestId('page-tabs-sub')).toBeHidden();
    await expect(page.locator('.empty')).toHaveCount(0);
    await expect(page.getByText('Live on the device')).toHaveCount(0);
    await expect(page.locator('[data-tile]').first()).toBeVisible();
  });
  test(`default ${route}: the site's own tab row is still drawn outside the embed`, async ({ page }) => {
    await page.goto(`${BASE}${route}`);
    await expect(page.getByTestId('page-tabs')).toBeVisible();
  });
}
const PARITY = JSON.parse(readFileSync('scripts/fixtures/webapps-parity-be29f1ca.json', 'utf8')) as { groups: { title: string; tiles: string[] }[]; actions: string[]; retired: Record<string, string> };
const PUBLISHED = new Set(WASM.map((a) => a.wasm));   // slug = app id
type NavTile = { id?: string; label: string; target?: string; separator?: boolean };
const CLOUD = (NAVJ.superapp.sections.find((x: { id: string }) => x.id === 'cloud').tile_groups as { title: string; tiles: NavTile[] }[]);
test('?embed=1 cloud/webapps: every group and tile of the page before be29f1cab (except retired) stays; a tile of an app WITH a published Wasm build is live, one WITHOUT is grey and inert, none is hidden; page-tabs hidden', async ({ page }) => {
  await page.goto(`${BASE}/cloud/webapps/?embed=1`);
  await expect(page.getByTestId('page-tabs')).toBeHidden();
  await expect(page.locator('[data-tile]').first()).toBeVisible();
  const text = await page.locator('main, body').first().innerText();
  for (const g of PARITY.groups) {
    expect(text, `group ${g.title}`).toContain(g.title);
    // #2209 the Setup group became Setup Device + Setup C3: Profile (an alias of Account) and About (the Configs page) are declared drops in data/parity-declared-drops.json; C3 reads Cloud C3 (hasText still matches)
    for (const t of g.tiles) if (!(t in PARITY.retired) && !(g.title === 'Setup' && (t === 'Profile' || t === 'About'))) await expect(page.locator('[data-tile]', { hasText: t }).first(), `${g.title} > ${t}`).toBeVisible();
  }
  for (const a of PARITY.actions) await expect(page.locator('[data-tile]', { hasText: a }).first(), `action ${a}`).toBeVisible();
  let live = 0, grey = 0;
  for (const g of CLOUD) for (const t of g.tiles) {
    if (t.separator || t.label === '|') continue;
    const m = /^extapp:([^#]+)/.exec(t.target ?? '');
    if (!m || t.label in PARITY.retired || m[1] === 'cloud-account') continue;
    const tile = page.locator(`[data-tile="${t.id ?? t.label}"]`).first();
    await expect(tile, `${g.title} > ${t.label} is not hidden`).toBeVisible();
    if (PUBLISHED.has(m[1])) { live++; await expect(tile, `${t.label} live`).toHaveAttribute('href', `https://diegonmarcos.github.io/cloud-web/apps/${m[1]}/`); }
    else { grey++; await expect(tile, `${t.label} grey`).toHaveAttribute('aria-disabled', 'true'); await expect(tile, `${t.label} inert`).not.toHaveAttribute('href', /.+/); }
  }
  expect(live).toBeGreaterThan(10);
  expect(grey).toBe(0);   // #2275 every app tile of Cloud > Apps has a published web build now; an unbuilt one must be declared here
  const hrefs = await page.locator('[data-tile]').evaluateAll((els) => els.map((e) => (e as HTMLAnchorElement).getAttribute('href')));
  for (const a of WASM) expect(hrefs).toContain(`https://diegonmarcos.github.io/cloud-web/apps/${a.wasm}/`);
  expect(hrefs.some((h) => h?.includes('cloud-account'))).toBe(false);
  expect(text).not.toContain('Kotlin/Wasm pages');   // #2212 merged into the tiles (wasm badge)
  for (const a of WASM) await expect(page.locator(`[data-tile][href="https://diegonmarcos.github.io/cloud-web/apps/${a.wasm}/"] [data-testid="wasm-badge"]`).first(), `${a.wasm} badge`).toBeVisible();
  // a tile with no web target is always GREY: grey class, aria-disabled and the "No web version" title (owner rule), icon kept
  const notGrey = await page.locator('[data-tile]:not([href])').evaluateAll((els) => els.filter((e) => !e.classList.contains('grey') || e.getAttribute('aria-disabled') !== 'true' || e.getAttribute('title') !== 'No web version').map((e) => e.getAttribute('data-tile')));
  expect(notGrey, 'href-less tiles that are not grey').toEqual([]);
  const noIcon = await page.locator('[data-tile]').evaluateAll((els) => els.filter((e) => !e.querySelector('.glyph svg, .glyph img')).map((e) => e.getAttribute('data-tile')));   // per tile (a mesh badge adds a second svg)
  expect(noIcon, 'tiles without a real icon').toEqual([]);
});
test('?embed=1 phone/webapps draws every phone app, no sub page, a tile per app', async ({ page }) => {
  await page.goto(`${BASE}/phone/webapps/?embed=1`);
  await expect(page.locator('[data-tile]')).toHaveCount(PHONE.length);
  await expect(page.locator('[data-tile][aria-disabled="true"]')).toHaveCount(PHONE.filter((t) => !t.url).length);
});
