/**
 * The daily pipeline (docs/PLAN.md, Phases 6 and 7), run by .github/workflows/trending.yml:
 *
 *     node pipeline/run.ts --fetch-to raw.json --fetch-packs-to packs/   fetch the live sources and keep their raw answers
 *     node pipeline/run.ts --from raw.json --packs-from packs/ --trending-out trending.json
 *     node pipeline/run.ts --from raw.json --packs-from packs/ --previous old.json --out site/daily.json
 *     ... --community-from community/packs   add the packs repository's checked community packs
 *     ... --fingerprints-from community/fingerprints --fingerprints-out site/meme-fingerprints.json
 *         sign the community list of spoiler pictures, for the image add-on
 *
 * Trending titles without a curated pack get a generated pack when their sources allow one
 * (pipeline/build_pack.ts); `--previous` reads yesterday's published file so a generated pack
 * cannot lose most of its terms overnight. `--out` signs with PLOT_ARMOR_SIGNING_KEY. The
 * sequence of a daily file is its day as YYYYMMDD, so a newer day always has a higher one.
 */
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { parseArgs } from "node:util";
import { bundledPacks } from "../src/packs/bundled-packs.ts";
import type { Pack } from "../src/packs/pack.ts";
import { validatePack } from "../src/packs/validate.ts";
import {
  attachGeneratedPacks,
  loadPackSourcesDirectory,
  type RawPackSources,
} from "./build_pack.ts";
import { buildTrending, type RawTrendingSources, serializeTrending } from "./build_trending.ts";
import { type CommunityPackFile, checkCommunityPackFiles } from "./community_packs.ts";
import { fandomFirstSeenTermsOf, fetchFandomFirstTitles } from "./first_appearances.ts";
import { checkFingerprintFiles, type FingerprintFile } from "./meme_fingerprints.ts";
import { loadNegativeCorpusBlocks } from "./negative_corpus.ts";
import { fetchPackSources } from "./pack_sources.ts";
import { signDailyPayload, signPayload } from "./sign.ts";
import { fetchTrendingSources } from "./sources.ts";
import { loadPackWordLists } from "./word_lists.ts";

const { values: options } = parseArgs({
  options: {
    "fetch-to": { type: "string" },
    "fetch-packs-to": { type: "string" },
    from: { type: "string" },
    "packs-from": { type: "string" },
    previous: { type: "string" },
    "trending-out": { type: "string" },
    out: { type: "string" },
    "community-from": { type: "string" },
    "fingerprints-from": { type: "string" },
    "fingerprints-out": { type: "string" },
  },
});

/** Reads the pack files of a checkout of the community packs repository's packs/ folder. */
function readCommunityPackFiles(communityDirectory: string | undefined): CommunityPackFile[] {
  if (communityDirectory === undefined || !existsSync(communityDirectory)) return [];
  return readdirSync(communityDirectory)
    .filter((fileName) => fileName.endsWith(".json"))
    .sort()
    .map((fileName) => ({
      fileName,
      text: readFileSync(join(communityDirectory, fileName), "utf8"),
    }));
}

/** Reads the files of a checkout of the packs repository's fingerprints/ folder. */
function readFingerprintFiles(fingerprintsDirectory: string | undefined): FingerprintFile[] {
  if (fingerprintsDirectory === undefined || !existsSync(fingerprintsDirectory)) return [];
  return readdirSync(fingerprintsDirectory)
    .filter((fileName) => fileName.endsWith(".json"))
    .sort()
    .map((fileName) => ({
      fileName,
      text: readFileSync(join(fingerprintsDirectory, fileName), "utf8"),
    }));
}

/** Returns the signing key from PLOT_ARMOR_SIGNING_KEY; nothing is ever published unsigned. */
function signingKeyFromEnvironment(): JsonWebKey {
  const signingKeyText = process.env.PLOT_ARMOR_SIGNING_KEY;
  if (signingKeyText === undefined || signingKeyText.trim() === "") {
    throw new Error(
      "PLOT_ARMOR_SIGNING_KEY is not set; the daily file is never published unsigned",
    );
  }
  return JSON.parse(signingKeyText) as JsonWebKey;
}

/** Writes a file, creating its directory. */
function writeOutput(outputPath: string, contents: string): void {
  mkdirSync(dirname(outputPath), { recursive: true });
  writeFileSync(outputPath, contents);
}

/** Reads the generated packs of a published daily file; none when it is missing or unreadable. */
function previousGeneratedPacks(previousPath: string | undefined): Pack[] {
  if (previousPath === undefined || !existsSync(previousPath)) return [];
  try {
    const published = JSON.parse(readFileSync(previousPath, "utf8")) as { payload: string };
    const payload = JSON.parse(published.payload) as { packs?: unknown[] };
    return (payload.packs ?? []).map((packData) => validatePack(packData));
  } catch {
    return [];
  }
}

const rawSources: RawTrendingSources =
  options.from === undefined
    ? await fetchTrendingSources(new Date().toISOString().slice(0, 10))
    : (JSON.parse(readFileSync(options.from, "utf8")) as RawTrendingSources);
if (options["fetch-to"] !== undefined) {
  writeOutput(options["fetch-to"], `${JSON.stringify(rawSources, null, 2)}\n`);
  console.log(
    `pipeline: raw sources for ${rawSources.latestDay} written to ${options["fetch-to"]}`,
  );
}
const rankedTrending = buildTrending(rawSources, bundledPacks);

const packSources = new Map<string, RawPackSources>();
if (options["packs-from"] !== undefined) {
  for (const [wikidataId, sources] of loadPackSourcesDirectory(options["packs-from"])) {
    packSources.set(wikidataId, sources);
  }
} else {
  for (const suggestion of rankedTrending.titles.filter((title) => title.pack === null)) {
    let sources: RawPackSources; // a source that keeps refusing costs this title its pack today
    try {
      sources = await fetchPackSources(suggestion.wikidata_id);
    } catch (error) {
      console.log(`pipeline: no pack sources for ${suggestion.wikidata_id}: ${String(error)}`);
      continue;
    }
    packSources.set(suggestion.wikidata_id, sources);
    if (options["fetch-packs-to"] !== undefined) {
      writeOutput(
        join(options["fetch-packs-to"], `${suggestion.wikidata_id}.json`),
        `${JSON.stringify(sources, null, 2)}\n`,
      );
    }
  }
}
const generationContext = {
  wordLists: loadPackWordLists(),
  corpusBlocks: loadNegativeCorpusBlocks(join(import.meta.dirname, "..", "evals/pages/negative")),
  takenPackIds: bundledPacks.map((pack) => pack.id),
  previousPacks: previousGeneratedPacks(options.previous),
};
const firstBuild = attachGeneratedPacks(rankedTrending, packSources, generationContext);
if (options["packs-from"] === undefined) {
  // A second pass: each generated TV pack's strong terms are looked up on its Fandom wiki, whose
  // first-seen episode places the main characters no guest list holds (PK-13).
  for (const pack of firstBuild.packs) {
    const sources = packSources.get(pack.wikidata_id);
    const fandomWikiId = sources?.fandom?.wiki_id;
    if (sources === undefined || fandomWikiId === undefined) continue;
    const termsToAsk = fandomFirstSeenTermsOf(pack, sources);
    if (termsToAsk.length === 0) continue;
    let fandomFirstTitles: Record<string, string | null>; // a refusing wiki leaves the guest credits
    try {
      fandomFirstTitles = await fetchFandomFirstTitles(fandomWikiId, termsToAsk);
    } catch (error) {
      console.log(`pipeline: no first-seen episodes for ${pack.wikidata_id}: ${String(error)}`);
      continue;
    }
    const enrichedSources = { ...sources, fandom_first_titles: fandomFirstTitles };
    packSources.set(pack.wikidata_id, enrichedSources);
    if (options["fetch-packs-to"] !== undefined) {
      writeOutput(
        join(options["fetch-packs-to"], `${pack.wikidata_id}.json`),
        `${JSON.stringify(enrichedSources, null, 2)}\n`,
      );
    }
  }
}
const generated =
  options["packs-from"] === undefined
    ? attachGeneratedPacks(rankedTrending, packSources, generationContext)
    : firstBuild;
for (const refusal of generated.refusals) console.log(`pipeline: no pack: ${refusal}`);
const trendingFile = generated.trending;
console.log(
  `pipeline: ${generated.packs.length} packs generated; ${trendingFile.titles.filter((title) => title.pack !== null).length} of ${trendingFile.titles.length} trending titles have a pack`,
);
if (options["trending-out"] !== undefined) {
  writeOutput(options["trending-out"], serializeTrending(trendingFile));
  console.log(
    `pipeline: ${trendingFile.titles.length} trending titles written to ${options["trending-out"]}`,
  );
}
const community = checkCommunityPackFiles(readCommunityPackFiles(options["community-from"]), {
  ...generationContext,
  takenPackIds: [...bundledPacks.map((pack) => pack.id), ...generated.packs.map((pack) => pack.id)],
});
for (const refusal of community.refusals)
  console.log(`pipeline: community pack left out: ${refusal}`);
if (options["community-from"] !== undefined) {
  console.log(`pipeline: ${community.accepted.length} community packs pass their checks`);
}
if (options.out !== undefined) {
  const dailyFile = await signDailyPayload(
    {
      format_version: 2,
      sequence: Number(trendingFile.for_date.replaceAll("-", "")),
      for_date: trendingFile.for_date,
      trending: trendingFile.titles,
      packs: generated.packs,
      community_packs: community.accepted,
    },
    signingKeyFromEnvironment(),
  );
  writeOutput(options.out, dailyFile);
  console.log(`pipeline: signed daily file for ${trendingFile.for_date} written to ${options.out}`);
}
if (options["fingerprints-out"] !== undefined) {
  const knownPackIds = [
    ...bundledPacks.map((pack) => pack.id),
    ...generated.packs.map((pack) => pack.id),
    ...community.accepted.map((packData) => (packData as { id: string }).id),
  ];
  const fingerprints = checkFingerprintFiles(
    readFingerprintFiles(options["fingerprints-from"]),
    knownPackIds,
  );
  for (const refusal of fingerprints.refusals)
    console.log(`pipeline: fingerprint file left out: ${refusal}`);
  const fingerprintsFile = await signPayload(
    {
      format_version: 1,
      sequence: Number(trendingFile.for_date.replaceAll("-", "")),
      for_date: trendingFile.for_date,
      titles: fingerprints.accepted,
    },
    signingKeyFromEnvironment(),
  );
  writeOutput(options["fingerprints-out"], fingerprintsFile);
  console.log(
    `pipeline: ${fingerprints.accepted.length} fingerprint files signed into ${options["fingerprints-out"]}`,
  );
}
