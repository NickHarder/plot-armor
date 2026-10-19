/**
 * The daily pipeline (docs/PLAN.md, Phase 6), run by .github/workflows/trending.yml:
 *
 *     node pipeline/run.ts --fetch-to raw.json            fetch the live sources and keep their raw answers
 *     node pipeline/run.ts --from raw.json --trending-out trending.json
 *     node pipeline/run.ts --from raw.json --out site/daily.json      sign with SPOILER_GUARD_SIGNING_KEY
 *
 * The sequence of a daily file is its day as YYYYMMDD, so a newer day always has a higher one.
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { parseArgs } from "node:util";
import { bundledPacks } from "../src/packs/bundled-packs.ts";
import { buildTrending, type RawTrendingSources, serializeTrending } from "./build_trending.ts";
import { signDailyPayload } from "./sign.ts";
import { fetchTrendingSources } from "./sources.ts";

const { values: options } = parseArgs({
  options: {
    "fetch-to": { type: "string" },
    from: { type: "string" },
    "trending-out": { type: "string" },
    out: { type: "string" },
  },
});

/** Writes a file, creating its directory. */
function writeOutput(outputPath: string, contents: string): void {
  mkdirSync(dirname(outputPath), { recursive: true });
  writeFileSync(outputPath, contents);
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
const trendingFile = buildTrending(rawSources, bundledPacks);
if (options["trending-out"] !== undefined) {
  writeOutput(options["trending-out"], serializeTrending(trendingFile));
  console.log(
    `pipeline: ${trendingFile.titles.length} trending titles written to ${options["trending-out"]}`,
  );
}
if (options.out !== undefined) {
  const signingKeyText = process.env.SPOILER_GUARD_SIGNING_KEY;
  if (signingKeyText === undefined || signingKeyText.trim() === "") {
    throw new Error(
      "SPOILER_GUARD_SIGNING_KEY is not set; the daily file is never published unsigned",
    );
  }
  const dailyFile = await signDailyPayload(
    {
      format_version: 1,
      sequence: Number(trendingFile.for_date.replaceAll("-", "")),
      for_date: trendingFile.for_date,
      trending: trendingFile.titles,
    },
    JSON.parse(signingKeyText) as JsonWebKey,
  );
  writeOutput(options.out, dailyFile);
  console.log(`pipeline: signed daily file for ${trendingFile.for_date} written to ${options.out}`);
}
