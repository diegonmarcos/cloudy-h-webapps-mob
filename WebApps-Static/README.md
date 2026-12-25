# WebApps-Static

Web apps that are not Kotlin/Wasm builds (plain HTML/JS or prebuilt SvelteKit). Every `dist/` is committed and published by GitHub Pages.

| Folder | Published at |
| --- | --- |
| `cloudy-webapps/` | `/cloud-webapps/` |
| `cloudy-c3/` | `/cloudy-c3/` |
| `cloud-search/` | `/cloud-search/` and https://search.diegonmarcos.com |

`packages/` (shared UI, nav and data used by both SvelteKit sites and the generators), `services/` (generated service sign-in pages, published under `/cloud-webapps/<slug>/`) and `_shared/` (their nav) stay at the repository root: they are shared build inputs and generator output, not one web app each.
