/**
 * MT-02 and MT-03: the matcher over the merged term set of the active packs. An ambiguous trigger
 * matches only in context, a strong term matches alone, and every match names its term.
 */
import { describe, expect, test } from "vitest";
import { buildMatcher } from "../../src/matcher/matcher.ts";
import { normalizeText, normalizeWithOffsets } from "../../src/matcher/normalize.ts";
import { mergeActivePacks } from "../../src/packs/active-term-set.ts";
import { bundledPacks } from "../../src/packs/bundled-packs.ts";
import { loadEvalCase, stringListField } from "../support/eval-cases.ts";

/** Builds the matcher for the packs a case names as active. */
function matcherForCase(caseInput: Readonly<Record<string, unknown>>) {
  const activePackIds = stringListField(caseInput, "active_packs");
  const activeTermSet = mergeActivePacks(bundledPacks, activePackIds);
  return buildMatcher(activeTermSet);
}

const ambiguousTriggerCase = loadEvalCase("MT-02");

describe(`${ambiguousTriggerCase.id}: ${ambiguousTriggerCase.statement}`, () => {
  test("no text of the case matches", () => {
    const matcher = matcherForCase(ambiguousTriggerCase.input);
    const caseTexts = stringListField(ambiguousTriggerCase.input, "texts");
    const matchesByText = caseTexts.map((caseText) => matcher.findMatches(caseText));
    expect(ambiguousTriggerCase.expect.matches).toEqual([]);
    expect(matchesByText.flat()).toEqual([]);
  });
});

const strongTermCase = loadEvalCase("MT-03");

describe(`${strongTermCase.id}: ${strongTermCase.statement}`, () => {
  test("each text matches and names the term that matched", () => {
    const matcher = matcherForCase(strongTermCase.input);
    const caseTexts = stringListField(strongTermCase.input, "texts");
    const expectedMatches = strongTermCase.expect.matches;
    expect(Array.isArray(expectedMatches)).toBe(true);
    const expectedMatchList = Array.isArray(expectedMatches) ? expectedMatches : [];
    expect(expectedMatchList.length).toBeGreaterThan(0);
    for (const expectedMatch of expectedMatchList) {
      const textIndex = Number(expectedMatch.text_index);
      const caseText = caseTexts[textIndex] ?? "";
      const foundTerms = matcher.findMatches(caseText).map((match) => match.term);
      expect(foundTerms).toContain(String(expectedMatch.term));
    }
  });

  test("a match names its pack, so a blur can say why", () => {
    const matcher = matcherForCase(strongTermCase.input);
    const firstMatch = matcher.findMatches("Still not over the Red Wedding")[0];
    expect(firstMatch?.packId).toBe("game-of-thrones");
  });

  test("an inactive pack matches nothing", () => {
    const matcherWithNoPacks = buildMatcher(mergeActivePacks(bundledPacks, []));
    expect(matcherWithNoPacks.findMatches("Still not over the Red Wedding")).toEqual([]);
  });
});

describe("the automaton's build cost (docs/ARCHITECTURE.md: the tracer bullet measures it)", () => {
  test("building the matcher for the Game of Thrones pack fits in one 8 ms scan slice", () => {
    const activeTermSet = mergeActivePacks(bundledPacks, ["game-of-thrones"]);
    const buildStartMilliseconds = performance.now();
    buildMatcher(activeTermSet);
    const buildMilliseconds = performance.now() - buildStartMilliseconds;
    console.log(`automaton build for game-of-thrones: ${buildMilliseconds.toFixed(3)} ms`);
    expect(buildMilliseconds).toBeLessThan(8);
  });
});

const normalizationCase = loadEvalCase("MT-04");

describe(`${normalizationCase.id}: ${normalizationCase.statement}`, () => {
  test("every text of the case matches despite case, diacritics, ligatures, quotes and spacing", () => {
    const matcher = matcherForCase(normalizationCase.input);
    const caseTexts = stringListField(normalizationCase.input, "texts");
    const expectedIndexes = normalizationCase.expect.matched_text_indexes;
    expect(Array.isArray(expectedIndexes) && expectedIndexes.length > 0).toBe(true);
    const matchedIndexes = caseTexts
      .map((caseText, textIndex) => (matcher.findMatches(caseText).length > 0 ? textIndex : -1))
      .filter((textIndex) => textIndex >= 0);
    expect(matchedIndexes).toEqual(expectedIndexes);
  });
});

describe("weak terms", () => {
  test("a weak term alone never matches, and matches beside a strong term of its pack", () => {
    const matcher = buildMatcher(mergeActivePacks(bundledPacks, ["you-can-see-everything"]));
    expect(matcher.findMatches("Theranos investors settle lawsuit")).toEqual([]);
    const besideStrongTerm = matcher
      .findMatches("Nathan Fielder on Theranos")
      .map((match) => match.term);
    expect(besideStrongTerm).toContain("Theranos");
    expect(besideStrongTerm).toContain("Nathan Fielder");
  });

  test("a weak term does not borrow a strong term from another pack", () => {
    const matcher = buildMatcher(
      mergeActivePacks(bundledPacks, ["you-can-see-everything", "game-of-thrones"]),
    );
    const terms = matcher.findMatches("Theranos and Winterfell").map((match) => match.term);
    expect(terms).toEqual(["Winterfell"]);
  });
});

describe("personal terms", () => {
  test("a personal term blurs alone, even a common word, as a pack of the person's own", () => {
    const activeTermSet = mergeActivePacks(bundledPacks, [], ["noodle"]);
    const matcher = buildMatcher(activeTermSet);
    expect(matcher.findMatches("I got lunch at the new noodle place")).toEqual([
      { term: "noodle", packId: "personal" },
    ]);
  });
});

describe("normalizeText", () => {
  test("its ASCII path gives what the full normalization gives", () => {
    for (const sample of [
      "Jon  Snow\n\tat the `Wall`",
      "  Leading and trailing  ",
      "MIXED Case, punctuation! #Hashtag",
      "line\r\nbreaks\fand\vtabs",
    ]) {
      expect(normalizeText(sample)).toBe(normalizeWithOffsets(sample).normalizedText);
    }
  });
});
