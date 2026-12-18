/**
 * The check every pull request to the community packs repository runs (R-28): each file of its
 * packs/ folder against pipeline/community_packs.ts, and each file of its fingerprints/ folder
 * against pipeline/meme_fingerprints.ts, the same checks the daily run applies before signing. A
 * fingerprint file may name a curated pack, a community pack that passes, or a generated pack of
 * the published daily file given with --daily. Prints each file's verdict and exits 1 when any
 * file is refused.
 *
 *     node scripts/check_community_packs.ts --dir ../plot-armor-packs/packs
 *         --fingerprints-dir ../plot-armor-packs/fingerprints --daily daily.json
 */
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { checkCommunityPackFiles } from "../pipeline/community_packs.ts";
import { checkFingerprintFiles } from "../pipeline/meme_fingerprints.ts";
import { loadNegativeCorpusBlocks } from "../pipeline/negative_corpus.ts";
import { loadPackWordLists } from "../pipeline/word_lists.ts";
import { bundledPacks } from "../src/packs/bundled-packs.ts";

const repositoryRoot = join(import.meta.dirname, "..");
const { values: options } = parseArgs({
  options: {
    dir: { type: "string" },
    "fingerprints-dir": { type: "string" },
    daily: { type: "string" },
  },
});

/** Reads the JSON files of a folder, by name; none when the folder is not given or missing. */
function readJsonFiles(directory: string | undefined): { fileName: string; text: string }[] {
  if (directory === undefined || !existsSync(directory)) return [];
  return readdirSync(directory)
    .filter((fileName) => fileName.endsWith(".json"))
    .sort()
    .map((fileName) => ({ fileName, text: readFileSync(join(directory, fileName), "utf8") }));
}

/** Reads the pack ids of a published daily file; none when it is not given or unreadable. */
function packIdsOfDailyFile(dailyPath: string | undefined): string[] {
  if (dailyPath === undefined || !existsSync(dailyPath)) return [];
  try {
    const published = JSON.parse(readFileSync(dailyPath, "utf8")) as { payload: string };
    const payload = JSON.parse(published.payload) as { packs?: { id?: unknown }[] };
    return (payload.packs ?? []).flatMap((pack) => (typeof pack.id === "string" ? [pack.id] : []));
  } catch {
    return [];
  }
}

if (options.dir === undefined || !existsSync(options.dir)) {
  throw new Error("--dir must name the packs repository's packs/ folder");
}
const packsDirectory = resolve(options.dir);
const packFiles = readJsonFiles(packsDirectory);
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
const fingerprintFiles = readJsonFiles(options["fingerprints-dir"]);
const knownPackIds = [
  ...bundledPacks.map((pack) => pack.id),
  ...result.accepted.map((packData) => (packData as { id: string }).id),
  ...packIdsOfDailyFile(options.daily),
];
const fingerprintResult = checkFingerprintFiles(fingerprintFiles, knownPackIds);
for (const titleFingerprints of fingerprintResult.accepted) {
  console.log(
    `passes: fingerprints of ${titleFingerprints.pack_id} (${titleFingerprints.fingerprints.length} pictures)`,
  );
}
for (const refusal of fingerprintResult.refusals) console.log(`refused: ${refusal}`);
if (options["fingerprints-dir"] !== undefined) {
  console.log(
    `check_community_packs: ${fingerprintResult.accepted.length} fingerprint files pass, ${fingerprintResult.refusals.length} refused, of ${fingerprintFiles.length}`,
  );
}
if (result.refusals.length > 0 || fingerprintResult.refusals.length > 0) process.exitCode = 1;
