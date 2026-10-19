/**
 * Fetches the trending sources (docs/ARCHITECTURE.md, TB-04): Wikipedia's top pageviews for a week,
 * Wikipedia's page summary of each candidate article, and TVmaze's US schedule. All keyless. One
 * request at a time, with a pause between them and Retry-After honoured, as the audit found these
 * services rate-limit (DQ-03). The answers are kept raw, so a run can be frozen as a fixture.
 */
import {
  type ArticleSummary,
  type ArticleViews,
  candidateArticlesOf,
  pageviewDaysOf,
  type RawTrendingSources,
} from "./build_trending.ts";

const userAgent = "spoiler-guard-pipeline/0.1 (https://github.com/NickHarder/shield-guard)";
const pauseBetweenRequestsMilliseconds = 1100;
const retryLimit = 3;
const keptArticlesPerDay = 300;
const millisecondsPerDay = 86_400_000;

/** Waits a while. */
async function pause(milliseconds: number): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, milliseconds));
}

/** Fetches JSON politely; returns undefined for a 404, and throws for any other failure. */
export async function fetchJson(address: string): Promise<unknown> {
  for (let attempt = 0; attempt <= retryLimit; attempt += 1) {
    await pause(pauseBetweenRequestsMilliseconds);
    const response = await fetch(address, {
      headers: { "user-agent": userAgent, accept: "application/json" },
    });
    if (response.status === 404) return undefined;
    if (response.status === 429 && attempt < retryLimit) {
      const retryAfterSeconds = Number(response.headers.get("retry-after") ?? "10");
      await pause(Math.min(Number.isFinite(retryAfterSeconds) ? retryAfterSeconds : 10, 60) * 1000);
      continue;
    }
    if (!response.ok) throw new Error(`${address} answered ${response.status}`);
    return response.json();
  }
  throw new Error(`${address} kept refusing`);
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

/** Returns the names of the shows on TVmaze's US schedule for a day. */
async function fetchAiringShowNames(day: string): Promise<string[]> {
  const answer = await fetchJson(`https://api.tvmaze.com/schedule?country=US&date=${day}`);
  const episodes = Array.isArray(answer) ? (answer as { show?: { name?: string } }[]) : [];
  return episodes
    .map((episode) => episode.show?.name ?? "")
    .filter((showName) => showName.length > 0);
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
  for (const article of candidateArticlesOf(pageviewsByDay, latestDay)) {
    const summary = await fetchSummary(article);
    if (summary !== undefined) summaries[article] = summary;
  }
  const airingShowNames = [
    ...new Set([
      ...(await fetchAiringShowNames(latestDay)),
      ...(await fetchAiringShowNames(today)),
    ]),
  ].sort();
  return { latestDay, pageviewsByDay, summaries, airingShowNames };
}
