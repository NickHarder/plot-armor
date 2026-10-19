/**
 * The check every pull request to the community packs repository runs (R-28): each file of its
 * packs/ folder against pipeline/community_packs.ts, the same check the daily run applies before
 * signing. Prints each file's verdict and exits 1 when any file is refused.
 *
 *     node scripts/check_community_packs.ts --dir ../shield-guard-packs/packs
 */
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { checkCommunityPackFiles } from "../pipeline/community_packs.ts";
import { loadNegativeCorpusBlocks } from "../pipeline/negative_corpus.ts";
import { loadPackWordLists } from "../pipeline/word_lists.ts";
import { bundledPacks } from "../src/packs/bundled-packs.ts";

const repositoryRoot = join(import.meta.dirname, "..");
const { values: options } = parseArgs({ options: { dir: { type: "string" } } });
if (options.dir === undefined || !existsSync(options.dir)) {
  throw new Error("--dir must name the packs repository's packs/ folder");
}
const packsDirectory = resolve(options.dir);
const packFiles = readdirSync(packsDirectory)
  .filter((fileName) => fileName.endsWith(".json"))
  .sort()
  .map((fileName) => ({ fileName, text: readFileSync(join(packsDirectory, fileName), "utf8") }));
const result = checkCommunityPackFiles(packFiles, {
  wordLists: loadPackWordLists(),
  corpusBlocks: loadNegativeCorpusBlocks(join(repositoryRoot, "evals/pages/negative")),
  previousPacks: [],
  takenPackIds: bundledPacks.map((pack) => pack.id),
});
for (const packData of result.accepted) {
  console.log(`passes: ${(packData as { id: string }).id}`);
}
for (const refusal of result.refusals) console.log(`refused: ${refusal}`);
console.log(
  `check_community_packs: ${result.accepted.length} pass, ${result.refusals.length} refused, of ${packFiles.length} files`,
);
if (result.refusals.length > 0) process.exitCode = 1;
