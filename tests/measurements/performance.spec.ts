/**
 * PF-01, the performance eval (the brief's evals; GR-03): 20 heavy pages (evals/pages/heavy/, made
 * by scripts/make_heavy_pages.ts) loaded with 20 packs active, against the same pages in a browser
 * without the extension. The main-thread time of each load is Chromium's own TaskDuration
 * (Performance.getMetrics), read once the page has settled; each page loads several times in each
 * browser and the medians are compared. The added time, at p95 over the pages, must stay under the
 * bar. The 20 packs are the 5 curated ones and 15 generated ones carried by a daily file signed with
 * the test key (scripts/make_performance_fixture.ts).
 *
 * Not in the gate yet: its bar waits for the owner (PERF-05). Run it with `npm run measure:performance`.
 */
import { mkdtempSync, readdirSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { type BrowserContext, chromium, expect, type Page, test } from "@playwright/test";
import { loadEvalCase, numberField, stringField } from "../support/eval-cases.ts";
import { downloadDailyFile, launchExtensionSession } from "../support/extension-session.ts";

const repositoryRoot = join(import.meta.dirname, "..", "..");
const performanceCase = loadEvalCase("PF-01");
const heavyOrigin = "https://heavy.spoiler-guard.test";
const packCount = 20;

test.setTimeout(240_000);

/** Returns the median of a non-empty list. */
function median(values: readonly number[]): number {
  const sorted = [...values].sort((left, right) => left - right);
  return sorted[Math.floor(sorted.length / 2)] ?? 0;
}

/** Loads a page in a fresh tab, waits for it to settle, and returns its main-thread time in ms. */
async function measureLoad(context: BrowserContext, address: string): Promise<number> {
  const page: Page = await context.newPage();
  const devTools = await context.newCDPSession(page);
  await devTools.send("Performance.enable");
  await page.goto(address);
  await page.waitForFunction(
    () => document.readyState === "complete" && document.querySelector(".sg-pending") === null,
  );
  await page.waitForTimeout(500);
  const { metrics } = await devTools.send("Performance.getMetrics");
  await page.close();
  const taskSeconds = metrics.find((metric) => metric.name === "TaskDuration")?.value ?? 0;
  return taskSeconds * 1000;
}

test(`${performanceCase.id}: ${performanceCase.statement}`, async () => {
  const corpusDirectory = join(repositoryRoot, stringField(performanceCase.input, "corpus"));
  const pageNames = readdirSync(corpusDirectory)
    .filter((fileName) => fileName.endsWith(".html"))
    .sort();
  expect(pageNames.length).toBe(20);
  const pageHtmlByName = new Map(
    pageNames.map((pageName) => [pageName, readFileSync(join(corpusDirectory, pageName), "utf8")]),
  );
  const servePages = (context: BrowserContext) =>
    context.route(`${heavyOrigin}/**`, (route) => {
      const pageName = new URL(route.request().url()).pathname.slice(1);
      return route.fulfill({
        status: 200,
        contentType: "text/html; charset=utf-8",
        body: pageHtmlByName.get(pageName) ?? "",
      });
    });

  const session = await launchExtensionSession();
  await servePages(session.context);
  await downloadDailyFile(
    session,
    readFileSync(join(repositoryRoot, stringField(performanceCase.input, "daily_bundle")), "utf8"),
  );
  const serviceWorker = session.context.serviceWorkers()[0];
  if (serviceWorker === undefined) throw new Error("no service worker");
  // Every pack the extension holds, the 5 curated and the 15 downloaded, goes on the block list.
  await serviceWorker.evaluate(async (expectedCount) => {
    for (let attempt = 0; attempt < 200; attempt += 1) {
      const stored = await chrome.storage.local.get("sg.trending");
      const downloaded = (stored["sg.trending"] as { packs?: { id: string }[] } | undefined)?.packs;
      if (downloaded !== undefined && downloaded.length + 5 >= expectedCount) {
        const curatedIds = [
          "game-of-thrones",
          "house-of-the-dragon",
          "breaking-bad",
          "the-sopranos",
          "you-can-see-everything",
        ];
        await chrome.storage.local.set({
          "sg.blockList": [...curatedIds, ...downloaded.map((pack) => pack.id)],
        });
        return;
      }
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
    throw new Error("the daily file's packs never arrived");
  }, packCount);
  await serviceWorker.evaluate(async (expectedCount) => {
    for (let attempt = 0; attempt < 200; attempt += 1) {
      const stored = await chrome.storage.local.get("sg.activeTermSet");
      const activePacks = (stored["sg.activeTermSet"] as { packs?: unknown[] } | undefined)?.packs;
      if ((activePacks?.length ?? 0) === expectedCount) return;
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
    throw new Error("the twenty packs never became active");
  }, packCount);

  const plainContext = await chromium.launchPersistentContext(
    mkdtempSync(join(tmpdir(), "spoiler-guard-plain-")),
    { channel: "chromium" },
  );
  await servePages(plainContext);

  const loadsPerPage = numberField(performanceCase.input, "loads_per_page");
  const addedMilliseconds: number[] = [];
  for (const pageName of pageNames) {
    const address = `${heavyOrigin}/${pageName}`;
    const withExtension: number[] = [];
    const withoutExtension: number[] = [];
    for (let load = 0; load < loadsPerPage; load += 1) {
      withoutExtension.push(await measureLoad(plainContext, address));
      withExtension.push(await measureLoad(session.context, address));
    }
    addedMilliseconds.push(median(withExtension) - median(withoutExtension));
  }
  await plainContext.close();
  await session.context.close();
  const sortedAdded = [...addedMilliseconds].sort((left, right) => left - right);
  const p95 = sortedAdded[Math.ceil(0.95 * sortedAdded.length) - 1] ?? Number.POSITIVE_INFINITY;
  console.log(
    `PF-01: added main-thread ms per load, sorted: ${sortedAdded.map((value) => value.toFixed(1)).join(", ")}; p95 ${p95.toFixed(1)}`,
  );
  expect(p95).toBeLessThanOrEqual(
    numberField(performanceCase.expect, "max_added_main_thread_milliseconds_p95"),
  );
});
