import { describe, expect, it } from 'vitest';
// @ts-expect-error plain .mjs without types
import { wasmSlug } from './wasm-slug.mjs';

describe('which apps have a web page', () => {
  it('a wasm app appears, and so does a static_dir one', () => {
    expect(wasmSlug({ kind: 'wasm', module: ':app', portal_slug: 'cloud-calc' })).toBe('cloud-calc');
    expect(wasmSlug({ kind: 'none', static_dir: 'web', portal_slug: 'cloud-media-center' })).toBe('cloud-media-center');
  });
  it('a web.shared app is refused, whatever else it declares', () => {
    expect(wasmSlug({ kind: 'wasm', shared: true, portal_slug: 'cloud-calc' })).toBeNull();
    expect(wasmSlug({ shared: false, static_dir: 'web', portal_slug: 'x' })).toBeNull();
  });
  it('no page for a container web, no web, or no portal_slug', () => {
    expect(wasmSlug({ kind: 'container', target: 't', portal_slug: 'x' })).toBeNull();
    expect(wasmSlug({ kind: 'none', portal_slug: 'x' })).toBeNull();
    expect(wasmSlug({ kind: 'wasm' })).toBeNull();
    expect(wasmSlug(undefined)).toBeNull();
  });
});
