/**
 * Fetches and freezes the sources of generated packs (evals/fixtures/packs/<Wikidata id>.json):
 * the pack-quality titles (PK-05) and every trending title of the frozen trending fixture that
 * has no curated pack (TR-02).
 *
 *     node scripts/fetch_pack_sources.ts [Q-ids...]
 *     node scripts/fetch_pack_sources.ts --out evals/fixtures/performance/pack-sources Q-ids...
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { fetchPackSources } from "../pipeline/pack_sources.ts";

const repositoryRoot = join(import.meta.dirname, "..");
const { values: options, positionals: requestedIds } = parseArgs({
  options: { out: { type: "string", default: "evals/fixtures/packs" } },
  allowPositionals: true,
});
const outputDirectory = join(repositoryRoot, options.out);
const qualityTitles = ["Q23572", "Q1079"];
const frozenTrending = JSON.parse(
  readFileSync(join(repositoryRoot, "evals/fixtures/trending/expected-trending.json"), "utf8"),
) as { titles: { pack: string | null; wikidata_id: string }[] };
const wikidataIds =
  requestedIds.length > 0
    ? requestedIds
    : [
        ...qualityTitles,
        ...frozenTrending.titles
          .filter((title) => title.pack === null)
          .map((title) => title.wikidata_id),
      ];

mkdirSync(outputDirectory, { recursive: true });
for (const wikidataId of wikidataIds) {
  const sources = await fetchPackSources(wikidataId);
  writeFileSync(
    join(outputDirectory, `${wikidataId}.json`),
    `${JSON.stringify(sources, null, 2)}\n`,
  );
  console.log(
    `fetch_pack_sources: ${wikidataId} ${sources.label}: ${sources.characters.length} Wikidata characters, TVmaze ${sources.tvmaze === null ? "none" : `${sources.tvmaze.episodes.length} episodes`}, Fandom ${sources.fandom === null ? "none" : `${sources.fandom.ranked.length} articles`}`,
  );
}
