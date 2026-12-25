# Keywright website

The homepage at `/` includes a local playground, a screenshot tour, downloads and common questions. The manual starts at `/docs/`. Both work as static HTML. JavaScript adds the playground, theme switch, search, copy buttons and image viewer.

## Run locally

Use the Bun version from [mise.toml](../mise.toml). From the repository root, run `mise run site:dev` and open [the preview](http://127.0.0.1:4321/). Set `PORT` to change the port. Run `mise run site` after changing the static assets or user guide, then refresh.

```sh
bun site/build.ts
bun run --filter @keywright/site test
```

The build only needs Bun and the checked-in files. It writes to `site/dist/`. The tests build into a temporary directory, check the page links and screenshots, and verify that the manual and homepage use the same release. The repository's TypeScript checks include this workspace.

## Updating the site

- Edit the [user guide](../docs/user/) to change the documentation. [guide.ts](guide.ts) renders the chapters with Bun Markdown, rewrites links and generates the local search index. Add new chapters to `groups`.
- Edit [home.html](src/home.html) for the homepage and [build.ts](build.ts) for the feature tour. The playground uses the app's [Sofle fixture](../app/ui/src/test/sofle.ts) and [spatial navigation](../app/ui/src/features/keyboard-canvas/navigation.ts). Edits exist only in the page's memory. The site requests no device access.
- Keep the two Geist font licenses alongside the fonts in `assets/`. The keycap illustration, social preview and site mark are local assets. The mark is specific to the website.
- The release links use [Cargo.toml](../Cargo.toml) and the [release workflow](../.github/workflows/release.yml) file naming convention. Before publishing, verify that the matching GitHub release is public and includes both archives and `SHA256SUMS`. Only macOS builds are available. The [hero button](src/platform.ts) offers the browser demo elsewhere. With JavaScript off, the button always says “Download for Mac”.

## Hosting

[wrangler.jsonc](../wrangler.jsonc) configures Cloudflare Workers Static Assets for `keywright.zunh.dev`. In Workers Builds, use the repository root, `main` for production and the Bun version from [mise.toml](../mise.toml) for `BUN_VERSION`. Set the build command to `bun site/build.ts`, the deploy command to `npx -y wrangler@4 deploy` and the preview command to `npx -y wrangler@4 preview`. The build needs no dependency installation.

Branch previews built with `WORKERS_CI=1` and a non-main `WORKERS_CI_BRANCH` get a noindex directive. The static files include a content security policy in [\_headers](src/_headers), a 404 page, robots.txt and a sitemap.

For another hostname, update the route in the Wrangler configuration, the origin in the builder and the expected URLs in its tests.
