/**
 * MT-05: the brief's worked example for You Can See Everything. The ending headline and the review
 * card blur; a weak term alone (Theranos, Holmes) leaves the lawsuit and the stage play visible.
 */
import { describe, expect, test } from "vitest";
import { buildMatcher } from "../../src/matcher/matcher.ts";
import { mergeActivePacks } from "../../src/packs/active-term-set.ts";
import { bundledPacks } from "../../src/packs/bundled-packs.ts";
import { loadEvalCase, stringListField } from "../support/eval-cases.ts";

const workedExampleCase = loadEvalCase("MT-05");

describe(`${workedExampleCase.id}: ${workedExampleCase.statement}`, () => {
  test("the matched and unmatched texts are exactly the brief's", () => {
    const activePackIds = stringListField(workedExampleCase.input, "active_packs");
    const matcher = buildMatcher(mergeActivePacks(bundledPacks, activePackIds));
    const caseTexts = stringListField(workedExampleCase.input, "texts");
    const matchedIndexes = caseTexts
      .map((caseText, textIndex) => (matcher.findMatches(caseText).length > 0 ? textIndex : -1))
      .filter((textIndex) => textIndex >= 0);
    const unmatchedIndexes = caseTexts
      .map((_caseText, textIndex) => textIndex)
      .filter((textIndex) => !matchedIndexes.includes(textIndex));
    expect(matchedIndexes).toEqual(workedExampleCase.expect.matched_text_indexes);
    expect(unmatchedIndexes).toEqual(workedExampleCase.expect.unmatched_text_indexes);
  });
});
