import { error } from '@sveltejs/kit';
import { base } from '$app/paths';
import type { EntryGenerator } from './$types';
import { ENTRY_PATHS, superappView, shellData } from '$lib/server/nav';

// #2456 the only page this site still draws: Cloud > WebApps (the APK embeds it). Every other published URL redirects (scripts/gen-redirects.mjs).
export const entries: EntryGenerator = () => ENTRY_PATHS.map((p) => ({ path: p.replace(/\/$/, '') }));

export const load = ({ params }) => {
  // the rest param keeps the URL's trailing slash, so the prerender asks for `<route>//`: compare the normalised path
  const path = params.path ? params.path.replace(/\/*$/, '/') : '';
  const view = superappView(base, path);
  if (!view) error(404, `No page ${path}`);
  return { view, shell: shellData(base) };
};
