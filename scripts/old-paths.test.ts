import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { C3_OLD, oldUrlTarget, oldSuperAppTarget } from './lib/old-paths.mjs';
import { retiredTarget, LISTING, STORE } from './lib/retired.mjs';

describe('old URL map (#1320 M7)', () => {
  it('maps renamed sections to their new home and unknown paths to the nearest ancestor', () => {
    const routes = new Set(['', 'cloud/', 'cloud/apps/', 'boards/', 'cloud-drive/']);
    expect(oldUrlTarget('/cloud-superapp/cloud/apps/', routes)).toBe('/cloud-webapps/cloud/apps/');
    expect(oldSuperAppTarget('drive/trash/', routes)).toBe('cloud-drive/');
    expect(oldSuperAppTarget('infos/work-pm/', routes)).toBe('boards/');
    expect(oldSuperAppTarget('nowhere/at/all/', routes)).toBe('');
    expect(oldUrlTarget('/cloud/products.html', routes)).toBe('/cloudy-c3/portal/products/');
    expect(oldUrlTarget('/cloud-webapps/not-an-app/', routes)).toBeNull();
  });
  it('#2456 a URL of a deleted page goes to the app\'s generated wasm, else its store entry; Cloud > WebApps stays', () => {
    const builds = JSON.parse(readFileSync(join(__dirname, '..', 'WebApps-Wasm/wasm-builds.json'), 'utf8')).builds;
    const want = (app: string) => (builds[app] ? `/cloud-web/apps/${app}/` : `${STORE}#${app}`);
    expect(retiredTarget('/cloud-webapps/cloud-calc/calculator/calc/')).toBe(want('cloud-calc'));
    expect(retiredTarget('/cloud-desktop/cloud-mail/inbox/')).toBe(want('cloud-mail'));
    expect(retiredTarget('/cloud-webapps/config/about/')).toBe(want('cloud-superapp'));
    expect(retiredTarget('/cloudy-c3/ops/obs/')).toBe(want('cloud-c3'));
    for (const u of ['/cloud-webapps/', '/cloud-webapps/__data.json', '/cloud-desktop/', '/cloud-desktop/cloud/webapps/']) expect(retiredTarget(u), u).toBe(LISTING);
    expect(retiredTarget('/cloud-search/')).toBeNull();
  });
});
