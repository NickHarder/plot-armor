/**
 * Fetches the trending sources (docs/ARCHITECTURE.md, TB-04): Wikipedia's top pageviews for a week,
 * Wikipedia's page summary of each candidate article, TVmaze's US schedule, and the week's film
 * releases from Wikidata (DQ-01: the pageviews arrive late; a release date does not). All keyless. One
 * request at a time, with a pause between them and Retry-After honoured, as the audit found these
 * services rate-limit (DQ-03). A server error or a dropped connection is retried too, and a source
 * that still fails costs the run only what it held: in December 2026 one 503 for one article stopped
 * the whole weekly list. The answers are kept raw, so a run can be frozen as a fixture.
 */
import {
  type ArticleSummary,
  type ArticleViews,
  candidateArticlesOf,
  type FilmRelease,
  pageviewDaysOf,
  type RawTrendingSources,
} from "./build_trending.ts";

const userAgent = "plot-armor-pipeline/0.1 (https://github.com/NickHarder/plot-armor-site)";
const pauseBetweenRequestsMilliseconds = 1100;
const retryLimit = 3;
/** The wait before trying a failed server again, doubled each time. */
const firstRetryPauseMilliseconds = 5000;
/** The share of articles whose summary may fail; past it Wikipedia is down, and nothing is published. */
const largestMissingSummaryShare = 0.1;
const keptArticlesPerDay = 300;
const millisecondsPerDay = 86_400_000;

/** Waits a while. */
async function pause(milliseconds: number): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, milliseconds));
}

/** Returns how long to wait before asking again, from the server's Retry-After, within a minute. */
function retryPauseOf(response: Response | undefined, attempt: number): number {
  const retryAfterSeconds = Number(response?.headers.get("retry-after") ?? Number.NaN);
  if (Number.isFinite(retryAfterSeconds)) return Math.min(retryAfterSeconds, 60) * 1000;
  return response?.status === 429 ? 10_000 : firstRetryPauseMilliseconds * 2 ** attempt;
}

/**
 * Fetches politely; returns undefined for a 404, tries again after a 429, a server error or a
 * dropped connection, and throws for any other failure or once the retries are used.
 */
async function fetchPolitely(
  address: string,
  accept: string,
  pauseMilliseconds: number = pauseBetweenRequestsMilliseconds,
): Promise<Response | undefined> {
  for (let attempt = 0; attempt <= retryLimit; attempt += 1) {
    await pause(pauseMilliseconds);
    let response: Response | undefined; // undefined when the connection itself failed
    let connectionError: unknown;
    try {
      response = await fetch(address, { headers: { "user-agent": userAgent, accept } });
    } catch (error) {
      connectionError = error;
    }
    if (response?.status === 404) return undefined;
    const mayPass = response === undefined || response.status === 429 || response.status >= 500;
    if (mayPass && attempt < retryLimit) {
      await pause(retryPauseOf(response, attempt));
      continue;
    }
    if (response === undefined) {
      throw new Error(`${address} could not be reached`, { cause: connectionError });
    }
    if (!response.ok) throw new Error(`${address} answered ${response.status}`);
    return response;
  }
  throw new Error(`${address} kept refusing`);
}

/** Fetches JSON politely; returns undefined for a 404, and throws for any other failure. */
export async function fetchJson(address: string): Promise<unknown> {
  return (await fetchPolitely(address, "application/json"))?.json();
}

/**
 * Fetches a picture from a content network politely, with a shorter pause than an API gets;
 * returns undefined for a 404, and throws for any other failure.
 */
export async function fetchPictureBytes(address: string): Promise<Uint8Array | undefined> {
  const response = await fetchPolitely(address, "image/*", 300);
  return response === undefined ? undefined : new Uint8Array(await response.arrayBuffer());
}

/** Fetches text politely; returns undefined for a 404, and throws for any other failure. */
export async function fetchText(address: string): Promise<string | undefined> {
  return (await fetchPolitely(address, "text/plain"))?.text();
}

/** Returns a day as YYYY-MM-DD, some days before another. */
function dayBefore(day: string, dayCount: number): string {
  return new Date(Date.parse(`${day}T00:00:00Z`) - dayCount * millisecondsPerDay)
    .toISOString()
    .slice(0, 10);
}

/** Returns one day's top articles, or undefined when the day is not published yet. */
async function fetchTopArticles(day: string): Promise<ArticleViews[] | undefined> {
  const [year, month, dayOfMonth] = day.split("-");
  const answer = await fetchJson(
    `https://wikimedia.org/api/rest_v1/metrics/pageviews/top/en.wikipedia/all-access/${year}/${month}/${dayOfMonth}`,
  );
  if (answer === undefined) return undefined;
  const articles =
    (answer as { items?: { articles?: { article: string; views: number }[] }[] }).items?.[0]
      ?.articles ?? [];
  return articles
    .slice(0, keptArticlesPerDay)
    .map((entry) => ({ article: entry.article, views: entry.views }));
}

/** Returns Wikipedia's summary of an article, or undefined when there is none. */
async function fetchSummary(article: string): Promise<ArticleSummary | undefined> {
  const answer = await fetchJson(
    `https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(article)}`,
  );
  if (answer === undefined) return undefined;
  const fields = answer as { title?: string; description?: string; wikibase_item?: string };
  return {
    title: fields.title ?? article,
    description: fields.description ?? "",
    wikibaseItem: fields.wikibase_item,
  };
}

/** Returns the names of the shows on TVmaze's US schedule for a day; none when TVmaze is down. */
async function fetchAiringShowNames(day: string): Promise<string[]> {
  let answer: unknown;
  try {
    answer = await fetchJson(`https://api.tvmaze.com/schedule?country=US&date=${day}`);
  } catch (error) {
    console.log(`pipeline: no airing shows for ${day}: ${String(error)}`);
  }
  const episodes = Array.isArray(answer) ? (answer as { show?: { name?: string } }[]) : [];
  return episodes
    .map((episode) => episode.show?.name ?? "")
    .filter((showName) => showName.length > 0);
}

/** The days before the run whose film releases are read: a week, the latest pageview day's included. */
const releaseWindowDays = 7;

/**
 * Returns the films Wikidata dates as released from a week before the run through the run's day,
 * covered by at least five Wikipedias (the ranking keeps those covered by ten or more). One query.
 * A refusal returns none, so the pageview ranking still publishes (DQ-03).
 */
async function fetchFilmReleases(today: string): Promise<FilmRelease[]> {
  const query = `SELECT ?work ?workLabel ?date ?links WHERE {
  ?work wdt:P31 wd:Q11424; wdt:P577 ?date; wikibase:sitelinks ?links.
  FILTER(?date >= "${dayBefore(today, releaseWindowDays)}T00:00:00Z"^^xsd:dateTime && ?date <= "${today}T23:59:59Z"^^xsd:dateTime)
  FILTER(?links >= 5)
  SERVICE wikibase:label { bd:serviceParam wikibase:language "en". }
}`;
  try {
    const answer = (await fetchJson(
      `https://query.wikidata.org/sparql?format=json&query=${encodeURIComponent(query)}`,
    )) as { results?: { bindings?: Record<string, { value: string }>[] } };
    return (answer?.results?.bindings ?? [])
      .map((binding) => ({
        wikidata_id: (binding.work?.value ?? "").split("/").pop() ?? "",
        title: binding.workLabel?.value ?? "",
        date: (binding.date?.value ?? "").slice(0, 10),
        sitelinks: Number(binding.links?.value ?? 0),
      }))
      .sort(
        (left, right) =>
          left.wikidata_id.localeCompare(right.wikidata_id) || left.date.localeCompare(right.date),
      );
  } catch {
    return [];
  }
}

/** Fetches every raw answer the ranking needs, for the latest published day on or before today. */
export async function fetchTrendingSources(today: string): Promise<RawTrendingSources> {
  let latestDay = ""; // the newest day whose top list is published
  for (let dayAge = 1; dayAge <= 7 && latestDay === ""; dayAge += 1) {
    const candidateDay = dayBefore(today, dayAge);
    if ((await fetchTopArticles(candidateDay)) !== undefined) latestDay = candidateDay;
  }
  if (latestDay === "") throw new Error("no day of pageviews was published in the last week");
  const pageviewsByDay: Record<string, ArticleViews[]> = {};
  for (const day of pageviewDaysOf(latestDay)) {
    pageviewsByDay[day] = (await fetchTopArticles(day)) ?? [];
  }
  const summaries: Record<string, ArticleSummary> = {};
  const candidateArticles = candidateArticlesOf(pageviewsByDay, latestDay);
  let failedSummaryCount = 0; // articles Wikipedia refused to summarise, left out this week
  for (const article of candidateArticles) {
    try {
      const summary = await fetchSummary(article);
      if (summary !== undefined) summaries[article] = summary;
    } catch (error) {
      failedSummaryCount += 1;
      console.log(`pipeline: article left out: ${String(error)}`);
      if (failedSummaryCount > candidateArticles.length * largestMissingSummaryShare) {
        throw new Error("too many article summaries failed; last week's list stays", {
          cause: error,
        });
      }
    }
  }
  const airingShowNames = [
    ...new Set([
      ...(await fetchAiringShowNames(latestDay)),
      ...(await fetchAiringShowNames(today)),
    ]),
  ].sort();
  const releases = await fetchFilmReleases(today);
  return { latestDay, pageviewsByDay, summaries, airingShowNames, releases };
}
