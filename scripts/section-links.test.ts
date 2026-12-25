// #2439: every section of a page declared in nav-overlay.json section_links keeps its own deep link (cloudy-h-webapps-desk
// hangs suite apps on them).
import { describe, expect, it } from 'vitest';
import nav from '../packages/cloudy-ui/nav/nav.json';
import routes from '../packages/cloudy-ui/nav/routes.json';

describe('section deep links', () => {
  it('Cloud Me Health: one link per section, rendering the Health page', () => {
    const of = 'cloud-me/pers/trk-health/';
    const details = nav.apps.find((a) => a.id === 'cloud-me')!.sections.find((s) => s.id === 'pers') as { details?: { id: string; label: string; tab: string }[] };
    const sections = details.details!.filter((d) => d.tab === 'trk-health');
    expect(sections.length).toBeGreaterThan(0);
    const links = (routes.routes as { path: string; of?: string; label?: string }[]).filter((r) => r.of === of);
    for (const d of sections) expect(links.find((r) => r.path.endsWith(`/${d.id}/`))?.label, d.id).toBe(d.label);
    // the new paths and the ones the page had under the removed Trackers container
    for (const p of [of, 'cloud-me/pers/trackers-top/trk-health/']) expect(links.map((r) => r.path)).toContain(`${p}plan/culinary/`);
    for (const d of sections) expect(links.filter((r) => r.path.endsWith(`/${d.id}/`)).length, d.id).toBe(2);
  });
});
