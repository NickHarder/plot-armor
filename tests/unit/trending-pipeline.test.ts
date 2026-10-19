/**
 * The trending pipeline (docs/ARCHITECTURE.md, components): ranks film and TV articles by their
 * pageview spike with recency decay, ties broken alphabetically, matches each to a pack by its
 * Wikidata id, and writes only a title, a genre, a pack and an id. TR-01 and TR-03 run it on raw
 * source answers frozen on 2026-10-19; the small cases below pin the formula itself.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import {
  attachGeneratedPacks,
  generatePack,
  loadPackSourcesDirectory,
  type RawPackSources,
} from "../../pipeline/build_pack.ts";
import {
  buildTrending,
  type RawTrendingSources,
  serializeTrending,
} from "../../pipeline/build_trending.ts";
import { fandomFirstSeenTermsOf } from "../../pipeline/first_appearances.ts";
import { loadNegativeCorpusBlocks } from "../../pipeline/negative_corpus.ts";
import { loadPackWordLists } from "../../pipeline/word_lists.ts";
import { bundledPacks } from "../../src/packs/bundled-packs.ts";
import { loadEvalCase, numberField, stringField, stringListField } from "../support/eval-cases.ts";

const repositoryRoot = join(import.meta.dirname, "..", "..");
const byteIdenticalCase = loadEvalCase("TR-01");
const fieldsCase = loadEvalCase("TR-03");

/** Reads the frozen raw sources. */
function frozenSources(): RawTrendingSources {
  const fixtureDirectory = join(repositoryRoot, stringField(byteIdenticalCase.input, "fixtures"));
  return JSON.parse(
    readFileSync(join(fixtureDirectory, "raw-sources.json"), "utf8"),
  ) as RawTrendingSources;
}

describe(`${byteIdenticalCase.id}: ${byteIdenticalCase.statement}`, () => {
  test("the output from the frozen sources is the frozen expected file, byte for byte", () => {
    const expectedText = readFileSync(
      join(repositoryRoot, stringField(byteIdenticalCase.expect, "output_matches")),
      "utf8",
    );
    const firstRun = serializeTrending(buildTrending(frozenSources(), bundledPacks));
    const secondRun = serializeTrending(buildTrending(frozenSources(), bundledPacks));
    expect(firstRun).toBe(secondRun);
    expect(firstRun).toBe(expectedText);
  });
});

describe(`${fieldsCase.id}: ${fieldsCase.statement}`, () => {
  test("every suggestion carries only the allowed fields, and some suggestions exist", () => {
    const allowedFields = stringListField(fieldsCase.expect, "suggestion_fields_allowed");
    const trending = buildTrending(frozenSources(), bundledPacks);
    expect(trending.titles.length).toBeGreaterThan(5);
    for (const suggestion of trending.titles) {
      expect(
        Object.keys(suggestion).every((field) => allowedFields.includes(field)),
        JSON.stringify(suggestion),
      ).toBe(true);
    }
  });
});

/** Builds small raw sources: one day's views per article, the same baseline on the four days before. */
function syntheticSources(
  articles: {
    title: string;
    description: string;
    latestViews: number;
    baselineViews: number;
    item: string;
  }[],
): RawTrendingSources {
  const days = [
    "2026-10-18",
    "2026-10-17",
    "2026-10-16",
    "2026-10-15",
    "2026-10-14",
    "2026-10-13",
    "2026-10-12",
  ];
  return {
    latestDay: "2026-10-18",
    pageviewsByDay: Object.fromEntries(
      days.map((day, dayIndex) => [
        day,
        articles.map((article) => ({
          article: article.title.replaceAll(" ", "_"),
          views: dayIndex === 0 ? article.latestViews : article.baselineViews,
        })),
      ]),
    ),
    summaries: Object.fromEntries(
      articles.map((article) => [
        article.title.replaceAll(" ", "_"),
        { title: article.title, description: article.description, wikibaseItem: article.item },
      ]),
    ),
    airingShowNames: [],
  };
}

describe("the ranking formula", () => {
  test("the bigger spike ranks first; equal scores are ordered by title; non-film, non-TV articles are dropped", () => {
    const trending = buildTrending(
      syntheticSources([
        {
          title: "Zeta Show",
          description: "American TV series",
          latestViews: 5000,
          baselineViews: 500,
          item: "Q3",
        },
        {
          title: "Alpha Show",
          description: "American TV series",
          latestViews: 5000,
          baselineViews: 500,
          item: "Q2",
        },
        {
          title: "Big Film",
          description: "2026 film by someone",
          latestViews: 90000,
          baselineViews: 1000,
          item: "Q1",
        },
        {
          title: "A Politician",
          description: "American politician",
          latestViews: 99000,
          baselineViews: 100,
          item: "Q4",
        },
      ]),
      bundledPacks,
    );
    expect(trending.titles.map((suggestion) => suggestion.title)).toEqual([
      "Big Film",
      "Alpha Show",
      "Zeta Show",
    ]);
    expect(trending.titles.map((suggestion) => suggestion.genre)).toEqual(["film", "tv", "tv"]);
  });

  test("a person whose description mentions film work is not a film", () => {
    const trending = buildTrending(
      syntheticSources([
        {
          title: "Some Composer",
          description: "Indian film composer",
          latestViews: 9000,
          baselineViews: 100,
          item: "Q11",
        },
        {
          title: "Some Director",
          description: "American film director and producer",
          latestViews: 9000,
          baselineViews: 100,
          item: "Q12",
        },
        {
          title: "A Festival",
          description: "Annual film festival in France",
          latestViews: 9000,
          baselineViews: 100,
          item: "Q13",
        },
        {
          title: "Real Film",
          description: "2026 film by Some Director",
          latestViews: 3000,
          baselineViews: 100,
          item: "Q14",
        },
      ]),
      bundledPacks,
    );
    expect(trending.titles.map((suggestion) => suggestion.title)).toEqual(["Real Film"]);
  });

  test("a title is matched to its pack by Wikidata id, and a title with no pack says so", () => {
    const trending = buildTrending(
      syntheticSources([
        {
          title: "Game of Thrones",
          description: "American fantasy drama TV series",
          latestViews: 8000,
          baselineViews: 1000,
          item: "Q23572",
        },
        {
          title: "Some New Show",
          description: "American TV series",
          latestViews: 4000,
          baselineViews: 1000,
          item: "Q999999999",
        },
      ]),
      bundledPacks,
    );
    expect(trending.titles).toEqual([
      { title: "Game of Thrones", genre: "tv", pack: "game-of-thrones", wikidata_id: "Q23572" },
      { title: "Some New Show", genre: "tv", pack: null, wikidata_id: "Q999999999" },
    ]);
  });
});

const coverageCase = loadEvalCase("TR-02");

describe(`${coverageCase.id}: ${coverageCase.statement}`, () => {
  test("the frozen suggestions with a pack, curated or generated, reach the share", () => {
    const withPacks = attachGeneratedPacks(
      buildTrending(frozenSources(), bundledPacks),
      loadPackSourcesDirectory(
        join(repositoryRoot, stringField(coverageCase.input, "pack_sources")),
      ),
      {
        wordLists: loadPackWordLists(),
        corpusBlocks: loadNegativeCorpusBlocks(join(repositoryRoot, "evals/pages/negative")),
        takenPackIds: bundledPacks.map((pack) => pack.id),
      },
    );
    const titlesWithoutPack = withPacks.trending.titles
      .filter((title) => title.pack === null)
      .map((title) => title.title);
    const share =
      (withPacks.trending.titles.length - titlesWithoutPack.length) /
      withPacks.trending.titles.length;
    expect(share, `no pack: ${titlesWithoutPack.join(", ")}`).toBeGreaterThanOrEqual(
      numberField(coverageCase.expect, "min_suggested_titles_with_pack_share"),
    );
  });

  test("a film named only by Wikipedia's cast list gets a pack, credited to Wikipedia", () => {
    const result = generatePack(
      {
        wikidata_id: "Q999999990",
        label: "Lantern Road",
        aliases: [],
        characters: [],
        tvmaze: null,
        fandom: null,
        wikipedia: {
          article: "Lantern Road (film)",
          cast_characters: [
            "Nora Vance",
            "Tomas Reyes",
            "Callum Ashby",
            "Ines Okafor",
            "Harlan Pike",
            "Marisol Quint",
          ],
        },
      },
      {
        wordLists: loadPackWordLists(),
        corpusBlocks: loadNegativeCorpusBlocks(join(repositoryRoot, "evals/pages/negative")),
        takenPackIds: [],
      },
    );
    if (!("pack" in result)) throw new Error(`refused: ${result.refusals.join("; ")}`);
    expect(result.pack.strong).toEqual(expect.arrayContaining(["Nora Vance", "Marisol Quint"]));
    expect(result.pack.credit).toContain("Wikipedia (CC BY-SA)");
  });
});

describe("generated packs for trending titles", () => {
  // TR-02 above measures the share; this checks how the packs are attached, on the same sources.
  test("each packless title with enough names gets its own generated pack, and no id is used twice", () => {
    const wordLists = loadPackWordLists();
    const corpusBlocks = loadNegativeCorpusBlocks(join(repositoryRoot, "evals/pages/negative"));
    const trending = buildTrending(frozenSources(), bundledPacks);
    const withPacks = attachGeneratedPacks(
      trending,
      loadPackSourcesDirectory(join(repositoryRoot, "evals/fixtures/packs")),
      { wordLists, corpusBlocks, takenPackIds: bundledPacks.map((pack) => pack.id) },
    );
    const generatedIds = withPacks.packs.map((pack) => pack.id);
    expect(generatedIds.length).toBeGreaterThan(0);
    expect(new Set(generatedIds).size).toBe(generatedIds.length);
    expect(generatedIds.some((packId) => bundledPacks.some((pack) => pack.id === packId))).toBe(
      false,
    );
    for (const generatedPack of withPacks.packs) {
      const suggestion = withPacks.trending.titles.find(
        (title) => title.wikidata_id === generatedPack.wikidata_id,
      );
      expect(suggestion?.pack, generatedPack.title).toBe(generatedPack.id);
    }
    const curatedBefore = trending.titles.filter((title) => title.pack !== null);
    for (const curatedSuggestion of curatedBefore) {
      expect(withPacks.trending.titles).toContainEqual(curatedSuggestion);
    }
  });
});

const releasesCase = loadEvalCase("TR-06");

describe(`${releasesCase.id}: ${releasesCase.statement}`, () => {
  const sourcesWithReleases = JSON.parse(
    readFileSync(join(repositoryRoot, stringField(releasesCase.input, "fixture")), "utf8"),
  ) as RawTrendingSources;
  const titles = buildTrending(sourcesWithReleases, bundledPacks).titles.map(
    (suggestion) => suggestion.title,
  );

  test("the week's widely covered releases take the last five places, by coverage", () => {
    expect(titles.length).toBe(Number(releasesCase.expect.title_count));
    expect(titles.slice(-5)).toEqual(stringListField(releasesCase.expect, "release_titles_last"));
  });

  test("a release already ranked is not repeated, and a thinly covered one is not added", () => {
    for (const rankedTitle of stringListField(releasesCase.expect, "each_once")) {
      expect(titles.filter((title) => title === rankedTitle).length, rankedTitle).toBe(1);
    }
    for (const thinTitle of stringListField(releasesCase.expect, "not_added")) {
      expect(titles, thinTitle).not.toContain(thinTitle);
    }
  });

  test("the first fifteen are the pageview ranking's first fifteen", () => {
    const withoutReleases = buildTrending(frozenSources(), bundledPacks).titles.map(
      (suggestion) => suggestion.title,
    );
    expect(titles.slice(0, 15)).toEqual(withoutReleases.slice(0, 15));
  });
});

const firstSeenCase = loadEvalCase("PK-13");

describe(`${firstSeenCase.id}: ${firstSeenCase.statement}`, () => {
  const frozenSources = JSON.parse(
    readFileSync(join(repositoryRoot, stringField(firstSeenCase.input, "pack_sources")), "utf8"),
  ) as RawPackSources;
  const generationContext = {
    wordLists: loadPackWordLists(),
    corpusBlocks: loadNegativeCorpusBlocks(join(repositoryRoot, "evals/pages/negative")),
    takenPackIds: [],
    previousPacks: [],
  };

  test("Fandom's first-seen episode places a term, the later of it and the guest credit winning", () => {
    const result = generatePack(
      {
        ...frozenSources,
        fandom_first_titles: firstSeenCase.input.fandom_first_titles as Record<
          string,
          string | null
        >,
      },
      generationContext,
    );
    const firstAppearance = ("pack" in result ? result.pack.first_appearance : undefined) ?? {};
    for (const [term, episode] of Object.entries(
      firstSeenCase.expect.first_appearance as Record<string, string>,
    )) {
      expect(firstAppearance[term], term).toBe(episode);
    }
    for (const term of stringListField(firstSeenCase.expect, "unplaced")) {
      expect(firstAppearance[term], term).toBeUndefined();
    }
  });

  test("the pipeline asks Fandom about at most 30 strong terms of a TV pack, and none of a film's", () => {
    const generated = generatePack(frozenSources, generationContext);
    const pack = "pack" in generated ? generated.pack : undefined;
    if (pack === undefined) throw new Error("no pack from the frozen sources");
    expect(fandomFirstSeenTermsOf(pack, frozenSources)).toHaveLength(
      numberField(firstSeenCase.expect, "largest_fandom_request"),
    );
    expect(fandomFirstSeenTermsOf(pack, { ...frozenSources, tvmaze: null })).toEqual([]);
  });
});
