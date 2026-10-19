/**
 * The canary's card count in Chromium: on the Reddit-shaped feed served at reddit.com the adapter
 * finds its posts, and on an innocent page served at the same address it finds none, the case a
 * redesign would produce and the canary must call a broken adapter.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { chromium, expect, test } from "@playwright/test";
import { canaryVerdict, countAdapterCardsWithText } from "../../scripts/recording/canary_check.ts";
import { classifyPage } from "../../scripts/recording/classify_page.ts";
import { adapterForHostname } from "../../src/adapters/site-adapter.ts";

const repositoryRoot = join(import.meta.dirname, "..", "..");
const feedAddress = "https://www.reddit.com/r/television/";

test("the canary finds Reddit's posts, and calls a page without them a broken adapter", async () => {
  const redditAdapter = adapterForHostname(new URL(feedAddress).hostname);
  expect(redditAdapter).toBeDefined();
  if (redditAdapter === undefined) return;
  const browser = await chromium.launch({ channel: "chromium" });
  const page = await browser.newPage();
  const verdicts: string[] = [];
  for (const pagePath of [
    "evals/pages/reddit-feed.html",
    "evals/pages/negative/weather-report.html",
  ]) {
    const pageHtml = readFileSync(join(repositoryRoot, pagePath), "utf8");
    await page.route(feedAddress, (route) =>
      route.fulfill({ status: 200, contentType: "text/html", body: pageHtml }),
    );
    await page.goto(feedAddress);
    const classification = classifyPage(
      page.url(),
      await page.evaluate(() => document.body.innerText),
    );
    const cardCount = await countAdapterCardsWithText(page, redditAdapter);
    verdicts.push(canaryVerdict(classification, redditAdapter, cardCount));
    await page.unroute(feedAddress);
  }
  await browser.close();
  expect(verdicts).toEqual(["ok", "adapter-broken"]);
});
