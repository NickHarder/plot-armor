/**
 * Records the golden pages on the owner's Mac (docs/PLAN.md, Phase 4b): opens each page of
 * scripts/recording/pages.json in a visible Chromium window that keeps its own profile, waits while
 * the owner logs in and scrolls, then saves the page reduced to its structure
 * (scripts/recording/reduce_page.ts) into evals/pages/recorded/. A page the site refused (a
 * CAPTCHA, a block, a login wall) is not saved. Review the files with git diff before committing.
 *
 *     npm run record -- --site x            one site: x, instagram, google, reddit or youtube
 *     npm run record                        every site
 *     npm run record -- --profile <dir>     the browser profile (default ~/.spoiler-guard/recording-profile)
 *
 * The profile holds the owner's logins; it lives outside the repository and is never committed.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { createInterface } from "node:readline/promises";
import { parseArgs } from "node:util";
import { chromium } from "@playwright/test";
import { readRecordedPageList, recordedFileName } from "./recording/canary_check.ts";
import { classifyPage } from "./recording/classify_page.ts";
import { reducePageInBrowser } from "./recording/reduce_page.ts";

const repositoryRoot = join(import.meta.dirname, "..");
const recordedDirectory = join(repositoryRoot, "evals", "pages", "recorded");
const scrollStepCount = 4;
const scrollStepPixels = 1200;

const { values: options } = parseArgs({
  options: {
    site: { type: "string" },
    profile: { type: "string", default: join(homedir(), ".spoiler-guard", "recording-profile") },
  },
});
const pagesToRecord = readRecordedPageList().filter(
  (recordedPage) => options.site === undefined || recordedPage.site === options.site,
);
if (pagesToRecord.length === 0) {
  throw new Error(
    `no pages to record for --site ${options.site ?? "(all)"}; see scripts/recording/pages.json`,
  );
}

mkdirSync(recordedDirectory, { recursive: true });
const terminal = createInterface({ input: process.stdin, output: process.stdout });
const browserContext = await chromium.launchPersistentContext(options.profile, {
  channel: "chromium",
  headless: false,
  viewport: null,
});
const recordingPage = browserContext.pages()[0] ?? (await browserContext.newPage());

for (const recordedPage of pagesToRecord) {
  await recordingPage.goto(recordedPage.address);
  const answer = await terminal.question(
    `\n${recordedPage.site} / ${recordedPage.name}: log in if asked and scroll a little, then press Enter to save (s to skip): `,
  );
  if (answer.trim().toLowerCase() === "s") continue;
  for (let scrollStep = 0; scrollStep < scrollStepCount; scrollStep += 1) {
    await recordingPage.mouse.wheel(0, scrollStepPixels);
    await recordingPage.waitForTimeout(800);
  }
  const classification = classifyPage(
    recordingPage.url(),
    await recordingPage.evaluate(() => document.body.innerText),
  );
  if (classification !== "expected") {
    console.log(`  not saved: the site served a ${classification} page`);
    continue;
  }
  const reducedHtml = await recordingPage.evaluate(reducePageInBrowser);
  const recordedAddress = new URL(recordedPage.address);
  const provenance = `<!-- Recorded from ${recordedAddress.host}${recordedAddress.pathname} on ${new Date().toISOString().slice(0, 10)}; reduced by scripts/recording/reduce_page.ts: every text and attribute value but the structural ones replaced. -->`;
  const fileContents = reducedHtml.replace("<!doctype html>\n", `<!doctype html>\n${provenance}\n`);
  writeFileSync(join(recordedDirectory, recordedFileName(recordedPage)), fileContents);
  console.log(
    `  saved evals/pages/recorded/${recordedFileName(recordedPage)} (${fileContents.length} characters)`,
  );
}

terminal.close();
await browserContext.close();
console.log("\nrecord: done. Review the files with git diff before committing them.");
