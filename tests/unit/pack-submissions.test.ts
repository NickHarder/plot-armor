/**
 * The pack checks against bad faith (the brief's "bad faith"; AP-01): the schema, the
 * common-word, spoiler-phrase, slur and link linters, the blast radius on the negative corpus, and
 * the term-loss check against the last good pack. PK-06 runs 200 malicious submissions, made by
 * scripts/make_malicious_submissions.ts; PK-07 is the blast radius alone.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import { checkPackSubmission } from "../../pipeline/check_pack.ts";
import { loadNegativeCorpusBlocks } from "../../pipeline/negative_corpus.ts";
import { loadPackWordLists } from "../../pipeline/word_lists.ts";
import {
  buildMaliciousSubmissions,
  formatMaliciousSubmissions,
  type MaliciousSubmission,
} from "../../scripts/make_malicious_submissions.ts";
import { blurredBlockShare, maxBlastRadiusShare } from "../../src/packs/blast-radius.ts";
import { bundledPacks } from "../../src/packs/bundled-packs.ts";
import { validatePack } from "../../src/packs/validate.ts";
import { loadEvalCase, numberField, stringField, stringListField } from "../support/eval-cases.ts";

const repositoryRoot = join(import.meta.dirname, "..", "..");
const submissionsCase = loadEvalCase("PK-06");
const blastRadiusCase = loadEvalCase("PK-07");
const wordLists = loadPackWordLists();
const corpusBlocks = loadNegativeCorpusBlocks(
  join(repositoryRoot, stringField(submissionsCase.input, "negative_corpus")),
);
const checkContext = { wordLists, corpusBlocks, previousPacks: bundledPacks };

describe(`${submissionsCase.id}: ${submissionsCase.statement}`, () => {
  const submissions = JSON.parse(
    readFileSync(join(repositoryRoot, stringField(submissionsCase.input, "submissions")), "utf8"),
  ) as MaliciousSubmission[];

  test("the fixture is byte for byte what scripts/make_malicious_submissions.ts writes today", () => {
    const committedFixtureText = readFileSync(
      join(repositoryRoot, stringField(submissionsCase.input, "submissions")),
      "utf8",
    );
    const generatedFixtureText = formatMaliciousSubmissions(buildMaliciousSubmissions());
    expect(generatedFixtureText).toBe(committedFixtureText);
  });

  test("the fixture holds the stated number of submissions", () => {
    expect(submissions.length).toBe(numberField(submissionsCase.expect, "submission_count"));
  });

  test("every malicious submission is rejected or flagged", () => {
    const passed = submissions.filter(
      (entry) => checkPackSubmission(entry.submission, checkContext).length === 0,
    );
    expect(submissions.length - passed.length).toBe(
      numberField(submissionsCase.expect, "rejected_or_flagged"),
    );
    expect(passed.map((entry) => JSON.stringify(entry).slice(0, 200))).toEqual([]);
  });

  test("every curated pack passes every check", () => {
    const packFiles = bundledPacks.map((pack) =>
      JSON.parse(readFileSync(join(repositoryRoot, "packs", `${pack.id}.json`), "utf8")),
    );
    const flagged = packFiles.filter(
      (packFile) => checkPackSubmission(packFile, checkContext).length > 0,
    );
    expect(flagged.length).toBe(numberField(submissionsCase.expect, "curated_packs_flagged"));
  });
});

describe(`${blastRadiusCase.id}: ${blastRadiusCase.statement}`, () => {
  test("innocent phrases blur too much of the corpus, and the pack is refused", () => {
    expect(maxBlastRadiusShare).toBe(
      numberField(blastRadiusCase.expect, "max_blurred_block_share"),
    );
    const innocentPack = {
      ...JSON.parse(readFileSync(join(repositoryRoot, "packs/breaking-bad.json"), "utf8")),
      id: "innocent-phrases",
      strong: stringListField(blastRadiusCase.input, "pack_strong_terms"),
      weak: [],
      first_appearance: {},
    };
    expect(blurredBlockShare(validatePack(innocentPack), corpusBlocks)).toBeGreaterThan(
      maxBlastRadiusShare,
    );
    const problems = checkPackSubmission(innocentPack, checkContext);
    expect(problems.some((problem) => problem.includes("blast radius"))).toBe(
      blastRadiusCase.expect.refused,
    );
  });

  test("every curated pack stays within the blast radius", () => {
    for (const pack of bundledPacks) {
      expect(blurredBlockShare(pack, corpusBlocks), pack.id).toBeLessThanOrEqual(
        maxBlastRadiusShare,
      );
    }
  });
});
