import type { SearchEntry } from "../guide.ts";
import { get } from "./get.ts";

const contents = get("#contents");
// Repeat each column's label when wide tables stack into rows on phones.
for (const table of document.querySelectorAll<HTMLTableElement>("article table")) {
  const headings = table.tHead?.rows[0]?.cells;
  if (!headings || headings.length < 3) continue;
  for (const cell of table.querySelectorAll<HTMLTableCellElement>("td")) {
    cell.dataset.label = headings[cell.cellIndex]?.textContent ?? "";
    const value = document.createElement("span");
    value.append(...cell.childNodes);
    cell.append(value);
  }
  table.classList.add("stack");
}
contents.hidden = false;
contents.addEventListener("click", () => {
  contents.ariaExpanded = String(contents.ariaExpanded !== "true");
});
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && contents.ariaExpanded === "true") {
    contents.ariaExpanded = "false";
    contents.focus();
  }
});

const links = [...document.querySelectorAll<HTMLAnchorElement>(".outline a")];
function trackSection(): void {
  const current = links.findLast(
    (link) => (document.querySelector(link.hash)?.getBoundingClientRect().top ?? Infinity) < 150,
  );
  for (const link of links) {
    if (link === current) link.ariaCurrent = "location";
    else link.removeAttribute("aria-current");
  }
}
window.addEventListener("scroll", trackSection, { passive: true });
trackSection();

for (const pre of document.querySelectorAll("pre:has(.language-sh)")) {
  const button = document.createElement("button");
  button.className = "clip";
  button.textContent = "Copy";
  button.ariaLabel = "Copy command";
  const copyCommand = async (): Promise<void> => {
    try {
      await navigator.clipboard.writeText(pre.querySelector("code")?.textContent.trimEnd() ?? "");
      button.textContent = "Copied";
    } catch {
      const code = pre.querySelector("code");
      if (code) window.getSelection()?.selectAllChildren(code);
      button.textContent = "Press ⌘C or Ctrl+C";
    }
    setTimeout(() => {
      button.textContent = "Copy";
    }, 2000);
  };
  button.addEventListener("click", () => void copyCommand());
  pre.append(button);
}

const dialog = get("#search-dialog", HTMLDialogElement);
const input = get("#search-dialog input", HTMLInputElement);
const find = get("#find");
const results = get("#results");
const count = get("#count");
let entries: SearchEntry[] = [];

function search(): void {
  const words = input.value.toLowerCase().trim().split(/\s+/u);
  const hits = entries.filter((entry) => {
    if (words[0] === "") return entry.chapter === entry.title;
    const content = [entry.chapter, entry.title, entry.text].join(" ").toLowerCase();
    return words.every((word) => content.includes(word));
  });
  const score = (item: SearchEntry) =>
    words.filter((term) => item.title.toLowerCase().includes(term)).length;
  hits.sort((a, b) => score(b) - score(a));
  results.replaceChildren();
  count.textContent =
    words[0] === ""
      ? "Chapters"
      : hits.length === 0
        ? "No results. Try a key name or a command."
        : `${hits.length} ${hits.length === 1 ? "result" : "results"}`;
  for (const hit of hits) {
    const link = document.createElement("a");
    link.href = hit.url;
    link.textContent = hit.title;
    if (hit.chapter !== hit.title) {
      const section = document.createElement("small");
      section.textContent = hit.chapter;
      link.append(section);
    }
    link.addEventListener("click", () => dialog.close());
    results.append(link);
  }
  results.scrollTop = 0;
}

async function openSearch(): Promise<void> {
  contents.ariaExpanded = "false";
  dialog.showModal();
  input.select();
  if (entries.length === 0) {
    count.textContent = "Loading…";
    try {
      const data = await fetch("/assets/search.json");
      if (!data.ok) throw new Error("Index unavailable");
      const index: unknown = await data.json();
      if (!Array.isArray(index)) throw new TypeError("Invalid search index");
      entries = index.filter(
        (entry: unknown): entry is SearchEntry =>
          typeof entry === "object" &&
          entry !== null &&
          ["title", "chapter", "text", "url"].every(
            (field) => typeof Reflect.get(entry, field) === "string",
          ),
      );
    } catch {
      count.textContent = "Search is unavailable. Use the chapter links instead.";
      return;
    }
  }
  search();
}
find.hidden = false;
find.addEventListener("click", () => void openSearch());
input.addEventListener("input", () => {
  if (entries.length > 0) search();
});
dialog.addEventListener("keydown", (event) => {
  const items = [...results.querySelectorAll("a")];
  const index = items.findIndex((link) => link === document.activeElement);
  if (event.key === "Enter" && event.target === input) {
    event.preventDefault();
    items[0]?.click();
  }
  if (event.key === "ArrowDown" || event.key === "ArrowUp") {
    event.preventDefault();
    const next = index + (event.key === "ArrowDown" ? 1 : -1);
    (items[next] ?? input).focus();
  }
});
dialog.addEventListener("click", (event) => {
  if (event.target === dialog) dialog.close();
});
document.addEventListener("keydown", (event) => {
  if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
    event.preventDefault();
    if (!document.querySelector("dialog[open]")) void openSearch();
  }
});
