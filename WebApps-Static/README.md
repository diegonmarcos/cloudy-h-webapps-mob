# WebApps-Static

Web apps that are not Kotlin/Wasm builds (plain HTML/JS or prebuilt SvelteKit). No hand-made app page: only wasm generated from an app's own source is published (#2456). Every `dist/` is committed and published by GitHub Pages.

| Folder | Published at |
| --- | --- |
| `cloudy-webapps/` | `/cloud-webapps/cloud/webapps/` (Cloud > WebApps; the other pages are deleted and redirect, #2456) |
| `cloud-search/` | `/cloud-search/` and https://search.diegonmarcos.com |

`packages/` (shared UI, nav and data used by the SvelteKit site and the generators), `services/` (generated service sign-in pages, published under `/cloud-webapps/<slug>/`) and `_shared/` (their nav) stay at the repository root: they are shared build inputs and generator output, not one web app each.
