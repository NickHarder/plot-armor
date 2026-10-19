/**
 * PK-01 and the pack linters (DQ-06): a common English word is never a strong term, and a trigger
 * that is a common word must need context. Every bundled pack passes them.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import { loadPackWordLists } from "../../pipeline/word_lists.ts";
import { bundledPacks } from "../../src/packs/bundled-packs.ts";
import {
  findCommonWordStrongTerms,
  lintPack,
  parseCommonWordList,
} from "../../src/packs/linters.ts";
import { resolvePackEntry } from "../../src/packs/resolve.ts";
import { loadEvalCase, stringListField } from "../support/eval-cases.ts";

const commonWordListPath = join(
  import.meta.dirname,
  "..",
  "..",
  "packs",
  "common-english-words.txt",
);
const commonWords = parseCommonWordList(readFileSync(commonWordListPath, "utf8"));

const commonWordCase = loadEvalCase("PK-01");

describe(`${commonWordCase.id}: ${commonWordCase.statement}`, () => {
  test("the common words are rejected and the full name is accepted", () => {
    const strongTerms = stringListField(commonWordCase.input, "pack_strong_terms");
    const rejectedTerms = findCommonWordStrongTerms(strongTerms, commonWords);
    const acceptedTerms = strongTerms.filter((term) => !rejectedTerms.includes(term));
    expect(rejectedTerms).toEqual(stringListField(commonWordCase.expect, "rejected"));
    expect(acceptedTerms).toEqual(stringListField(commonWordCase.expect, "accepted"));
  });
});

describe("the common-word list", () => {
  test("holds about 10,000 lowercase words and none of the comment lines", () => {
    expect(commonWords.size).toBeGreaterThan(9000);
    expect(commonWords.has("snow")).toBe(true);
    expect(commonWords.has("hodor")).toBe(false);
    expect(
      [...commonWords].every((word) => word === word.toLowerCase() && !word.startsWith("#")),
    ).toBe(true);
  });
});

describe("pack linters", () => {
  test("every bundled pack passes every linter", () => {
    const problemsByPack = bundledPacks.map((pack) => ({
      packId: pack.id,
      problems: lintPack(pack, loadPackWordLists()),
    }));
    expect(problemsByPack.filter((entry) => entry.problems.length > 0)).toEqual([]);
  });

  test("a common-word trigger that does not need context is a problem", () => {
    const gameOfThronesPack = bundledPacks.find((pack) => pack.id === "game-of-thrones");
    expect(gameOfThronesPack).toBeDefined();
    if (gameOfThronesPack === undefined) return;
    const packWithoutContextRule = { ...gameOfThronesPack, requireContextFor: [] };
    const problems = lintPack(packWithoutContextRule, { commonWords, slurHashes: new Set() });
    expect(problems.some((problem) => problem.includes("GoT"))).toBe(true);
  });

  test("five curated packs are bundled, each found by its title and its aliases", () => {
    expect(bundledPacks.length).toBe(5);
    for (const pack of bundledPacks) {
      for (const name of [pack.title, ...pack.aliases]) {
        expect(resolvePackEntry(name, bundledPacks)?.packId, name).toBe(pack.id);
      }
    }
  });
});
