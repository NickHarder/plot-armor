/**
 * YouTube with zero flash (Phase 3): FL-01, FL-02 and GP-05 on hand-written YouTube-shaped pages
 * served at youtube.com through request routing. A probe in the page's own world reads, before
 * every paint (in requestAnimationFrame), whether each card marked data-eval-spoiler is readable:
 * visible, and with no blur on it or any ancestor. A spoiler card must be readable in no frame.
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

const repositoryRoot = join(import.meta.dirname, "..", "..");
const searchAddress = "https://www.youtube.com/results?search_query=you+can+see+everything";
const watchAddress = "https://www.youtube.com/watch?v=eval-watch-page";

const firstPaintCase = loadEvalCase("FL-01");
const inSiteNavigationCase = loadEvalCase("FL-02");
const wholeCardCase = loadEvalCase("GP-05");

/** What the frame probe recorded, per card label. */
interface FlashRecord {
  readonly framesSeenByLabel: Record<string, number>;
  readonly framesReadableByLabel: Record<string, number>;
}

/** Installed in every page before its own scripts: counts readable frames of each spoiler card. */
function installFrameProbe(): void {
  const probeState = {
    framesSeenByLabel: {} as Record<string, number>,
    framesReadableByLabel: {} as Record<string, number>,
  };
  (window as unknown as { evalFlashRecord: typeof probeState }).evalFlashRecord = probeState;
  const isReadable = (cardElement: Element): boolean => {
    const cardStyle = getComputedStyle(cardElement);
    if (cardStyle.visibility !== "visible" || cardStyle.display === "none") return false;
    for (
      let ancestor: Element | null = cardElement;
      ancestor !== null;
      ancestor = ancestor.parentElement
    ) {
      if (getComputedStyle(ancestor).filter.includes("blur")) return false;
    }
    return true;
  };
  const inspectFrame = (): void => {
    for (const spoilerCard of document.querySelectorAll("[data-eval-spoiler]")) {
      const cardLabel = spoilerCard.getAttribute("data-eval-label") ?? "unlabelled";
      probeState.framesSeenByLabel[cardLabel] = (probeState.framesSeenByLabel[cardLabel] ?? 0) + 1;
      if (isReadable(spoilerCard)) {
        probeState.framesReadableByLabel[cardLabel] =
          (probeState.framesReadableByLabel[cardLabel] ?? 0) + 1;
      }
    }
    requestAnimationFrame(inspectFrame);
  };
  requestAnimationFrame(inspectFrame);
}

/** Returns the frame probe's record from the page's own world. */
async function readFlashRecord(page: Page): Promise<FlashRecord> {
  return page.evaluate(
    () => (window as unknown as { evalFlashRecord: FlashRecord }).evalFlashRecord,
  );
}

/** Returns whether a labelled card ends blurred, and whether it ends visible to the person. */
async function finalCardState(
  page: Page,
  label: string,
): Promise<{ blurred: boolean; visible: boolean }> {
  return page.evaluate((cardLabel) => {
    const card = document.querySelector(`[data-eval-label="${cardLabel}"]`);
    if (card === null) return { blurred: false, visible: false };
    return {
      blurred: card.classList.contains("sg-blur"),
      visible: getComputedStyle(card).visibility === "visible",
    };
  }, label);
}

test.describe
  .serial("YouTube with zero flash", () => {
    let session: ExtensionSession;
    let extensionContext: BrowserContext;
    let youtubePage: Page;

    test.beforeAll(async () => {
      session = await launchExtensionSession();
      extensionContext = session.context;
      const searchPageHtml = readFileSync(
        join(repositoryRoot, stringField(firstPaintCase.input, "page")),
        "utf8",
      );
      const watchPageHtml = readFileSync(
        join(repositoryRoot, stringField(inSiteNavigationCase.input, "navigate_in_site_to")),
        "utf8",
      );
      await extensionContext.route("https://www.youtube.com/**", async (route) => {
        const requestedPath = new URL(route.request().url()).pathname;
        const pageHtml =
          requestedPath === "/results"
            ? searchPageHtml
            : requestedPath === "/watch"
              ? watchPageHtml
              : "";
        await route.fulfill(
          pageHtml === ""
            ? { status: 404, body: "" }
            : { status: 200, contentType: "text/html; charset=utf-8", body: pageHtml },
        );
      });
      await extensionContext.addInitScript(installFrameProbe);
      expect(stringListField(firstPaintCase.input, "active_packs")).toEqual([
        "you-can-see-everything",
      ]);
      await addPacksThroughPopup(session, [
        {
          popupEntry: "You Can See Everything",
          expectedTitle: "You Can See Everything",
          expectedPackId: "you-can-see-everything",
        },
      ]);
      youtubePage = await extensionContext.newPage();
      await youtubePage.goto(searchAddress);
      await youtubePage.waitForFunction(
        () => document.querySelector('[data-eval-label="review-card"].sg-blur') !== null,
      );
    });

    test.afterAll(async () => {
      await extensionContext.close();
    });

    test(`${firstPaintCase.id}: ${firstPaintCase.statement}`, async () => {
      const flashRecord = await readFlashRecord(youtubePage);
      expect(flashRecord.framesSeenByLabel["review-card"] ?? 0).toBeGreaterThan(0);
      expect(flashRecord.framesReadableByLabel["review-card"] ?? 0).toBe(
        numberField(firstPaintCase.expect, "frames_with_matching_card_readable"),
      );
      // Hiding until scanned must end: the innocent cards end visible and unblurred.
      for (const innocentLabel of ["innocent-card", "pasta-card"]) {
        expect(await finalCardState(youtubePage, innocentLabel), innocentLabel).toEqual({
          blurred: false,
          visible: true,
        });
      }
    });

    test(`${wholeCardCase.id}: ${wholeCardCase.statement}`, async () => {
      for (const blurredLabel of stringListField(wholeCardCase.expect, "blurred_labels")) {
        expect((await finalCardState(youtubePage, blurredLabel)).blurred, blurredLabel).toBe(true);
      }
      const partsInsideTheBlur = await youtubePage.evaluate(() => {
        const card = document.querySelector('[data-eval-label="review-card"]');
        const partSelectors: Record<string, string> = {
          title: "#video-title",
          thumbnail: "#thumbnail",
          channel: "ytd-channel-name",
        };
        return Object.entries(partSelectors)
          .filter(
            ([, partSelector]) => card?.querySelector(partSelector)?.closest(".sg-blur") === card,
          )
          .map(([partName]) => partName);
      });
      expect(partsInsideTheBlur.sort()).toEqual(
        stringListField(wholeCardCase.expect, "blurred_parts").sort(),
      );
    });

    test(`${inSiteNavigationCase.id}: ${inSiteNavigationCase.statement}`, async () => {
      await youtubePage.evaluate(
        (address) =>
          (
            window as unknown as { evalNavigateInSite: (to: string) => Promise<void> }
          ).evalNavigateInSite(address),
        watchAddress,
      );
      await youtubePage.waitForFunction(
        () => document.querySelector('[data-eval-label="ending-card"].sg-blur') !== null,
      );
      const documentMarker = await youtubePage.evaluate(
        () => (window as unknown as { evalDocumentMarker?: string }).evalDocumentMarker,
      );
      expect(documentMarker, "no document loaded during the navigation").toBe("loaded once");
      expect(youtubePage.url()).toBe(watchAddress);
      const flashRecord = await readFlashRecord(youtubePage);
      expect(flashRecord.framesSeenByLabel["ending-card"] ?? 0).toBeGreaterThan(0);
      expect(flashRecord.framesReadableByLabel["ending-card"] ?? 0).toBe(
        numberField(inSiteNavigationCase.expect, "frames_with_matching_card_readable"),
      );
      expect(await finalCardState(youtubePage, "bread-card")).toEqual({
        blurred: false,
        visible: true,
      });
    });
  });
