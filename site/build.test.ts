import { afterAll, beforeAll, expect, test } from "bun:test";
import { mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { build } from "./build.ts";
import { plain } from "./guide.ts";

const output = await mkdtemp(join(tmpdir(), "keywright-site-"));
const read = (file: string) => Bun.file(join(output, file)).text();
beforeAll(async () => {
  await build(output);
});
afterAll(async () => {
  await rm(output, { recursive: true, force: true });
});

test("search text decodes HTML entities exactly once", () => {
  expect(plain("<code>&lt;key&gt; &amp; &amp;lt; &amp;quot;</code>")).toBe("<key> & &lt; &quot;");
});

test("every chapter is reachable from the guide and searchable", async () => {
  const source = await readdir(join(import.meta.dir, "../docs/user"));
  const chapters = source.filter((name) => name.endsWith(".md") && name !== "README.md");
  const [contents, index, sitemap] = await Promise.all([
    read("docs/index.html"),
    read("assets/search.json"),
    read("sitemap.xml"),
  ]);
  expect(index).not.toContain("{{");
  for (const name of chapters) {
    const path = name === "getting-started.md" ? "/docs/" : `/docs/${name.slice(0, -3)}/`;
    expect(contents).toContain(`href="${path}"`);
    expect(index).toContain(`"url":"${path}"`);
    expect(sitemap).toContain(`https://keywright.zunh.dev${path}</loc>`);
  }
});

test("in-page links, cross-chapter links, icons and static assets resolve", async () => {
  const paths = Array.from(new Bun.Glob("**/*").scanSync({ cwd: output, onlyFiles: true }));
  const pages = new Map(
    await Promise.all(
      paths
        .filter((name) => name.endsWith(".html"))
        .map(async (name) => [name, await read(name)] as const),
    ),
  );
  for (const [name, html] of pages) {
    expect(html).not.toContain("{{");
    const ids = [...html.matchAll(/\sid="([^"]+)"/gu)].map((match) => match[1]);
    expect(new Set(ids).size, `Repeated id in ${name}`).toBe(ids.length);
    for (const [, value] of html.matchAll(/(?:href|src|data-image)="([^"]+)"/gu)) {
      if (value === undefined || value.startsWith("https:")) continue;
      const { pathname, hash } = new URL(value, "https://keywright.zunh.dev/" + name);
      const target = pathname.slice(1) + (pathname.endsWith("/") ? "index.html" : "");
      expect(paths, `${name} links to ${value}`).toContain(target);
      if (hash)
        expect(pages.get(target), name + " links to " + value).toContain(`id="${hash.slice(1)}"`);
    }
  }
});

test("app and CLI links use the same release on the homepage and in the manual", async () => {
  const [home, install, cli] = await Promise.all([
    read("index.html"),
    read("docs/index.html"),
    read("docs/command-line/index.html"),
  ]);
  const tag = home.match(/releases\/tag\/(v[\w.+-]+)/u)?.[1];
  expect(tag).toBeDefined();
  const base = `https://github.com/zunh-dev/keywright/releases/download/${tag}/`;
  for (const page of [home, install]) {
    expect(page).toContain(base + `Keywright-${tag?.slice(1)}-aarch64-apple-darwin.zip`);
    expect(page).toContain(base + "SHA256SUMS");
  }
  for (const page of [home, cli])
    expect(page).toContain(base + `keywright-${tag?.slice(1)}-aarch64-apple-darwin.tar.gz`);
  expect(home).toContain("macOS 27");
  expect(home).toContain("Keebart Sofle Choc Pro BT");
});
