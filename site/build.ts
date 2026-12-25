/** Build static HTML with the Bun version pinned in mise.toml. No network or app build needed. */
import { cp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";

import { guide } from "./guide.ts";

const site = import.meta.dir;
const origin = "https://keywright.zunh.dev";
const read = (file: string) => readFile(join(site, file), "utf8");

const features = [
  [
    "Mac actions",
    "mac-actions",
    "Give a thumb key a job like Spotlight, Mission Control, or taking a screenshot. Pick the action by name or record a shortcut.",
    "changing-keys/#mac-actions",
  ],
  [
    "Tap &amp; hold",
    "tap-and-hold",
    "Tap a key for Escape, hold it for Control. See both actions on the key and try them as you type.",
    "changing-keys/#tap-hold",
  ],
  [
    "Layers",
    "layers",
    "Put arrows under your right hand and numbers on the home row. Check which keys open each layer and how to get back.",
    "layers/",
  ],
  [
    "Review changes",
    "review",
    "Try edits as you go. Undo individual changes, compare the new layout with the saved one, then save it to the keyboard.",
    "changing-keys/#trying-reviewing-and-saving",
  ],
  [
    "Automatic backups",
    "backups",
    "Keywright keeps a copy before big changes. Compare a backup with your current keys before you restore it.",
    "backups/",
  ],
  [
    "Firmware updates",
    "firmware-update",
    "Follow the assistant through updating each half of your keyboard with firmware from the maker.",
    "firmware-updates/",
  ],
] as const;

const tour = features
  .map(
    ([label, image, copy, link], i) =>
      `<details data-image="/images/${image}.png" data-alt="Keywright — ${label}" ${i === 0 ? "open" : ""}>
     <summary>${label}</summary>
     <p>${copy}</p>
     <a class="more" href="/docs/${link}">Read the guide {{i:arrow}}</a>
   </details>`,
  )
  .join("");

async function releaseInfo() {
  const manifest = Bun.TOML.parse(await read("../Cargo.toml"));
  function field(key: string): string {
    let value: unknown = manifest;
    for (const part of ["workspace", "package", key]) {
      if (typeof value !== "object" || value === null) throw new TypeError("Invalid Cargo.toml");
      value = Reflect.get(value, part);
    }
    if (typeof value !== "string") throw new TypeError(`Missing ${key} in Cargo.toml`);
    return value;
  }
  return { version: field("version"), repo: field("repository") };
}

export async function build(out = join(site, "dist")): Promise<void> {
  const { version, repo } = await releaseInfo();
  const release = `${repo}/releases/tag/v${version}`;
  const files = `${repo}/releases/download/v${version}`;
  const app = `${files}/Keywright-${version}-aarch64-apple-darwin.zip`;
  const cli = `${files}/keywright-${version}-aarch64-apple-darwin.tar.gz`;
  const checksums = files + "/SHA256SUMS";
  const preview =
    process.env.WORKERS_CI === "1" && (process.env.WORKERS_CI_BRANCH ?? "main") !== "main";
  const [shell, icons, home, docs] = await Promise.all([
    read("src/shell.html"),
    read("src/icons.svg"),
    read("src/home.html"),
    guide(),
  ]);
  const paths: string[] = [];
  async function page(
    path: string,
    kind: "home" | "docs" | "missing",
    title: string,
    description: string,
    main: string,
  ) {
    const missing = kind === "missing";
    if (!missing) paths.push(path);
    const current = kind === "docs" ? 'aria-current="page"' : "";
    const robots = missing || preview ? '<meta name="robots" content="noindex, nofollow">' : "";
    const fields: Record<string, string> = {
      title: Bun.escapeHTML(title),
      description: Bun.escapeHTML(description),
      origin,
      canonical: origin + path,
      kind: missing ? "home" : kind,
      module: missing ? "" : `<script type="module" src="/assets/${kind}.js"></script>`,
      version,
      release,
      repo,
      app,
      cli,
      checksums,
      robots,
      current,
      icons,
    };
    const html = shell
      .replace("{{main}}", () => main)
      .replace("{{features}}", () => tour)
      .replaceAll(/\{\{i:(\w+)\}\}/gu, '<svg aria-hidden="true"><use href="#icon-$1"/></svg>')
      .replaceAll(/\{\{(\w+)\}\}/gu, (token, key: string) => fields[key] ?? token);
    const dest = join(out, path);
    if (!missing) await mkdir(dest, { recursive: true });
    await writeFile(missing ? dest : join(dest, "index.html"), html);
  }

  await rm(out, { recursive: true, force: true });
  await mkdir(out, { recursive: true });
  const assets = join(out, "assets");
  await cp(join(site, "assets"), assets, { recursive: true });
  await cp(join(site, "../docs/user/images"), join(out, "images"), { recursive: true });
  await cp(join(site, "src/_headers"), join(out, "_headers"));
  await Promise.all(
    ["site", "home", "docs"].map((name) =>
      cp(join(site, `src/${name}.css`), join(assets, name + ".css")),
    ),
  );
  const result = await Bun.build({
    entrypoints: ["theme", "site", "home", "docs"].map((name) => join(site, `src/${name}.ts`)),
    target: "browser",
    outdir: assets,
    minify: true,
  });
  if (!result.success) throw new AggregateError(result.logs, "Site scripts failed to build");
  await page(
    "/",
    "home",
    "Keywright — Remap your ZMK keyboard on Mac",
    "Change keys, shortcuts, and layers on the Keebart Sofle Choc Pro BT over USB or Bluetooth. Free and open source for Macs with Apple silicon.",
    home,
  );
  await Promise.all(
    docs.pages.map((item) =>
      page(item.url, "docs", item.title + " · Keywright Docs", item.description, item.main),
    ),
  );
  await page(
    "/404.html",
    "missing",
    "Page not found · Keywright",
    "Find the Keywright homepage and user guide.",
    `
    <main class="wrap missing" id="main"><h1>Page not found<span>.</span></h1>
    <p>Try the <a href="/">homepage</a> or the <a href="/docs/">user guide</a>.</p></main>`,
  );
  await writeFile(
    join(assets, "search.json"),
    JSON.stringify(docs.index).replaceAll("{{version}}", version),
  );
  await writeFile(
    join(out, "sitemap.xml"),
    `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${paths.map((path) => `<url><loc>${origin + path}</loc></url>`).join("\n")}
</urlset>\n`,
  );
  await writeFile(
    join(out, "robots.txt"),
    `User-agent: *\nAllow: /\nSitemap: ${origin}/sitemap.xml\n`,
  );
}

if (import.meta.main) await build();
