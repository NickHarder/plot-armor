/**
 * Hidden scores (MT-06): a score pack's team matches only beside a score or a result word.
 */
import { expect, test } from "vitest";
import { buildMatcher } from "../../src/matcher/matcher.ts";
import { holdsScore } from "../../src/matcher/scores.ts";
import { scorePackOf } from "../../src/packs/active-term-set.ts";
import { loadEvalCase, numberField, stringField, stringListField } from "../support/eval-cases.ts";

const scoreCase = loadEvalCase("MT-06");

test(`${scoreCase.id}: ${scoreCase.statement}`, () => {
  const matcher = buildMatcher({
    formatVersion: 1,
    packs: [scorePackOf(stringField(scoreCase.input, "team"))],
  });
  const withScore = stringListField(scoreCase.input, "holds_score");
  const withoutScore = stringListField(scoreCase.input, "holds_no_score");
  expect(withScore.filter((text) => matcher.findMatches(text).length > 0)).toHaveLength(
    numberField(scoreCase.expect, "matched"),
  );
  expect(withoutScore.filter((text) => matcher.findMatches(text).length === 0)).toHaveLength(
    numberField(scoreCase.expect, "unmatched"),
  );
  for (const text of withoutScore) expect(holdsScore(text), text).toBe(false);
});
