// The /cloud-web/apps/<slug>/ page of an Android app, from its build.json `web` block: web.kind wasm (its Kotlin/Wasm module, published as
// <App>.wasm.zip on the release) or web.static_dir (a shell app whose own web/ is published the same way), each with a portal_slug.
// web.shared was the deleted web bridge (#2463, banned by cloudy-u-android's bridge guard): a block that declares it is refused.
export function wasmSlug(web) {
  if (!web || 'shared' in web || !web.portal_slug) return null;
  return web.kind === 'wasm' || web.static_dir ? web.portal_slug : null;
}
