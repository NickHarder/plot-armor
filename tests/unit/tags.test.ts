/** MT-07: names run together in hashtags and handles, joined by hyphens, and in the plural. */
import { describe, expect, test } from "vitest";
import { buildMatcher } from "../../src/matcher/matcher.ts";
import { mergeActivePacks } from "../../src/packs/active-term-set.ts";
import { bundledPacks } from "../../src/packs/bundled-packs.ts";
import { loadEvalCase, numberField, stringListField } from "../support/eval-cases.ts";

const tagsCase = loadEvalCase("MT-07");

describe(`${tagsCase.id}: ${tagsCase.statement}`, () => {
  const activePackIds = stringListField(tagsCase.input, "active_packs");
  const matcher = buildMatcher(mergeActivePacks(bundledPacks, activePackIds));
  const matching = stringListField(tagsCase.input, "matching_texts");
  const others = stringListField(tagsCase.input, "other_texts");

  test("the case holds as many texts as it says", () => {
    expect(matching).toHaveLength(numberField(tagsCase.expect, "matched"));
    expect(others).toHaveLength(numberField(tagsCase.expect, "unmatched"));
  });

  test.each(matching)("%s matches", (text) => {
    expect(matcher.findFirstMatch(text)).toBeDefined();
  });

  test.each(others)("%s does not", (text) => {
    expect(matcher.findFirstMatch(text)).toBeUndefined();
  });

  test("a team whose scores are hidden matches in a tag only beside a score", () => {
    const scoreMatcher = buildMatcher(
      mergeActivePacks(bundledPacks, [], [], [], {}, ["Aston Villa"]),
    );
    expect(scoreMatcher.findFirstMatch("#AstonVilla 2-1")).toBeDefined();
    expect(scoreMatcher.findFirstMatch("#AstonVilla kit launch")).toBeUndefined();
  });
});
