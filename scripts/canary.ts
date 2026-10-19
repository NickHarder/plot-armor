/**
 * The adapter canaries (docs/ARCHITECTURE.md, verification design): for each page of
 * scripts/recording/pages.json, classify it (a CAPTCHA, a block or a login wall is the site's
 * refusal, ARCH-05), then count the adapter's cards that hold text. Exit 1 when an expected page's
 * adapter finds no card.
 *
 *     npm run canary              the recorded pages in evals/pages/recorded/, served at their addresses
 *     npm run canary -- --live    the live sites, from the recording profile (on the owner's Mac)
 */
import { existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { type BrowserContext, chromium } from "@playwright/test";
import { adapterForHostname } from "../src/adapters/site-adapter.ts";
import {
  type CanaryVerdict,
  canaryVerdict,
  countAdapterCardsWithText,
  readRecordedPageList,
  recordedFileName,
} from "./recording/canary_check.ts";
import { classifyPage } from "./recording/classify_page.ts";

const repositoryRoot = join(import.meta.dirname, "..");
const recordedDirectory = join(repositoryRoot, "evals", "pages", "recorded");

const { values: options } = parseArgs({
  options: {
    live: { type: "boolean", default: false },
    profile: { type: "string", default: join(homedir(), ".spoiler-guard", "recording-profile") },
  },
});

const browserContext: BrowserContext = options.live
  ? await chromium.launchPersistentContext(options.profile, {
      channel: "chromium",
      headless: false,
    })
  : await chromium.launchPersistentContext("", { channel: "chromium" });
const canaryPage = await browserContext.newPage();
const verdicts: {
  readonly label: string;
  readonly verdict: CanaryVerdict;
  readonly cardCount: number;
}[] = [];

for (const recordedPage of readRecordedPageList()) {
  const recordedPath = join(recordedDirectory, recordedFileName(recordedPage));
  if (!options.live && !existsSync(recordedPath)) continue;
  if (!options.live) {
    const recordedHtml = readFileSync(recordedPath, "utf8");
    await canaryPage.route(recordedPage.address, (route) =>
      route.fulfill({ status: 200, contentType: "text/html; charset=utf-8", body: recordedHtml }),
    );
  }
  await canaryPage.goto(recordedPage.address);
  await canaryPage.waitForTimeout(options.live ? 3000 : 500);
  const adapter = adapterForHostname(new URL(recordedPage.address).hostname);
  const classification = classifyPage(
    canaryPage.url(),
    await canaryPage.evaluate(() => document.body.innerText),
  );
  const cardCount =
    adapter === undefined ? 0 : await countAdapterCardsWithText(canaryPage, adapter);
  verdicts.push({
    label: `${recordedPage.site}/${recordedPage.name}`,
    verdict: canaryVerdict(classification, adapter, cardCount),
    cardCount,
  });
  await canaryPage.unrouteAll();
}
await browserContext.close();

if (verdicts.length === 0) {
  console.log(
    "canary: no recorded pages yet in evals/pages/recorded/ (npm run record on the owner's Mac)",
  );
}
for (const { label, verdict, cardCount } of verdicts) {
  console.log(`canary: ${label.padEnd(28)} ${verdict.padEnd(24)} ${cardCount} card(s)`);
}
const brokenAdapters = verdicts.filter(({ verdict }) => verdict === "adapter-broken");
process.exitCode = brokenAdapters.length > 0 ? 1 : 0;
