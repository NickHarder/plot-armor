/**
 * The word index against a search written the plain way (every term looked for at every place, kept
 * when it stands as a whole word), on every page the evals hold and on texts made to be awkward.
 */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import { foldJoinedWords, normalizeTerm, normalizeText } from "../../src/matcher/normalize.ts";
import { buildWordIndex, type PatternHit, wordCodesOf } from "../../src/matcher/word-index.ts";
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
  "red-wedding red_wedding Red-Weddings, the Lannisters and the Night Kings; #gots",
];

/** Returns whether the character beside a place is a letter or a number. */
function isWord(character: string | undefined): boolean {
  return character !== undefined && /[\p{L}\p{N}]/u.test(character);
}

/** Finds every whole-word occurrence, plurals too, by trying every term at every place. */
function plainSearch(textToSearch: string): PatternHit[] {
  const normalizedText = foldJoinedWords(textToSearch);
  const hits: PatternHit[] = [];
  terms.forEach((term, patternIndex) => {
    const pattern = foldJoinedWords(normalizeTerm(term));
    let startIndex = normalizedText.indexOf(pattern);
    while (startIndex !== -1) {
      const endIndex = startIndex + pattern.length;
      const before = [...normalizedText.slice(0, startIndex)].at(-1);
      const after = [...normalizedText.slice(endIndex, endIndex + 2)][0];
      const afterPlural = [...normalizedText.slice(endIndex + 1, endIndex + 3)][0];
      const isPlural = pattern.length >= 5 && after === "s" && !isWord(afterPlural);
      if (!isWord(before) && (!isWord(after) || isPlural))
        hits.push({ patternIndex, startIndex, endIndex });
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

describe("the codes made ahead of time", () => {
  const ordinaryTerms = terms.filter((term) => /[\p{L}\p{N}]/u.test(term));

  test("build the same index as the terms alone, and survive storage as text", () => {
    const storedCodes = JSON.parse(JSON.stringify(wordCodesOf(terms))) as string;
    const withCodes = buildWordIndex(terms, () => true, storedCodes);
    const withoutCodes = buildWordIndex(terms, () => true);
    for (const text of [...awkwardTexts, ...terms]) {
      const normalizedText = normalizeText(text);
      expect(withCodes.search(normalizedText)).toEqual(withoutCodes.search(normalizedText));
    }
  });

  test("are made again when they belong to other terms or another version", () => {
    const otherVersion = `0${wordCodesOf(ordinaryTerms).slice(1)}`;
    for (const staleCodes of ["", wordCodesOf(["Red"]), otherVersion]) {
      const index = buildWordIndex(ordinaryTerms, () => true, staleCodes);
      expect(index.search("red wedding").length).toBeGreaterThan(0);
      expect(index.mayMatch("the Red Wedding")).toBe(true);
    }
  });
});

describe("a screen over texts that follow each other", () => {
  const screenOf = () => {
    const screen = buildWordIndex(["Red Wedding", "Hodor"], () => true).createScreen();
    if (screen === undefined) throw new Error("no screen");
    return screen;
  };

  test("finds a phrase that begins in one text and goes on in the next", () => {
    const screen = screenOf();
    expect(screen.read("The Red ", false)).toBe("nothing");
    expect(screen.read("Wedding", false)).toBe("since-previous");
  });

  test("joins a word cut in two only when the page does", () => {
    const joined = screenOf();
    joined.read("Ho", false);
    expect(joined.endsInWord()).toBe(true);
    expect(joined.read("dor", true)).toBe("since-previous");
    const apart = screenOf();
    apart.read("Ho", false);
    expect(apart.read("dor", false)).toBe("nothing");
  });

  test("is not made when a term has no word, since any text could hold it", () => {
    expect(buildWordIndex(["🐉"], () => true).createScreen()).toBeUndefined();
  });
});
