/**
 * The trending sources' failures (DQ-03): one server error must not stop the weekly list, as a 503
 * for one article did in December 2026, and an outage must not publish a thin one.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fetchJson, fetchTrendingSources } from "../../pipeline/sources.ts";

const articleCount = 20;

/** Answers as the live sources do, with the given status for the articles named. */
function answerFor(address: string, failingArticles: readonly string[]): Response {
  if (address.includes("/pageviews/top/")) {
    const articles = Array.from({ length: articleCount }, (_, index) => ({
      article: `Film_${index}`,
      views: 500_000 - index,
    }));
    return Response.json({ items: [{ articles }] });
  }
  if (address.includes("/page/summary/")) {
    const article = address.split("/").at(-1) ?? "";
    if (failingArticles.includes(article)) return new Response("", { status: 503 });
    return Response.json({ title: article, description: "2026 film", wikibase_item: "Q1" });
  }
  return Response.json([]);
}

/** Runs a promise to its end while the fake clock skips every pause. */
async function withoutWaiting<ResultType>(work: Promise<ResultType>): Promise<ResultType> {
  let isSettled = false;
  const settled = work.finally(() => {
    isSettled = true;
  });
  settled.catch(() => undefined);
  while (!isSettled) await vi.advanceTimersByTimeAsync(60_000);
  return settled;
}

describe("the trending sources", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.spyOn(console, "log").mockImplementation(() => undefined);
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("tries again after a server error and after a dropped connection", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response("", { status: 503 }))
      .mockRejectedValueOnce(new TypeError("fetch failed"))
      .mockResolvedValueOnce(Response.json({ found: true }));
    vi.stubGlobal("fetch", fetchMock);
    expect(await withoutWaiting(fetchJson("https://example.test/a"))).toEqual({ found: true });
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it("does not try again after a refusal that will not change", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response("", { status: 403 }));
    vi.stubGlobal("fetch", fetchMock);
    await expect(withoutWaiting(fetchJson("https://example.test/a"))).rejects.toThrow("403");
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("leaves out the one article that keeps failing, and keeps the rest", async () => {
    vi.stubGlobal("fetch", async (address: string) => answerFor(address, ["Film_3"]));
    const sources = await withoutWaiting(fetchTrendingSources("2026-12-22"));
    expect(Object.keys(sources.summaries)).toHaveLength(articleCount - 1);
    expect(sources.summaries).not.toHaveProperty("Film_3");
  });

  it("stops when Wikipedia is down, so last week's list stays", async () => {
    const everyArticle = Array.from({ length: articleCount }, (_, index) => `Film_${index}`);
    vi.stubGlobal("fetch", async (address: string) => answerFor(address, everyArticle));
    await expect(withoutWaiting(fetchTrendingSources("2026-12-22"))).rejects.toThrow(
      "too many article summaries failed",
    );
  });
});
