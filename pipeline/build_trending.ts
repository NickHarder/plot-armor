/**
 * The trending ranking (docs/ARCHITECTURE.md, components; the brief's fixed formula): from a week
 * of Wikipedia's top pageviews, the film and TV articles of the three latest days are scored by
 * their spike over the four days before, halved for each day of age; a show TVmaze lists as airing
 * counts double. Ties are broken alphabetically. Because the pageviews arrive a day or more late
 * (DQ-01), films released in the past week that Wikipedias in at least ten languages cover take up
 * to five of the twenty places, after the first fifteen, ranked by that count. Each title is
 * joined to a pack by its Wikidata id
 * and written with its title, genre, pack and id only, never a summary (SEC-03). A pure function of
 * its inputs, so the same raw answers always give the same bytes (TR-01).
 */
import { normalizeTerm } from "../src/matcher/normalize.ts";
import type { Pack } from "../src/packs/pack.ts";

/** One article's views on one day, from Wikipedia's top list. */
export interface ArticleViews {
  readonly article: string;
  readonly views: number;
}

/** What Wikipedia's page summary says of one article. */
export interface ArticleSummary {
  readonly title: string;
  readonly description: string;
  readonly wikibaseItem: string | undefined;
}

/** A film released in the week before the run, as Wikidata dates it. */
export interface FilmRelease {
  readonly wikidata_id: string;
  readonly title: string;
  readonly date: string;
  /** How many Wikipedias (and sister sites) have a page on it: how widely it is covered. */
  readonly sitelinks: number;
}

/** The raw answers of the sources, as fetched (pipeline/sources.ts) or frozen (evals/fixtures/trending/). */
export interface RawTrendingSources {
  /** The latest day with published pageviews, as YYYY-MM-DD. */
  readonly latestDay: string;
  /** Each day's top list, newest day first among the keys' dates. */
  readonly pageviewsByDay: Readonly<Record<string, readonly ArticleViews[]>>;
  /** Wikipedia's summary of each candidate article. */
  readonly summaries: Readonly<Record<string, ArticleSummary>>;
  /** The names of the shows TVmaze lists as airing around the latest day. */
  readonly airingShowNames: readonly string[];
  /** Films released in the week up to the run; absent in sources frozen before releases were read. */
  readonly releases?: readonly FilmRelease[];
}

/** One trending suggestion: the only fields the extension receives. */
export interface TrendingSuggestion {
  readonly title: string;
  readonly genre: "tv" | "film";
  readonly pack: string | null;
  readonly wikidata_id: string;
}

/** The pipeline's output. */
export interface TrendingFile {
  readonly format_version: 1;
  readonly for_date: string;
  readonly titles: readonly TrendingSuggestion[];
}

const suggestionLimit = 20;
const candidateDayCount = 3;
const baselineDayCount = 4;
const candidatesPerDay = 100;
const airingMultiplier = 2;
/** The most places releases take, and the fewest pageview places they leave. */
const releasePlaceLimit = 5;
/** The fewest Wikipedias that must cover a release for it to be suggested before its pageviews. */
const minimumReleaseSitelinks = 10;
const tvDescriptionPattern =
  /\b(tv series|television series|miniseries|sitcom|web series|television program)\b/i;
// "film" names a film only when no role or institution follows it ("film composer", "film festival").
const filmDescriptionPattern =
  /\bfilm\b(?!\s+(composer|director|actor|actress|producer|critic|editor|maker|score|festival|studio|award|franchise|series|company|distributor|school))/i;
const nonArticlePattern =
  /^(Main_Page|Special:|Wikipedia:|File:|Portal:|Help:|Category:|Template:|-$)/;
const millisecondsPerDay = 86_400_000;

/** Returns a day as YYYY-MM-DD, some days before another. */
function daysBefore(day: string, dayCount: number): string {
  return new Date(Date.parse(`${day}T00:00:00Z`) - dayCount * millisecondsPerDay)
    .toISOString()
    .slice(0, 10);
}

/** Returns the genre an article's description names, or undefined when it is neither. */
function genreOf(summary: ArticleSummary | undefined): "tv" | "film" | undefined {
  if (summary === undefined) return undefined;
  if (tvDescriptionPattern.test(summary.description)) return "tv";
  if (filmDescriptionPattern.test(summary.description)) return "film";
  return undefined;
}

/** Returns the median of a non-empty list. */
function median(values: readonly number[]): number {
  const sortedValues = [...values].sort((left, right) => left - right);
  const middleIndex = Math.floor(sortedValues.length / 2);
  return sortedValues.length % 2 === 1
    ? (sortedValues[middleIndex] ?? 0)
    : ((sortedValues[middleIndex - 1] ?? 0) + (sortedValues[middleIndex] ?? 0)) / 2;
}

/** Returns a title without its disambiguation, "Shōgun (2024 TV series)" becoming "shogun". */
function comparableTitle(title: string): string {
  return normalizeTerm(title.replace(/\s*\([^)]*\)\s*$/, ""));
}

/** Returns the days whose top lists give candidates: the latest day and the two before it. */
export function candidateDaysOf(latestDay: string): string[] {
  return Array.from({ length: candidateDayCount }, (_unused, dayAge) =>
    daysBefore(latestDay, dayAge),
  );
}

/** Returns the days of pageviews the formula reads: the candidate days and their baselines. */
export function pageviewDaysOf(latestDay: string): string[] {
  return Array.from({ length: candidateDayCount + baselineDayCount }, (_unused, dayAge) =>
    daysBefore(latestDay, dayAge),
  );
}

/** Returns the candidate articles: the top of each candidate day, without non-article pages. */
export function candidateArticlesOf(
  pageviewsByDay: Readonly<Record<string, readonly ArticleViews[]>>,
  latestDay: string,
): string[] {
  const candidates = candidateDaysOf(latestDay).flatMap((day) =>
    (pageviewsByDay[day] ?? [])
      .slice(0, candidatesPerDay)
      .map((entry) => entry.article)
      .filter((article) => !nonArticlePattern.test(article)),
  );
  return [...new Set(candidates)].sort();
}

/**
 * Returns the week's widely covered releases that the first fifteen pageview titles do not hold,
 * most covered first, ties alphabetical, at most five. A release the pageview ranking holds further
 * down keeps its pageview entry, so it is never lost and never listed twice. A film Wikidata dates
 * more than once counts once.
 */
function freshReleases(
  releases: readonly FilmRelease[],
  rankedSuggestions: readonly TrendingSuggestion[],
  packByWikidataId: ReadonlyMap<string | undefined, string>,
): TrendingSuggestion[] {
  const leadingIds = new Set(
    rankedSuggestions
      .slice(0, suggestionLimit - releasePlaceLimit)
      .map((suggestion) => suggestion.wikidata_id),
  );
  const releaseById = new Map<string, FilmRelease>();
  for (const release of releases) {
    if (release.sitelinks < minimumReleaseSitelinks || leadingIds.has(release.wikidata_id))
      continue;
    if (!/^Q[1-9][0-9]*$/.test(release.wikidata_id) || release.title.length === 0) continue;
    releaseById.set(release.wikidata_id, release);
  }
  return [...releaseById.values()]
    .sort(
      (left, right) =>
        right.sitelinks - left.sitelinks || left.title.localeCompare(right.title, "en"),
    )
    .slice(0, releasePlaceLimit)
    .map(
      (release) =>
        rankedSuggestions.find((suggestion) => suggestion.wikidata_id === release.wikidata_id) ?? {
          title: release.title,
          genre: "film" as const,
          pack: packByWikidataId.get(release.wikidata_id) ?? null,
          wikidata_id: release.wikidata_id,
        },
    );
}

/** Builds the trending file from the raw source answers. */
export function buildTrending(sources: RawTrendingSources, packs: readonly Pack[]): TrendingFile {
  const viewsOn = (article: string, day: string): number => {
    const dayList = sources.pageviewsByDay[day] ?? [];
    const listed = dayList.find((entry) => entry.article === article);
    if (listed !== undefined) return listed.views;
    // An article missing from a day's top list had fewer views than the list's last entry.
    return dayList.reduce(
      (lowest, entry) => Math.min(lowest, entry.views),
      Number.POSITIVE_INFINITY,
    );
  };
  const candidateDays = candidateDaysOf(sources.latestDay);
  const candidateArticles = candidateArticlesOf(sources.pageviewsByDay, sources.latestDay);
  const airingTitles = new Set(sources.airingShowNames.map(comparableTitle));
  const packByWikidataId = new Map(
    packs.filter((pack) => pack.wikidataId !== undefined).map((pack) => [pack.wikidataId, pack.id]),
  );
  const scoredSuggestions = [...candidateArticles].flatMap((article) => {
    const summary = sources.summaries[article];
    const genre = genreOf(summary);
    if (summary === undefined || genre === undefined || summary.wikibaseItem === undefined)
      return [];
    const decayedSpikes = candidateDays.map((day, dayAge) => {
      const baselineViews = Array.from({ length: baselineDayCount }, (_unused, offset) =>
        viewsOn(article, daysBefore(day, offset + 1)),
      );
      const finiteBaseline = baselineViews.filter((views) => Number.isFinite(views));
      const baseline = finiteBaseline.length === 0 ? 1 : Math.max(1, median(finiteBaseline));
      const dayViews = viewsOn(article, day);
      const spike = Number.isFinite(dayViews) ? dayViews / baseline : 0;
      return spike * 0.5 ** dayAge;
    });
    const airingFactor =
      genre === "tv" && airingTitles.has(comparableTitle(summary.title)) ? airingMultiplier : 1;
    const score = Math.max(...decayedSpikes) * airingFactor;
    const suggestion: TrendingSuggestion = {
      title: summary.title,
      genre,
      pack: packByWikidataId.get(summary.wikibaseItem) ?? null,
      wikidata_id: summary.wikibaseItem,
    };
    return [{ suggestion, score }];
  });
  const rankedSuggestions = scoredSuggestions
    .sort(
      (left, right) =>
        right.score - left.score ||
        left.suggestion.title.localeCompare(right.suggestion.title, "en"),
    )
    .slice(0, suggestionLimit)
    .map((scored) => scored.suggestion);
  const releaseSuggestions = freshReleases(
    sources.releases ?? [],
    rankedSuggestions,
    packByWikidataId,
  );
  const releaseIds = new Set(releaseSuggestions.map((suggestion) => suggestion.wikidata_id));
  const pageviewSuggestions = rankedSuggestions
    .filter((suggestion) => !releaseIds.has(suggestion.wikidata_id))
    .slice(0, suggestionLimit - releaseSuggestions.length);
  return {
    format_version: 1,
    for_date: sources.latestDay,
    titles: [...pageviewSuggestions, ...releaseSuggestions],
  };
}

/** Serializes the trending file the same way every time. */
export function serializeTrending(trendingFile: TrendingFile): string {
  return `${JSON.stringify(trendingFile, null, 2)}\n`;
}
