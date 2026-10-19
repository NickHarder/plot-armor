/**
 * Pack quality (the brief's evals: curated at least 95% of a checklist, auto at least 70%). A pack
 * covers a checklist name when it blurs the name written alone. PK-04 measures every curated pack;
 * PK-05 generates packs for two checklist titles from structured data frozen on 2026-10-19.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import { parse } from "yaml";
import { generatePack, type RawPackSources } from "../../pipeline/build_pack.ts";
import { loadNegativeCorpusBlocks } from "../../pipeline/negative_corpus.ts";
import { loadPackWordLists } from "../../pipeline/word_lists.ts";
import { bundledPacks } from "../../src/packs/bundled-packs.ts";
import { lintPack } from "../../src/packs/linters.ts";
import { checklistCoverage } from "../../src/packs/quality.ts";
import { validatePack } from "../../src/packs/validate.ts";
import { loadEvalCase, numberField, stringField, stringListField } from "../support/eval-cases.ts";

const repositoryRoot = join(import.meta.dirname, "..", "..");
const curatedCase = loadEvalCase("PK-04");
const autoCase = loadEvalCase("PK-05");
const checklists = parse(
  readFileSync(join(repositoryRoot, stringField(curatedCase.input, "checklists")), "utf8"),
) as Record<string, string[]>;

describe(`${curatedCase.id}: ${curatedCase.statement}`, () => {
  const minimumCoverage = numberField(curatedCase.expect, "min_curated_coverage");
  test.each(bundledPacks.map((pack) => [pack.id, pack] as const))("%s", (packId, pack) => {
    const checklist = checklists[packId];
    expect(checklist, `no checklist for ${packId}`).toBeDefined();
    const coverage = checklistCoverage(pack, checklist ?? []);
    expect(coverage.share, `missed: ${coverage.missed.join(", ")}`).toBeGreaterThanOrEqual(
      minimumCoverage,
    );
  });
});

describe(`${autoCase.id}: ${autoCase.statement}`, () => {
  const wordLists = loadPackWordLists();
  const corpusBlocks = loadNegativeCorpusBlocks(join(repositoryRoot, "evals/pages/negative"));
  const sourcePaths = stringListField(autoCase.input, "pack_sources");
  const checklistPackIds = stringListField(autoCase.input, "checklist_packs");
  test.each(sourcePaths.map((sourcePath, index) => [sourcePath, checklistPackIds[index] ?? ""]))(
    "%s against the %s checklist",
    (sourcePath, checklistPackId) => {
      const sources = JSON.parse(
        readFileSync(join(repositoryRoot, sourcePath), "utf8"),
      ) as RawPackSources;
      const result = generatePack(sources, { wordLists, corpusBlocks, takenPackIds: [] });
      if (!("pack" in result)) throw new Error(`refused: ${result.refusals.join("; ")}`);
      const pack = validatePack(result.pack);
      expect(pack.quality).toBe(stringField(autoCase.expect, "quality"));
      expect(lintPack(pack, wordLists).length).toBe(numberField(autoCase.expect, "lint_problems"));
      const coverage = checklistCoverage(pack, checklists[checklistPackId] ?? []);
      expect(coverage.share, `missed: ${coverage.missed.join(", ")}`).toBeGreaterThanOrEqual(
        numberField(autoCase.expect, "min_auto_coverage"),
      );
    },
  );
});
