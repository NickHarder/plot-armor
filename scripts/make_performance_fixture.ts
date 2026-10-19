/**
 * Writes the twenty-pack set of PF-01 (evals/fixtures/performance/daily.json): a daily file signed
 * with the test key that carries 15 packs generated from frozen sources (evals/fixtures/packs/ and
 * evals/fixtures/performance/pack-sources/), which with the 5 curated packs make 20. The output is
 * the same on every run.
 *
 *     node scripts/make_performance_fixture.ts
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { generatePack, loadPackSourcesDirectory, type PackFile } from "../pipeline/build_pack.ts";
import { loadNegativeCorpusBlocks } from "../pipeline/negative_corpus.ts";
import { signDailyPayload } from "../pipeline/sign.ts";
import { loadPackWordLists } from "../pipeline/word_lists.ts";
import { bundledPacks } from "../src/packs/bundled-packs.ts";

const repositoryRoot = join(import.meta.dirname, "..");
const generatedPackCount = 15;
const sources = [
  ...loadPackSourcesDirectory(join(repositoryRoot, "evals/fixtures/packs")).values(),
  ...loadPackSourcesDirectory(
    join(repositoryRoot, "evals/fixtures/performance/pack-sources"),
  ).values(),
];
const context = {
  wordLists: loadPackWordLists(),
  corpusBlocks: loadNegativeCorpusBlocks(join(repositoryRoot, "evals/pages/negative")),
};
const takenPackIds = bundledPacks.map((pack) => pack.id);
const packs: PackFile[] = [];
for (const packSources of sources) {
  const result = generatePack(packSources, { ...context, takenPackIds });
  if (!("pack" in result)) continue;
  packs.push(result.pack);
  takenPackIds.push(result.pack.id);
}
if (packs.length < generatedPackCount) {
  throw new Error(`only ${packs.length} packs could be generated, not ${generatedPackCount}`);
}
const chosenPacks = packs.slice(0, generatedPackCount);
const { purpose: _purpose, ...testPrivateKey } = JSON.parse(
  readFileSync(join(repositoryRoot, "tests/fixtures/test-signing-private-key.json"), "utf8"),
) as JsonWebKey & { purpose?: string };
const dailyFile = await signDailyPayload(
  {
    format_version: 2,
    sequence: 20261018,
    for_date: "2026-10-18",
    // PF-01 reads only the packs; the suggestions are there because the schema requires them.
    trending: chosenPacks.map((pack) => ({
      title: pack.title,
      genre: "tv",
      pack: pack.id,
      wikidata_id: pack.wikidata_id,
    })),
    packs: chosenPacks,
  },
  testPrivateKey,
);
mkdirSync(join(repositoryRoot, "evals/fixtures/performance"), { recursive: true });
writeFileSync(join(repositoryRoot, "evals/fixtures/performance/daily.json"), dailyFile);
console.log(
  `make_performance_fixture: ${chosenPacks.length} generated packs (${chosenPacks.map((pack) => pack.id).join(", ")}), ${Math.round(dailyFile.length / 1024)} KB`,
);
