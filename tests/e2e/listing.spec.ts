import { expect, test } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { BASE } from './helpers';
import { shot } from './shot';

// The one page the site still draws (#2456): Cloud > WebApps, which the APK embeds (?embed=1 or the CloudSuperApp-Embed/1 UA marker).
const NAVJ = JSON.parse(readFileSync('packages/cloudy-ui/nav/nav.json', 'utf8'));
const WB = JSON.parse(readFileSync('packages/cloudy-ui/nav/nav-overlay.json', 'utf8')).web_builds as { service_web: string[]; retired: string[] };
// only PUBLISHED generated wasm is listed: nav.json apps[].wasm with a build in wasm-builds.json, plus the services' own web clients under 'Service web'
const BUILDS = JSON.parse(readFileSync('WebApps-Wasm/wasm-builds.json', 'utf8')).builds as Record<string, unknown>;
const WASM = NAVJ.apps.filter((a: { id: string; wasm?: string }) => a.wasm && BUILDS[a.wasm] && !WB.retired.includes(a.id)) as { id: string; wasm: string }[];
const ROUTE = '/cloud/webapps/';
const embedded = (page: import('@playwright/test').Page) => page.evaluate(() => document.documentElement.classList.contains('embed'));

test('?embed=1 lists only generated wasm and Service web, every tile live, with an icon; no tab rows, no chrome', async ({ page }, info) => {
  await page.goto(`${BASE}${ROUTE}?embed=1`);
  expect(await embedded(page)).toBe(true);
  await expect(page.getByTestId('page-tabs')).toBeHidden();
  await expect(page.locator('.bottom-nav')).toBeHidden();
  await expect(page.locator('[data-tile]').first()).toBeVisible();
  await expect(page.locator('main, body').first()).toContainText('Service web');
  for (const a of WASM) await expect(page.locator(`[data-tile][href="https://diegonmarcos.github.io/cloud-web/apps/${a.wasm}/"] [data-testid="wasm-badge"]`).first(), `${a.wasm} badge`).toBeVisible();
  await expect(page.locator('[data-tile]')).toHaveCount(WASM.length + WB.service_web.length);
  await expect(page.locator('[data-tile]:not([href])')).toHaveCount(0);
  const noIcon = await page.locator('[data-tile]').evaluateAll((els) => els.filter((e) => !e.querySelector('.glyph svg, .glyph img')).map((e) => e.getAttribute('data-tile')));
  expect(noIcon, 'tiles without a real icon').toEqual([]);
  await shot(page, info, 'webapps-listing');
});

test('the APK UA marker embeds without the flag; a browser gets the tab row', async ({ browser, page }) => {
  await page.goto(`${BASE}${ROUTE}`);
  await expect(page.getByTestId('page-tabs')).toBeVisible();
  const ctx = await browser.newContext({ userAgent: 'Mozilla/5.0 (Linux; Android 16) Chrome/140 CloudSuperApp-Embed/1' });
  const apk = await ctx.newPage();
  await apk.goto(`${BASE}${ROUTE}`);
  expect(await embedded(apk)).toBe(true);
  await expect(apk.getByTestId('page-tabs')).toBeHidden();
  await ctx.close();
});

test('service fallback pages keep their URL', async ({ page }) => {
  const r = await page.goto('/cloud-webapps/stalwart/');
  expect(r?.status()).toBe(200);
  await expect(page.locator('h1')).toContainText(/stalwart/i);
});
