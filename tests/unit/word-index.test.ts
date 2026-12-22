/**
 * The word index against a search written the plain way (every term looked for at every place, kept
 * when it stands as a whole word), on every page the evals hold and on texts made to be awkward.
 */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import { normalizeTerm, normalizeText } from "../../src/matcher/normalize.ts";
import { buildWordIndex, type PatternHit } from "../../src/matcher/word-index.ts";
import { bundledPacks } from "../../src/packs/bundled-packs.ts";

const awkwardTerms = [
  "#got",
  "'tis",
  "🐉",
  "?!",
  "What If...?",
  "Œuvre",
  "東京",
  "𝒳-Men",
  "a b",
  "R2-D2",
];
const terms = [
  ...bundledPacks.flatMap((pack) => [...pack.triggers, ...pack.strong, ...pack.weak]),
  ...awkwardTerms,
];
const awkwardTexts = [
  "",
  "#GoT and got it",
  "’Tis the season, 'tis",
  "a dragon 🐉 lands 🐉🐉",
  "Really?! No",
  "what if…? What If...?",
  "the œuvre of an OEUVRE",
  "東京 東京都",
  "x-men, 𝒳-Men and 𝒳x-men",
  "a  b ab a b",
  "r2-d2 r2-d22 xr2-d2",
  "Red\u00a0Wedding, Red\u00adWedding, Red Wed\u00adding",
  "RED WEDDING—Red “Wedding” Red Wedding’s",
];

/** Returns whether the character beside a place is a letter or a number. */
function isWord(character: string | undefined): boolean {
  return character !== undefined && /[\p{L}\p{N}]/u.test(character);
}

/** Finds every whole-word occurrence by trying every term at every place. */
function plainSearch(normalizedText: string): PatternHit[] {
  const hits: PatternHit[] = [];
  terms.forEach((term, patternIndex) => {
    const pattern = normalizeTerm(term);
    let startIndex = normalizedText.indexOf(pattern);
    while (startIndex !== -1) {
      const endIndex = startIndex + pattern.length;
      const before = [...normalizedText.slice(0, startIndex)].at(-1);
      const after = [...normalizedText.slice(endIndex, endIndex + 2)][0];
      if (!isWord(before) && !isWord(after)) hits.push({ patternIndex, startIndex, endIndex });
      startIndex = normalizedText.indexOf(pattern, startIndex + 1);
    }
  });
  return hits.sort(
    (left, right) =>
      left.endIndex - right.endIndex ||
      left.startIndex - right.startIndex ||
      left.patternIndex - right.patternIndex,
  );
}

/** Returns the lines of every eval page, markup and all: more awkward than any page's own text. */
function evalPageLines(): string[] {
  const pagesDirectory = join(import.meta.dirname, "../../evals/pages");
  const pageNames = readdirSync(pagesDirectory).filter((fileName) => fileName.endsWith(".html"));
  return pageNames.flatMap((pageName) =>
    readFileSync(join(pagesDirectory, pageName), "utf8").split("\n"),
  );
}

describe("the word index", () => {
  test("finds what a plain search finds, and passes over no text that holds a term", () => {
    // Without the wordless terms, which have every text read in full.
    const wordIndex = buildWordIndex(terms, () => true);
    const wordyTerms = terms.map((term) => (/[\p{L}\p{N}]/u.test(term) ? term : "zzzz"));
    const wordyIndex = buildWordIndex(wordyTerms, () => true);
    let hitCount = 0;
    for (const text of [...awkwardTexts, ...evalPageLines()]) {
      const normalizedText = normalizeText(text);
      const expectedHits = plainSearch(normalizedText);
      expect(wordIndex.search(normalizedText), text).toEqual(expectedHits);
      if (wordyIndex.search(normalizedText).length > 0) {
        expect(wordyIndex.mayMatch(text), text).toBe(true);
      }
      hitCount += expectedHits.length;
    }
    expect(hitCount).toBeGreaterThan(50);
  });

  test("a term that decides nothing gives no reason to read a text", () => {
    const wordIndex = buildWordIndex(["Theranos", "Red Wedding"], (index) => index === 1);
    expect(wordIndex.mayMatch("Theranos investors settle")).toBe(false);
    expect(wordIndex.mayMatch("“Red” is a colour")).toBe(false);
    expect(wordIndex.mayMatch("the “Red” Wedding")).toBe(true);
    expect(wordIndex.mayMatch("nothing here")).toBe(false);
  });
});
