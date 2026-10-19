/**
 * Drafts the curated packs' first appearances (episode-aware scoping, PK-12) for the owner to
 * review. For each curated pack with a Wikidata id, it fetches the show's TVmaze episodes with their
 * guest credits and, for each strong and weak term, the episode its Fandom article names as first
 * seen; it freezes that evidence in evals/fixtures/first-appearances/<pack id>.json, writes the
 * proposals into the pack's first_appearance, and prints the evidence as a table. With
 * --from-fixtures it redraws from the frozen evidence without a request.
 *
 *     node scripts/draft_first_appearances.ts
 *     node scripts/draft_first_appearances.ts --from-fixtures
 */
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { parseArgs } from "node:util";
import type { TvmazeEpisode } from "../pipeline/build_pack.ts";
import { fetchFandomFirstTitles, proposeFirstAppearances } from "../pipeline/first_appearances.ts";
import { fetchPackSources } from "../pipeline/pack_sources.ts";
import { validatePack } from "../src/packs/validate.ts";

const repositoryRoot = join(import.meta.dirname, "..");
const packsDirectory = join(repositoryRoot, "packs");
const evidenceDirectory = join(repositoryRoot, "evals/fixtures/first-appearances");
const { values: options } = parseArgs({
  options: { "from-fixtures": { type: "boolean", default: false } },
});

/** The frozen evidence for one pack. */
interface FirstAppearanceEvidenceFile {
  readonly pack_id: string;
  readonly wikidata_id: string;
  readonly tvmaze_show_id: string | null;
  readonly fandom_wiki: string | null;
  readonly episodes: readonly TvmazeEpisode[];
  readonly fandom_first_titles: Readonly<Record<string, string | null>>;
}

/** Fetches one pack's evidence from TVmaze and Fandom. */
async function fetchEvidence(
  packId: string,
  wikidataId: string,
  terms: readonly string[],
): Promise<FirstAppearanceEvidenceFile> {
  const sources = await fetchPackSources(wikidataId);
  const fandomWiki = sources.fandom?.wiki_id ?? null;
  return {
    pack_id: packId,
    wikidata_id: wikidataId,
    tvmaze_show_id: sources.tvmaze?.show_id ?? null,
    fandom_wiki: fandomWiki,
    episodes: sources.tvmaze?.episodes ?? [],
    fandom_first_titles: fandomWiki === null ? {} : await fetchFandomFirstTitles(fandomWiki, terms),
  };
}

mkdirSync(evidenceDirectory, { recursive: true });
const packFileNames = readdirSync(packsDirectory).filter(
  (fileName) => fileName.endsWith(".json") && fileName !== "schema.json",
);
for (const packFileName of packFileNames) {
  const packPath = join(packsDirectory, packFileName);
  const packData = JSON.parse(readFileSync(packPath, "utf8")) as Record<string, unknown>;
  const pack = validatePack(packData);
  if (pack.wikidataId === undefined) continue;
  const terms = [...new Set([...pack.strong, ...pack.weak])];
  const evidencePath = join(evidenceDirectory, `${pack.id}.json`);
  const evidence: FirstAppearanceEvidenceFile = options["from-fixtures"]
    ? existsSync(evidencePath)
      ? (JSON.parse(readFileSync(evidencePath, "utf8")) as FirstAppearanceEvidenceFile)
      : {
          pack_id: pack.id,
          wikidata_id: pack.wikidataId,
          tvmaze_show_id: null,
          fandom_wiki: null,
          episodes: [],
          fandom_first_titles: {},
        }
    : await fetchEvidence(pack.id, pack.wikidataId, terms);
  if (!options["from-fixtures"]) {
    writeFileSync(evidencePath, `${JSON.stringify(evidence, null, 2)}\n`);
  }
  if (evidence.episodes.length === 0) {
    console.log(`\n${pack.title}: no TVmaze episodes, nothing drafted`);
    continue;
  }
  const draft = proposeFirstAppearances(terms, evidence.episodes, evidence.fandom_first_titles);
  // The first appearance sits after exclude_phrases, as the schema orders the fields.
  const { first_appearance: _previous, credit, ...fieldsBefore } = packData;
  const updatedPackData = {
    ...fieldsBefore,
    ...(Object.keys(draft.proposed).length === 0 ? {} : { first_appearance: draft.proposed }),
    ...(credit === undefined ? {} : { credit }),
  };
  validatePack(updatedPackData);
  writeFileSync(packPath, `${JSON.stringify(updatedPackData, null, 2)}\n`);
  console.log(
    `\n${pack.title}: ${Object.keys(draft.proposed).length} placed, ${draft.unplaced.length} unplaced`,
  );
  console.log("| Term | TVmaze guest | Fandom first seen | Proposed |");
  console.log("|---|---|---|---|");
  for (const row of draft.evidence) {
    const fandomCell =
      row.fandomTitle === undefined || row.fandomTitle === null
        ? "—"
        : `${row.fandomTitle} (${row.fandomEpisode ?? "not this show"})`;
    console.log(
      `| ${row.term} | ${row.tvmazeGuestEpisode ?? "—"} | ${fandomCell} | ${row.proposed ?? "unplaced"} |`,
    );
  }
}
