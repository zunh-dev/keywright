/** Publish the existing user guide, with one stable URL per chapter. */
import { readFile } from "node:fs/promises";

export interface SearchEntry {
  readonly chapter: string;
  readonly title: string;
  readonly url: string;
  readonly text: string;
}

const groups = [
  ["The editor", "getting-started", "changing-keys", "layers"],
  ["Maintenance", "backups", "firmware-updates"],
  [
    "Reference",
    "command-line",
    "keyboard-shortcuts",
    "troubleshooting",
    "glossary",
    "known-limitations",
  ],
] as const;

const pathFor = (file: string) => (file === "getting-started" ? "/docs/" : `/docs/${file}/`);
const entities: Record<string, string> = {
  "&amp;": "&",
  "&quot;": '"',
  "&#39;": "'",
  "&lt;": "<",
  "&gt;": ">",
};

export const plain = (html: string) =>
  html
    .replaceAll("{{i:expand}}", "")
    .replaceAll(/<[^>]+>/gu, " ")
    .replaceAll(/\s+/gu, " ")
    .trim()
    .replaceAll(/&(?:amp|quot|#39|lt|gt);/gu, (entity) => entities[entity] ?? entity);

// Reserve the right amount of space before lazy screenshots load. Otherwise a
// deep link can move offscreen when an earlier screenshot arrives.
async function dimensions(markdown: string) {
  const files = [...markdown.matchAll(/\(images\/([\w-]+\.png)\)/gu)];
  return new Map(
    await Promise.all(
      files.map(async ([, name]) => {
        const file = Bun.file(`${import.meta.dir}/../docs/user/images/${name}`);
        const { width, height } = await new Bun.Image(file).metadata();
        return [name, `width="${width}" height="${height}"`] as const;
      }),
    ),
  );
}

async function chapter(file: string) {
  const md = await readFile(`${import.meta.dir}/../docs/user/${file}.md`, "utf8");
  const sizes = await dimensions(md);
  const url = pathFor(file);
  const title = md.split("\n")[0]?.slice(2) ?? file;
  const html = Bun.markdown
    .html(md, { tables: true, headings: { ids: true }, noHtmlBlocks: true, noHtmlSpans: true })
    .replaceAll(/href="([a-z-]+)\.md/gu, (_, name: string) => `href="${pathFor(name)}`)
    // GitHub preserves the spaces either side of '&' in a heading ID.
    .replaceAll("#tap--hold", "#tap-hold")
    .replaceAll(
      /<p><img src="images\/([^"]+)" alt="([^"]*)" \/><\/p>/gu,
      (_, name: string, alt: string) =>
        `<a class="capture" href="/images/${name}"><img src="/images/${name}" alt="${alt}" ${sizes.get(name) ?? ""} loading="lazy"><span>{{i:expand}}</span></a>`,
    )
    .replaceAll(
      /<code>([Kk]eywright)-&lt;version&gt;-(aarch64-apple-darwin\.[a-z.]+)<\/code>/gu,
      (_, name: string, suffix: string) =>
        `<a href="{{${name === "Keywright" ? "app" : "cli"}}}"><code>${name}-{{version}}-${suffix}</code></a>`,
    )
    .replaceAll("<code>SHA256SUMS</code>", '<a href="{{checksums}}"><code>SHA256SUMS</code></a>');

  const entries: SearchEntry[] = [];
  const outline: string[] = [];
  for (const section of html.split(/(?=<h[1-4] )/u)) {
    const heading = /^<h([1-4]) id="([^"]+)">(.+?)<\/h[1-4]>/u.exec(section);
    if (!heading) continue;
    const [, level, id, label = ""] = heading;
    entries.push({
      chapter: title,
      title: plain(label),
      url: level === "1" ? url : url + "#" + id,
      text: plain(section.slice(heading[0].length)),
    });
    if (level === "2" || (level === "3" && file === "command-line")) {
      outline.push(`<a href="#${id}" class="level-${level}">${label}</a>`);
    }
  }
  const description = plain(html.match(/<p>(.*?)<\/p>/u)?.[1] ?? title);
  return { file, title, url, html, entries, outline, description };
}

export async function guide() {
  const chapters = await Promise.all(
    groups.flatMap(([, ...files]) => files.map((file) => chapter(file))),
  );
  const pages = chapters.map((item, index) => {
    const sidebar = groups
      .map(
        ([label, ...files]) =>
          `<h2>${label}</h2>${chapters
            .filter((ch) => files.some((file) => file === ch.file))
            .map(
              (ch) =>
                `<a href="${ch.url}" ${ch === item ? 'aria-current="page"' : ""}>${Bun.escapeHTML(ch.title)}</a>`,
            )
            .join("")}`,
      )
      .join("");
    const prev = chapters[index - 1];
    const next = chapters[index + 1];
    const main = `
      <main class="wrap guide" id="main">
        <aside class="chapters">
          <button id="contents" aria-expanded="false" aria-controls="chapters" hidden>{{i:book}} Contents {{i:chevron}}</button>
          <button id="find" aria-keyshortcuts="Meta+k Control+k" hidden>{{i:search}} Search docs <kbd>⌘ K</kbd></button>
          <nav aria-label="Chapters" id="chapters">${sidebar}</nav>
        </aside>
        <article>
          <div class="crumb"><a href="/docs/">Docs</a> <span>/</span> ${Bun.escapeHTML(item.title)}</div>
          ${item.html}
          <div class="edit"><a href="{{repo}}/blob/main/docs/user/${item.file}.md">View on GitHub {{i:external}}</a></div>
          <nav class="pager" aria-label="Continue reading">
            ${prev ? `<a href="${prev.url}"><small>← Previous</small>${Bun.escapeHTML(prev.title)}</a>` : ""}
            ${next ? `<a rel="next" href="${next.url}"><small>Next →</small>${Bun.escapeHTML(next.title)}</a>` : ""}
          </nav>
        </article>
        ${item.outline.length > 0 ? `<nav class="outline" aria-label="On this page"><h2>On this page</h2>${item.outline.join("")}</nav>` : ""}
      </main>
      <dialog id="search-dialog" aria-label="Search documentation">
        <form method="dialog">{{i:search}}<input type="search" aria-label="Search docs" placeholder="Search docs…" autocomplete="off" autofocus><button class="icon" aria-label="Close search">{{i:cross}}</button></form>
        <p id="count" role="status"></p><div id="results"></div>
      </dialog>`;
    return { ...item, main };
  });
  return { pages, index: chapters.flatMap((item) => item.entries) };
}
