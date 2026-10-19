/**
 * Drafts the curated packs' first appearances (episode-aware scoping, PK-12) for the owner to
 * review. For each curated pack with a Wikidata id, it fetches the show's TVmaze episodes with their
 * guest credits and, for each strong and weak term, the episode its Fandom article names as first
 * seen; it freezes that evidence in evals/fixtures/first-appearances/<pack id>.json, writes the
 * proposals into the pack's first_appearance, and prints the evidence as a table. With
 * --from-fixtures it redraws from the frozen evidence without a request; with --fandom-only it
 * keeps the frozen TVmaze episodes and fetches Fandom again.
 *
 *     node scripts/draft_first_appearances.ts
 *     node scripts/draft_first_appearances.ts --fandom-only
 *     node scripts/draft_first_appearances.ts --from-fixtures
 */
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { parseArgs } from "node:util";
import type { TvmazeEpisode } from "../pipeline/build_pack.ts";
import { fetchFandomFirstTitles, proposeFirstAppearances } from "../pipeline/first_appearances.ts";
import { fetchPackSources } from "../pipeline/pack_sources.ts";
import { validatePack } from "../src/packs/validate.ts";
import { isAtOrBefore, parseEpisode } from "../src/storage/episode-scope.ts";

const repositoryRoot = join(import.meta.dirname, "..");
const packsDirectory = join(repositoryRoot, "packs");
const evidenceDirectory = join(repositoryRoot, "evals/fixtures/first-appearances");
const { values: options } = parseArgs({
  options: {
    "from-fixtures": { type: "boolean", default: false },
    "fandom-only": { type: "boolean", default: false },
  },
});

/**
 * Fandom episode titles that TVmaze writes otherwise, by pack: the reviewer can read and change each.
 * The Sopranos' first episode is "The Sopranos" on its wiki and "Pilot" on TVmaze.
 */
const episodeTitleAliases: Readonly<Record<string, Readonly<Record<string, string>>>> = {
  "the-sopranos": { "The Sopranos": "Pilot" },
};

/**
 * First appearances set by hand where the sources mislead, each with its reason; a hand-set episode
 * is never earlier than the sources' draft, so it can only keep a name blurred longer.
 */
const manualFirstAppearances: Readonly<
  Record<string, Readonly<Record<string, { episode: string; reason: string }>>>
> = {
  "breaking-bad": {
    Heisenberg: {
      episode: "S1E6",
      reason:
        "the alias redirects to Walter White's page; Walter first calls himself Heisenberg in S1E6",
    },
  },
  "game-of-thrones": {
    "Night King": {
      episode: "S4E4",
      reason:
        "Fandom names S4E2; his first clear appearance is S4E4, and the later is the safe one",
    },
  },
};

/** The English Fandom wiki of a show that Wikidata names none for, where its characters live. */
const fandomWikiFallbacks: Readonly<Record<string, string>> = {
  "house-of-the-dragon": "gameofthrones",
};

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
  const fandomWiki = sources.fandom?.wiki_id ?? fandomWikiFallbacks[packId] ?? null;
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
  const frozenEvidence = existsSync(evidencePath)
    ? (JSON.parse(readFileSync(evidencePath, "utf8")) as FirstAppearanceEvidenceFile)
    : undefined;
  const fandomOnlyWiki = frozenEvidence?.fandom_wiki ?? fandomWikiFallbacks[pack.id] ?? null;
  const evidence: FirstAppearanceEvidenceFile =
    options["fandom-only"] && frozenEvidence !== undefined
      ? {
          ...frozenEvidence,
          fandom_wiki: fandomOnlyWiki,
          fandom_first_titles:
            fandomOnlyWiki === null ? {} : await fetchFandomFirstTitles(fandomOnlyWiki, terms),
        }
      : options["from-fixtures"]
        ? frozenEvidence !== undefined
          ? frozenEvidence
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
  const titleAliases = episodeTitleAliases[pack.id] ?? {};
  const fandomTitlesWithAliases = Object.fromEntries(
    Object.entries(evidence.fandom_first_titles).map(([term, title]) => [
      term,
      title === null ? null : (titleAliases[title] ?? title),
    ]),
  );
  const sourcesDraft = proposeFirstAppearances(terms, evidence.episodes, fandomTitlesWithAliases);
  const manualEntries = manualFirstAppearances[pack.id] ?? {};
  for (const [term, manual] of Object.entries(manualEntries)) {
    const sourcesEpisode = parseEpisode(sourcesDraft.proposed[term] ?? "");
    const manualEpisode = parseEpisode(manual.episode);
    if (manualEpisode === undefined)
      throw new Error(`${pack.id}: ${term}'s hand-set episode is malformed`);
    if (sourcesEpisode !== undefined && !isAtOrBefore(sourcesEpisode, manualEpisode)) {
      throw new Error(
        `${pack.id}: ${term}'s hand-set ${manual.episode} is earlier than the sources'`,
      );
    }
  }
  const draft = {
    ...sourcesDraft,
    proposed: {
      ...sourcesDraft.proposed,
      ...Object.fromEntries(
        Object.entries(manualEntries).map(([term, manual]) => [term, manual.episode]),
      ),
    },
    unplaced: sourcesDraft.unplaced.filter((term) => manualEntries[term] === undefined),
  };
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
  const proposedByTerm: Readonly<Record<string, string>> = draft.proposed;
  for (const row of draft.evidence) {
    const fandomCell =
      row.fandomTitle === undefined || row.fandomTitle === null
        ? "—"
        : `${row.fandomTitle} (${row.fandomEpisode ?? "not this show"})`;
    console.log(
      `| ${row.term} | ${row.tvmazeGuestEpisode ?? "—"} | ${fandomCell} | ${proposedByTerm[row.term] ?? "unplaced"}${manualEntries[row.term] === undefined ? "" : ` (by hand: ${manualEntries[row.term]?.reason})`} |`,
    );
  }
}
