/**
 * The page reducer (scripts/recording/reduce_page.ts), run in Chromium on a fixture full of
 * private strings: after reduction no name, handle, address, link, token or image address is left,
 * while every element, its tag, and the structural attributes adapters read (class, role,
 * data-testid, slot) are kept, so a recorded page can be committed (docs/AUDIT.md, test data).
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { chromium, expect, test } from "@playwright/test";
import { reducePageInBrowser } from "../../scripts/recording/reduce_page.ts";

const fixturePath = join(
  import.meta.dirname,
  "..",
  "..",
  "evals",
  "pages",
  "reduction-fixture.html",
);
const privateStrings = [
  "Alice",
  "alice",
  "Bob",
  "bob_sample",
  "Example Road",
  "1234567890",
  "secret-token-123",
  "pbs.example.com",
  "lake",
  "neighbour",
];

test("the reducer removes every private string and keeps the structure adapters read", async () => {
  const browser = await chromium.launch({ channel: "chromium" });
  const page = await browser.newPage();
  await page.setContent(readFileSync(fixturePath, "utf8"));
  const originalTags = await page.evaluate(() =>
    [...document.body.querySelectorAll("*")].map((element) => element.tagName),
  );
  const reducedHtml = await page.evaluate(reducePageInBrowser);
  await page.setContent(reducedHtml);
  const reducedTags = await page.evaluate(() =>
    [...document.body.querySelectorAll("*")].map((element) => element.tagName),
  );
  const keptAttributes = await page.evaluate(() => ({
    testIds: [...document.querySelectorAll("[data-testid]")].map((element) =>
      element.getAttribute("data-testid"),
    ),
    mainClass: document.querySelector("main")?.getAttribute("class"),
    mainRole: document.querySelector("main")?.getAttribute("role"),
    postHasTitle: document.querySelector("shreddit-post")?.hasAttribute("post-title"),
    bodySlot: document.querySelector("[slot='text-body']") !== null,
    imageSources: [...document.querySelectorAll("img")].map((image) => image.getAttribute("src")),
    scriptCount: document.querySelectorAll("script").length,
    postTextLength: document.querySelector("[data-testid='tweetText']")?.textContent?.length ?? 0,
  }));
  await browser.close();

  expect(reducedTags).toEqual(originalTags.filter((tag) => tag !== "SCRIPT" && tag !== "STYLE"));
  for (const privateString of privateStrings) {
    expect(reducedHtml, privateString).not.toContain(privateString);
  }
  expect(keptAttributes.testIds).toEqual(["tweet", "User-Name", "tweetText"]);
  expect(keptAttributes.mainClass).toBe("feed");
  expect(keptAttributes.mainRole).toBe("main");
  expect(keptAttributes.postHasTitle).toBe(true);
  expect(keptAttributes.bodySlot).toBe(true);
  expect(keptAttributes.imageSources).toEqual([null]);
  expect(keptAttributes.scriptCount).toBe(0);
  expect(keptAttributes.postTextLength).toBeGreaterThan(20);
});
