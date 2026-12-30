// #2456 the hand-made app pages are deleted. Where each of their published URLs goes (rules and reasons: data/retired-pages.json): the app's
// generated wasm page when nav.json declares one, else its entry in the store (the release the Cloud Store installs from). Shared by
// gen-redirects.mjs (Pages deploy), test-old-urls.mjs, test-url-parity.mjs and test-routes.mjs.
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (p) => JSON.parse(readFileSync(join(root, p), 'utf8'));
export const RETIRED = read('data/retired-pages.json');
export const { listing: LISTING, store: STORE } = RETIRED;
// an app publishes wasm when nav.json declares a slug AND that build is in the release (wasm-builds.json): nothing to hand-edit when one ships
const BUILDS = read('WebApps-Wasm/wasm-builds.json').builds;
export const WASM = new Map(read('packages/cloudy-ui/nav/nav.json').apps.filter((a) => a.wasm && BUILDS[a.wasm]).map((a) => [a.id, a.wasm]));

/** The page of an app that no longer has a hand-made one. */
export const appTarget = (app) => RETIRED.moved_apps[app] ?? (WASM.has(app) ? `/cloud-web/apps/${WASM.get(app)}/` : `${STORE}#${app}`);

/** A URL (or a redirect target) on a deleted site -> where it goes now; null = not one of the deleted sites. */
export function retiredTarget(url) {
  const site = RETIRED.sites.find((s) => url.startsWith(s.prefix));
  if (!site) return null;
  if (site.app) return appTarget(site.app);
  const rest = url.slice(site.prefix.length);
  const first = rest.split('/')[0];
  if (RETIRED.to_listing.includes(rest.replace(/(index\.html|__data\.json)$/, '')) || rest.startsWith('cloud/webapps/')) return LISTING;
  return appTarget(WASM.has(first) || new RegExp(RETIRED.app_segment).test(first) ? first : 'cloud-superapp');
}
