/**
 * Writes the heavy pages of PF-01 (evals/pages/heavy/): 20 pages the size of the largest the audit
 * measured (PERF-01: about 5,700 elements and 30,000 characters of visible text), in five shapes
 * (a news front page, a forum thread, a feed of cards, a wiki article with tables, a comment
 * section), filled with words drawn from the common-word list. About one block in thirty names a
 * character of the twenty-pack set, so the scanner blurs as well as scans. No site's content is
 * copied. The output is the same on every run.
 *
 *     node scripts/make_heavy_pages.ts
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { parseCommonWordList } from "../src/packs/linters.ts";

const repositoryRoot = join(import.meta.dirname, "..");
const outputDirectory = join(repositoryRoot, "evals/pages/heavy");
const pageCount = 20;
const itemsPerPage = 440;
const spoilerEvery = 30;
const characterNames = [
  "Jon Snow",
  "Walter White",
  "Jackson Lamb",
  "Rhaenyra Targaryen",
  "Tony Soprano",
  "Mike Ehrmantraut",
  "Eleven Hopper",
  "Carmy Berzatto",
  "Logan Roy",
  "Mark Scout",
];
const words = [
  ...parseCommonWordList(
    readFileSync(join(repositoryRoot, "packs/common-english-words.txt"), "utf8"),
  ),
]
  .filter((word) => /^[a-z]{3,9}$/.test(word))
  .sort();
const shapes = ["news", "forum", "feed", "wiki", "comments"] as const;

/** A small seeded random number generator (mulberry32), so every run writes the same pages. */
function seededRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4_294_967_296;
  };
}

/** Writes one heavy page. */
function heavyPage(pageIndex: number): string {
  const random = seededRandom(pageIndex + 1);
  const pick = <Item>(items: readonly Item[]): Item =>
    items[Math.floor(random() * items.length)] as Item;
  const sentence = (wordCount: number): string => {
    const chosen = Array.from({ length: wordCount }, () => pick(words));
    const first = chosen[0] ?? "the";
    chosen[0] = first.charAt(0).toUpperCase() + first.slice(1);
    return `${chosen.join(" ")}.`;
  };
  const shape = shapes[pageIndex % shapes.length] ?? "news";
  const items: string[] = [];
  for (let itemIndex = 0; itemIndex < itemsPerPage; itemIndex += 1) {
    const body =
      itemIndex % spoilerEvery === spoilerEvery - 1
        ? `${pick(characterNames)} ${sentence(2).toLowerCase()}`
        : sentence(4);
    const meta = `<span>${pick(words)}</span> <span>${Math.floor(random() * 500)}</span> <span>${pick(words)}</span>`;
    if (shape === "news") {
      items.push(
        `<article><h3><a href="/story/${itemIndex}">${sentence(3)}</a></h3><p>${body}</p><div class="meta">${meta}</div><ul><li><a href="/t/${pick(words)}">${pick(words)}</a></li><li><a href="/t/${pick(words)}">${pick(words)}</a></li></ul></article>`,
      );
    } else if (shape === "forum") {
      items.push(
        `<div class="post"><div class="author"><img alt="" width="24" height="24"><b>${pick(words)}${itemIndex}</b></div><blockquote>${body}</blockquote><div class="meta">${meta}</div><div class="actions"><button>${pick(words)}</button><button>${pick(words)}</button></div></div>`,
      );
    } else if (shape === "feed") {
      items.push(
        `<div class="card"><a href="/c/${itemIndex}"><img alt="${pick(words)}" width="80" height="45"></a><div><h4>${sentence(3)}</h4><p>${body}</p><div class="meta">${meta}</div></div></div>`,
      );
    } else if (shape === "wiki") {
      items.push(
        itemIndex % 10 === 0
          ? `<h2>${sentence(3)}</h2><table><tr><td>${pick(words)}</td><td>${pick(words)}</td><td>${pick(words)}</td></tr><tr><td>${pick(words)}</td><td>${pick(words)}</td><td>${pick(words)}</td></tr></table><p>${body}</p>`
          : `<p>${body} <a href="/wiki/${pick(words)}">${pick(words)}</a> <sup>[${itemIndex}]</sup></p><div class="meta">${meta}</div>`,
      );
    } else {
      items.push(
        `<li class="comment"><div><b>${pick(words)}</b> <time>${Math.floor(random() * 60)}m</time></div><p>${body}</p><div class="meta">${meta}</div><ul><li><p>${sentence(3)}</p></li></ul></li>`,
      );
    }
  }
  const listOpen = shape === "comments" ? "<ul>" : "<div>";
  const listClose = shape === "comments" ? "</ul>" : "</div>";
  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8">
    <title>Heavy page ${pageIndex + 1}: ${shape}</title>
  </head>
  <body>
    <!-- A heavy page for the performance eval (evals/cases/performance/PF-01), written by
         scripts/make_heavy_pages.ts: invented text, sized like the largest page the audit read. -->
    <header><nav>${Array.from({ length: 30 }, () => `<a href="/s/${pick(words)}">${pick(words)}</a>`).join(" ")}</nav></header>
    <main>${listOpen}
${items.join("\n")}
    ${listClose}</main>
    <footer>${Array.from({ length: 40 }, () => `<a href="/f/${pick(words)}">${pick(words)}</a>`).join(" ")}</footer>
  </body>
</html>
`;
}

mkdirSync(outputDirectory, { recursive: true });
for (let pageIndex = 0; pageIndex < pageCount; pageIndex += 1) {
  const fileName = `heavy-${String(pageIndex + 1).padStart(2, "0")}.html`;
  writeFileSync(join(outputDirectory, fileName), heavyPage(pageIndex));
}
console.log(`make_heavy_pages: ${pageCount} pages written to evals/pages/heavy/`);
