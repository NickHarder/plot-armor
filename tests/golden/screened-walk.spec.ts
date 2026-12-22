/**
 * GP-27 and GP-28: what the walk reads as one word, and that the first walk's quick look
 * (src/content/screened-walk.ts) misses nothing a full read would blur.
 */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "@playwright/test";
import { build } from "esbuild";
import { type ActiveTermSet, mergeActivePacks } from "../../src/packs/active-term-set.ts";
import { bundledPacks } from "../../src/packs/bundled-packs.ts";
import { loadEvalCase, numberField, stringField } from "../support/eval-cases.ts";
import {
  addPacksThroughPopup,
  type ExtensionSession,
  launchExtensionSession,
} from "../support/extension-session.ts";
import type { WalkComparison } from "../support/walk-comparison.ts";

const repositoryRoot = join(import.meta.dirname, "..", "..");
const wordsCase = loadEvalCase("GP-27");
const screenCase = loadEvalCase("GP-28");

let session: ExtensionSession;

test.beforeAll(async () => {
  session = await launchExtensionSession();
  await addPacksThroughPopup(session, [
    {
      popupEntry: "GoT",
      expectedTitle: "Game of Thrones",
      expectedPackId: "game-of-thrones",
    },
  ]);
});

test.afterAll(async () => {
  await session.context.close();
});

test(`${wordsCase.id}: ${wordsCase.statement}`, async () => {
  const page = await session.context.newPage();
  const html = `<!doctype html><title>Lines</title><body><main>
    <p>Everyone died<br>Red Wedding was the worst</p>
    <li><div>Last night</div><div>Red Wedding</div></li>
    <p>Red<br>Wedding</p>
    <p><b>R</b>ed Wedding</p>
    <p>Red Wed<wbr>ding</p>
    <p>Red Wed<br>ding</p>
  </main></body>`;
  await page.route("https://lines.plot-armor.test/", (route) =>
    route.fulfill({ status: 200, contentType: "text/html; charset=utf-8", body: html }),
  );
  await page.goto("https://lines.plot-armor.test/");
  await expect(page.locator(".sg-blur")).toHaveCount(numberField(wordsCase.expect, "blurred"));
  await expect(page.locator("main > :not(.sg-blur)")).toHaveCount(
    numberField(wordsCase.expect, "readable"),
  );
  // The same blocks added later are read by the page's other walk, and blur the same.
  await page.evaluate(() => {
    const main = document.querySelector("main");
    const later = document.createElement("section");
    for (const block of main?.children ?? []) {
      const copy = document.createElement(block.tagName);
      copy.innerHTML = block.innerHTML;
      for (const child of copy.children) child.removeAttribute("inert");
      later.append(copy);
    }
    document.body.append(later);
  });
  await expect(page.locator("section > .sg-blur")).toHaveCount(
    numberField(wordsCase.expect, "blurred"),
  );
  await page.close();
});

/** Returns numbers from 0 to 1 that are the same on every run (mulberry32). */
function createRandom(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
  };
}

const madeUpWords = [
  ...["Ned", "Stark", "ned", "stark", "Game", "of", "Thrones", "Ned Stark", "Heisenberg", "the"],
  ...["got it", "Got", "#got", "GoT", "red wedding", "Red", "Wedding", "dies", "é", "’s", "—"],
  ...["Walter White", "Walt", "er White", "x", "hello"],
];
const madeUpTags = [
  ...["p", "li", "div", "span", "a", "b", "i", "ul", "section", "td", "blockquote", "figure"],
  ...["figcaption", "h2", "em", "button", "x-card", "br", "wbr", "img", "input", "article", "svg"],
];

/** Returns a page nobody would write: names cut by elements, joined to others, in labels and links. */
function makeUpPage(random: () => number): string {
  const pick = (choices: readonly string[]): string =>
    choices[Math.floor(random() * choices.length)] ?? "";
  const text = (): string =>
    Array.from({ length: 1 + Math.floor(random() * 4) }, () => pick(madeUpWords)).join(
      pick([" ", "", "-", " "]),
    ) + pick(["", " ", ". "]);
  const address = (): string => text().replace(/[ ’]/g, pick(["-", "_", "%20"]));
  const labels = (): string =>
    [
      random() < 0.12 ? ` title="${text()}"` : "",
      random() < 0.05 ? ` aria-label="${text()}"` : "",
      random() < 0.05 ? ` style="background:url('/i/${address()}.jpg')"` : "",
    ].join("");
  const part = (depth: number): string => {
    if (depth === 0 || random() < 0.35) return text();
    const tag = pick(madeUpTags);
    if (tag === "img") return `<img src="/${address()}.jpg" alt="${text()}"${labels()}>`;
    if (["br", "wbr", "input"].includes(tag)) return `<${tag}${labels()}>`;
    const link = tag === "a" ? ` href="/x/${address()}?q=1"` : "";
    const parts = Array.from({ length: Math.floor(random() * 4) }, () => part(depth - 1));
    return `<${tag}${link}${labels()}>${parts.join(pick(["", " ", "\n"]))}</${tag}>`;
  };
  return `<body>${part(3)}${part(2)}</body>`;
}

test(`${screenCase.id}: ${screenCase.statement}`, async () => {
  const comparison = await build({
    entryPoints: [join(repositoryRoot, "tests/support/walk-comparison.ts")],
    bundle: true,
    format: "iife",
    write: false,
  });
  const comparisonScript = comparison.outputFiles[0]?.text ?? "";
  const activeTermSet = mergeActivePacks(
    bundledPacks,
    bundledPacks.map((pack) => pack.id),
  );
  const page = await session.context.newPage();
  await page.route("**/*", (route) => route.abort());
  const compare = async (html: string): Promise<WalkComparison> => {
    await page.setContent(html, { waitUntil: "domcontentloaded" });
    await page.evaluate(comparisonScript);
    return page.evaluate(
      (termSet) =>
        (
          globalThis as unknown as { compareWalks: (terms: ActiveTermSet) => WalkComparison }
        ).compareWalks(termSet),
      activeTermSet,
    );
  };

  const corpusDirectory = join(repositoryRoot, stringField(screenCase.input, "corpus"));
  for (const pageName of readdirSync(corpusDirectory).filter((name) => name.endsWith(".html"))) {
    const read = await compare(readFileSync(join(corpusDirectory, pageName), "utf8"));
    expect(read.byScreenedWalk, pageName).toEqual(read.byFullWalk);
    expect(read.screenedReads, pageName).toBeLessThan(read.fullReads / 10);
  }

  const random = createRandom(1);
  let blurringPageCount = 0; // pages where there was something to miss
  const leftReadable: string[] = [];
  for (let count = 0; count < numberField(screenCase.input, "made_up_pages"); count += 1) {
    const html = makeUpPage(random);
    const read = await compare(html);
    if (read.byFullWalk.length > 0) blurringPageCount += 1;
    if (read.leftReadable.length > 0) leftReadable.push(html);
  }
  expect(blurringPageCount).toBeGreaterThan(100);
  expect(leftReadable).toHaveLength(numberField(screenCase.expect, "left_readable"));
  await page.close();
});
