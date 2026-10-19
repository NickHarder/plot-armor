/**
 * Fetches what a generated pack is built from (the brief's layers A and B; docs/ARCHITECTURE.md,
 * TB-04), for one title identified by its Wikidata id (DQ-05): Wikidata's label, aliases and
 * characters in one query; TVmaze's cast characters, episodes and each episode's guest characters
 * when Wikidata links the show to TVmaze; and Fandom's most-linked articles with their categories
 * when Wikidata links the title to a Fandom wiki; and the character names of the English Wikipedia
 * article's cast list (DQ-09). Names, ids and numbers only: no summary or plot text is kept (SEC-03). One request at a time through the polite fetch of pipeline/sources.ts.
 */
import type { FandomArticle, RawPackSources, TvmazeEpisode, WikipediaCast } from "./build_pack.ts";
import { fetchJson, fetchText } from "./sources.ts";
import { castCharactersOfWikitext } from "./wikipedia_cast.ts";

const mostLinkedLimit = 500;
const categorizedArticleLimit = 400;
const categoryBatchSize = 50;
/** Guest casts are fetched one episode at a time, so only for shows up to this many episodes. */
const guestCastEpisodeLimit = 100;

/** The Wikidata query: label, aliases, characters (three ways), TVmaze id and Fandom wiki id. */
function wikidataQuery(wikidataId: string): string {
  const item = `wd:${wikidataId}`;
  return `SELECT ?kind ?value WHERE {
  { ${item} rdfs:label ?value. FILTER(LANG(?value) = "en") BIND("label" AS ?kind) }
  UNION { ${item} skos:altLabel ?value. FILTER(LANG(?value) = "en") BIND("alias" AS ?kind) }
  UNION {
    { ${item} wdt:P674 ?character } UNION { ?character wdt:P1441 ${item} }
    UNION { ${item} p:P161 ?castStatement. ?castStatement pq:P453 ?character }
    ?character rdfs:label ?value. FILTER(LANG(?value) = "en") BIND("character" AS ?kind)
  }
  UNION { ${item} wdt:P8600 ?value. BIND("tvmaze" AS ?kind) }
  UNION { ${item} wdt:P4073 ?value. BIND("fandom" AS ?kind) }
}`;
}

/** Returns the sorted distinct values of one kind from the query's answer. */
function valuesOfKind(
  bindings: readonly Record<string, { value: string }>[],
  kind: string,
): string[] {
  return [
    ...new Set(
      bindings
        .filter((binding) => binding.kind?.value === kind)
        .map((binding) => binding.value?.value ?? ""),
    ),
  ]
    .filter((value) => value.length > 0)
    .sort();
}

/** Returns the character names of a TVmaze cast or guest-cast answer. */
function characterNamesOf(answer: unknown): string[] {
  if (!Array.isArray(answer)) return [];
  return [
    ...new Set(
      answer
        .map((entry: { character?: { name?: unknown } }) => entry.character?.name)
        .filter((name): name is string => typeof name === "string"),
    ),
  ].sort();
}

/** Fetches TVmaze's cast characters, episodes and, for a short enough show, guest characters. */
async function fetchTvmaze(showId: string): Promise<RawPackSources["tvmaze"]> {
  const castAnswer = await fetchJson(`https://api.tvmaze.com/shows/${showId}/cast`);
  const episodesAnswer = await fetchJson(`https://api.tvmaze.com/shows/${showId}/episodes`);
  const episodeEntries = Array.isArray(episodesAnswer)
    ? (episodesAnswer as { id: number; season: number; number: number | null; name: string }[])
    : [];
  const episodes: TvmazeEpisode[] = [];
  for (const episode of episodeEntries) {
    if (episode.number === null) continue;
    const guestCharacters =
      episodeEntries.length <= guestCastEpisodeLimit
        ? characterNamesOf(
            await fetchJson(`https://api.tvmaze.com/episodes/${episode.id}/guestcast`),
          )
        : [];
    episodes.push({
      season: episode.season,
      number: episode.number,
      name: episode.name,
      guest_characters: guestCharacters,
    });
  }
  return { show_id: showId, cast_characters: characterNamesOf(castAnswer), episodes };
}

/** Fetches a Fandom wiki's most-linked articles, and the categories of the top ones. */
async function fetchFandom(wikiId: string): Promise<RawPackSources["fandom"]> {
  const apiAddress = `https://${wikiId}.fandom.com/api.php`;
  const mostLinkedAnswer = (await fetchJson(
    `${apiAddress}?action=query&list=querypage&qppage=Mostlinked&qplimit=${mostLinkedLimit}&format=json`,
  )) as { query?: { querypage?: { results?: { value: string; ns: number; title: string }[] } } };
  const mostLinked = (mostLinkedAnswer?.query?.querypage?.results ?? [])
    .filter((result) => result.ns === 0)
    .map((result) => ({ title: result.title, links: Number(result.value) }));
  const categoriesByTitle = new Map<string, string[]>();
  const titlesToCategorize = mostLinked
    .slice(0, categorizedArticleLimit)
    .map((entry) => entry.title);
  for (let start = 0; start < titlesToCategorize.length; start += categoryBatchSize) {
    const batch = titlesToCategorize.slice(start, start + categoryBatchSize);
    let continueParameters = "";
    do {
      const answer = (await fetchJson(
        `${apiAddress}?action=query&prop=categories&cllimit=max&clshow=!hidden&format=json&titles=${encodeURIComponent(batch.join("|"))}${continueParameters}`,
      )) as {
        continue?: Record<string, string>;
        query?: {
          pages?: Record<string, { title: string; categories?: { title: string }[] }>;
          normalized?: { from: string; to: string }[];
        };
      };
      const normalizedFrom = new Map(
        (answer?.query?.normalized ?? []).map((entry) => [entry.to, entry.from]),
      );
      for (const page of Object.values(answer?.query?.pages ?? {})) {
        const title = normalizedFrom.get(page.title) ?? page.title;
        const known = categoriesByTitle.get(title) ?? [];
        const added = (page.categories ?? []).map((category) =>
          category.title.replace(/^Category:/, ""),
        );
        categoriesByTitle.set(title, [...known, ...added]);
      }
      continueParameters =
        answer?.continue === undefined
          ? ""
          : Object.entries(answer.continue)
              .map(([key, value]) => `&${key}=${encodeURIComponent(value)}`)
              .join("");
    } while (continueParameters !== "");
  }
  const ranked: FandomArticle[] = mostLinked.map((entry) => ({
    title: entry.title,
    links: entry.links,
    categories: [...new Set(categoriesByTitle.get(entry.title) ?? [])].sort(),
  }));
  return { wiki_id: wikiId, ranked };
}

/** Fetches the cast list of a title's English Wikipedia article, or null when it has none. */
export async function fetchWikipediaCast(wikidataId: string): Promise<WikipediaCast | null> {
  const sitelinksAnswer = (await fetchJson(
    `https://www.wikidata.org/w/api.php?action=wbgetentities&ids=${encodeURIComponent(wikidataId)}&props=sitelinks&sitefilter=enwiki&format=json`,
  )) as { entities?: Record<string, { sitelinks?: { enwiki?: { title?: string } } }> };
  const article = sitelinksAnswer?.entities?.[wikidataId]?.sitelinks?.enwiki?.title;
  if (article === undefined) return null;
  const wikitext = await fetchText(
    `https://en.wikipedia.org/w/index.php?title=${encodeURIComponent(article.replace(/ /g, "_"))}&action=raw`,
  );
  return { article, cast_characters: castCharactersOfWikitext(wikitext ?? "") };
}

/** Fetches a title's Wikipedia cast list; one that keeps refusing costs only that source. */
async function fetchWikipediaCastOrNull(wikidataId: string): Promise<WikipediaCast | null> {
  try {
    return await fetchWikipediaCast(wikidataId);
  } catch (error) {
    console.log(`pack sources: no Wikipedia cast for ${wikidataId}: ${String(error)}`);
    return null;
  }
}

/** Fetches every source of one title's pack. */
export async function fetchPackSources(wikidataId: string): Promise<RawPackSources> {
  const answer = (await fetchJson(
    `https://query.wikidata.org/sparql?format=json&query=${encodeURIComponent(wikidataQuery(wikidataId))}`,
  )) as { results?: { bindings?: Record<string, { value: string }>[] } };
  const bindings = answer?.results?.bindings ?? [];
  const tvmazeId = valuesOfKind(bindings, "tvmaze")[0];
  // A Fandom wiki id with a dot is a language edition ("ru.gameofthrones"); the English one has none.
  const fandomWikiId = valuesOfKind(bindings, "fandom").find((wikiId) => !wikiId.includes("."));
  return {
    wikidata_id: wikidataId,
    label: valuesOfKind(bindings, "label")[0] ?? "",
    aliases: valuesOfKind(bindings, "alias"),
    characters: valuesOfKind(bindings, "character"),
    tvmaze: tvmazeId === undefined ? null : await fetchTvmaze(tvmazeId),
    fandom: fandomWikiId === undefined ? null : await fetchFandom(fandomWikiId),
    wikipedia: await fetchWikipediaCastOrNull(wikidataId),
  };
}
