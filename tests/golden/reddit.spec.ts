/**
 * Reddit, scrolled (Phase 4): GP-07 and PF-02 on a hand-written Reddit-shaped feed served at
 * reddit.com. Posts are hidden by the adapter's stylesheet until scanned; a page-world probe reads
 * every frame before paint, and a long-task observer records any task over 50 ms while 500 posts
 * arrive by scrolling.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { type BrowserContext, expect, type Page, test } from "@playwright/test";
import { loadEvalCase, numberField, stringField, stringListField } from "../support/eval-cases.ts";
import {
  addPacksThroughPopup,
  type ExtensionSession,
  launchExtensionSession,
} from "../support/extension-session.ts";
import { type FrameRecord, installFrameProbe, readFrameRecord } from "../support/frame-probe.ts";

const repositoryRoot = join(import.meta.dirname, "..", "..");
const feedAddress = "https://www.reddit.com/r/television/";

const wholePostCase = loadEvalCase("GP-07");
const scrollCase = loadEvalCase("PF-02");

/** Returns whether a labelled post ends blurred, and whether it ends visible. */
async function finalPostState(
  page: Page,
  label: string,
): Promise<{ blurred: boolean; visible: boolean }> {
  return page.evaluate((postLabel) => {
    const post = document.querySelector(`[data-eval-label="${postLabel}"]`);
    if (post === null) return { blurred: false, visible: false };
    return {
      blurred: post.classList.contains("sg-blur"),
      visible: getComputedStyle(post).visibility === "visible",
    };
  }, label);
}

test.describe
  .serial("Reddit, scrolled", () => {
    let session: ExtensionSession;
    let extensionContext: BrowserContext;
    let feedPage: Page;

    test.beforeAll(async () => {
      session = await launchExtensionSession();
      extensionContext = session.context;
      const feedHtml = readFileSync(
        join(repositoryRoot, stringField(wholePostCase.input, "page")),
        "utf8",
      );
      await extensionContext.route("https://www.reddit.com/**", async (route) => {
        const isFeed = new URL(route.request().url()).pathname === "/r/television/";
        await route.fulfill(
          isFeed
            ? { status: 200, contentType: "text/html; charset=utf-8", body: feedHtml }
            : { status: 404, body: "" },
        );
      });
      await extensionContext.addInitScript(installFrameProbe);
      expect(stringListField(wholePostCase.input, "active_packs")).toEqual(["game-of-thrones"]);
      await addPacksThroughPopup(session, [
        { popupEntry: "GoT", expectedTitle: "Game of Thrones", expectedPackId: "game-of-thrones" },
      ]);
      feedPage = await extensionContext.newPage();
      await feedPage.goto(feedAddress);
      await feedPage.waitForFunction(
        () => document.querySelector('[data-eval-label="title-attribute-post"].sg-blur') !== null,
      );
    });

    test.afterAll(async () => {
      await extensionContext.close();
    });

    test(`${wholePostCase.id}: ${wholePostCase.statement}`, async () => {
      for (const blurredLabel of stringListField(wholePostCase.expect, "blurred_labels")) {
        expect((await finalPostState(feedPage, blurredLabel)).blurred, blurredLabel).toBe(true);
      }
      for (const visibleLabel of stringListField(wholePostCase.expect, "visible_labels")) {
        expect(await finalPostState(feedPage, visibleLabel), visibleLabel).toEqual({
          blurred: false,
          visible: true,
        });
      }
    });

    test(`${scrollCase.id}: ${scrollCase.statement}`, async () => {
      const expectedPostCount = numberField(scrollCase.input, "scroll_items");
      for (let wheelStep = 0; wheelStep < 400; wheelStep += 1) {
        const generatedPostCount = await feedPage.evaluate(
          () => document.querySelectorAll("[data-eval-generated]").length,
        );
        if (generatedPostCount >= expectedPostCount) break;
        await feedPage.mouse.wheel(0, 1600);
        await feedPage.waitForTimeout(20);
      }
      await feedPage.waitForFunction(
        (postCount) =>
          document.querySelectorAll("[data-eval-generated]").length >= postCount &&
          document.querySelectorAll("shreddit-post:not(.sg-clear):not(.sg-blur)").length === 0,
        expectedPostCount,
      );
      const frameRecord: FrameRecord = await readFrameRecord(feedPage);
      const scrollSpoilerLabels = Object.keys(frameRecord.framesSeenByLabel).filter((label) =>
        label.startsWith("scroll-spoiler-"),
      );
      expect(scrollSpoilerLabels.length).toBeGreaterThan(60);
      const readableSpoilerFrames = scrollSpoilerLabels.reduce(
        (frameTotal, label) => frameTotal + (frameRecord.framesReadableByLabel[label] ?? 0),
        0,
      );
      expect(readableSpoilerFrames).toBe(
        numberField(scrollCase.expect, "matching_items_unblurred_in_viewport"),
      );
      const blurredSpoilerCount = await feedPage.evaluate(
        () => document.querySelectorAll("[data-eval-spoiler][data-eval-generated].sg-blur").length,
      );
      expect(blurredSpoilerCount).toBe(scrollSpoilerLabels.length);
      expect(
        frameRecord.longTaskMilliseconds.filter((taskMilliseconds) => taskMilliseconds > 50),
      ).toEqual([]);
    });
  });
