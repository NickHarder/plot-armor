/**
 * The tracer bullet end to end: "GoT" typed into the real popup, the block list stored, the service
 * worker's merge, the content script's blur on a golden page, a click to reveal, and the checks
 * that nothing names a term in the page, no node is removed and no request leaves the browser.
 * Cases GP-01 to GP-04, GP-17 and PV-01 (evals/cases/).
 */
import { readFileSync } from "node:fs";
import { basename, join } from "node:path";
import { type BrowserContext, expect, type Page, test } from "@playwright/test";
import { loadEvalCase, stringField, stringListField } from "../support/eval-cases.ts";
import { addPacksThroughPopup, launchExtensionSession } from "../support/extension-session.ts";

const repositoryRoot = join(import.meta.dirname, "..", "..");
/** Golden pages are served at this origin, which no real site uses. */
const fixtureOrigin = "https://forum.plot-armor.test";

const blurredAndCleanCase = loadEvalCase("GP-01");
const revealCase = loadEvalCase("GP-02");
const pageWorldCase = loadEvalCase("GP-03");
const noRemovalCase = loadEvalCase("GP-04");
const noRequestCase = loadEvalCase("PV-01");
const screenReaderCase = loadEvalCase("GP-17");

/** Returns the address a golden page file is served at. */
function fixtureAddressFor(goldenPagePath: string): string {
  return `${fixtureOrigin}/${basename(goldenPagePath)}`;
}

/** Returns whether the labelled element, or one of its ancestors, carries the blur class. */
async function isLabelBlurred(page: Page, label: string): Promise<boolean> {
  return page.evaluate(
    (evalLabel) =>
      document.querySelector(`[data-eval-label="${evalLabel}"]`)?.closest(".sg-blur") !== null,
    label,
  );
}

/** Returns whether the labelled element, its ancestors and its descendants are all free of blur. */
async function isLabelFullyClear(page: Page, label: string): Promise<boolean> {
  return page.evaluate((evalLabel) => {
    const labelledElement = document.querySelector(`[data-eval-label="${evalLabel}"]`);
    return (
      labelledElement !== null &&
      labelledElement.closest(".sg-blur") === null &&
      labelledElement.querySelector(".sg-blur") === null
    );
  }, label);
}

test.describe
  .serial("the Game of Thrones tracer bullet", () => {
    let extensionContext: BrowserContext;
    let goldenPage: Page;
    let requestedAddressesOfSession: string[] = [];

    test.beforeAll(async () => {
      const goldenPagePath = stringField(blurredAndCleanCase.input, "page");
      const goldenPageHtml = readFileSync(join(repositoryRoot, goldenPagePath), "utf8");
      const session = await launchExtensionSession();
      extensionContext = session.context;
      await extensionContext.route(`${fixtureOrigin}/**`, async (route) => {
        const isGoldenPage = route.request().url() === fixtureAddressFor(goldenPagePath);
        await route.fulfill(
          isGoldenPage
            ? { status: 200, contentType: "text/html; charset=utf-8", body: goldenPageHtml }
            : { status: 404, body: "" },
        );
      });
      // The popup is the real input layer: "GoT" resolves, is added, and the worker merges it.
      await addPacksThroughPopup(session, [
        { popupEntry: "GoT", expectedTitle: "Game of Thrones", expectedPackId: "game-of-thrones" },
      ]);
      requestedAddressesOfSession = session.requestedAddresses;

      goldenPage = await extensionContext.newPage();
      await goldenPage.goto(fixtureAddressFor(goldenPagePath));
      await goldenPage.waitForFunction(
        () => document.readyState === "complete" && document.querySelector(".sg-pending") === null,
      );
    });

    test.afterAll(async () => {
      await extensionContext.close();
    });

    test(`${blurredAndCleanCase.id}: ${blurredAndCleanCase.statement}`, async () => {
      const blurredLabels = stringListField(blurredAndCleanCase.expect, "blurred_labels");
      const visibleLabels = stringListField(blurredAndCleanCase.expect, "visible_labels");
      expect(blurredLabels.length).toBeGreaterThanOrEqual(
        Number(blurredAndCleanCase.expect.min_blurred),
      );
      for (const blurredLabel of blurredLabels) {
        expect(await isLabelBlurred(goldenPage, blurredLabel), blurredLabel).toBe(true);
      }
      for (const visibleLabel of visibleLabels) {
        expect(await isLabelFullyClear(goldenPage, visibleLabel), visibleLabel).toBe(true);
      }
      // The class alone proves nothing if the stylesheet did not load: the blur must be drawn.
      const firstBlurredFilter = await goldenPage.evaluate((evalLabel) => {
        const blurredElement = document
          .querySelector(`[data-eval-label="${evalLabel}"]`)
          ?.closest(".sg-blur");
        return blurredElement ? getComputedStyle(blurredElement).filter : "";
      }, blurredLabels[0] ?? "");
      expect(firstBlurredFilter).toContain("blur");
    });

    test(`${pageWorldCase.id}: ${pageWorldCase.statement}`, async () => {
      const forbiddenWords = stringListField(
        pageWorldCase.expect,
        "extension_writes_must_not_contain",
      );
      const allowedClassNames = stringListField(pageWorldCase.expect, "allowed_class_names");
      const allowedAttributes = stringListField(pageWorldCase.expect, "allowed_attributes");
      expect(stringField(pageWorldCase.input, "read_from")).toBe("page-world");
      // page.evaluate runs in the page's own world, where the site's scripts run.
      const extensionWrites = await goldenPage.evaluate(async () => {
        const sourceHtml = await (await fetch(location.href)).text();
        const sourceDocument = new DOMParser().parseFromString(sourceHtml, "text/html");
        const liveElements = [...document.querySelectorAll("*")];
        const sourceElements = [...sourceDocument.querySelectorAll("*")];
        const addedClassNames: string[] = [];
        const otherDifferences: string[] = [];
        if (liveElements.length !== sourceElements.length) {
          otherDifferences.push(`element count ${liveElements.length} != ${sourceElements.length}`);
        }
        liveElements.forEach((liveElement, elementIndex) => {
          const sourceElement = sourceElements[elementIndex];
          if (!sourceElement || sourceElement.tagName !== liveElement.tagName) {
            otherDifferences.push(`element ${elementIndex} differs`);
            return;
          }
          const sourceClassNames = new Set(sourceElement.classList);
          for (const liveClassName of liveElement.classList) {
            if (!sourceClassNames.has(liveClassName)) addedClassNames.push(liveClassName);
          }
          for (const attributeName of liveElement.getAttributeNames()) {
            if (attributeName === "class") continue;
            const liveValue = liveElement.getAttribute(attributeName);
            if (liveValue !== sourceElement.getAttribute(attributeName)) {
              otherDifferences.push(`${attributeName}="${liveValue}"`);
            }
          }
          if (
            liveElement.children.length === 0 &&
            liveElement.textContent !== sourceElement.textContent
          ) {
            otherDifferences.push(`text "${liveElement.textContent}"`);
          }
        });
        return { addedClassNames, otherDifferences };
      });
      expect(extensionWrites.addedClassNames.length).toBeGreaterThan(0);
      for (const addedClassName of extensionWrites.addedClassNames) {
        expect(allowedClassNames).toContain(addedClassName);
      }
      expect(
        extensionWrites.otherDifferences.filter(
          (difference) => !allowedAttributes.includes(difference),
        ),
      ).toEqual([]);
      const everythingWritten = JSON.stringify(extensionWrites).toLowerCase();
      for (const forbiddenWord of forbiddenWords) {
        expect(everythingWritten).not.toContain(forbiddenWord.toLowerCase());
      }
    });

    test(`${noRemovalCase.id}: ${noRemovalCase.statement}`, async () => {
      const typedLabel = stringField(noRemovalCase.input, "type_into_label");
      const typedText = stringField(noRemovalCase.input, "typed_text");
      await goldenPage.locator(`[data-eval-label="${typedLabel}"] textarea`).fill(typedText);
      await goldenPage.locator(`[data-eval-label="${typedLabel}"] textarea`).press("Space");
      for (const visibleLabel of stringListField(noRemovalCase.expect, "visible_labels")) {
        expect(await isLabelFullyClear(goldenPage, visibleLabel), visibleLabel).toBe(true);
      }
      const goldenPagePath = stringField(noRemovalCase.input, "page");
      const sourceHtml = readFileSync(join(repositoryRoot, goldenPagePath), "utf8");
      const sourceElementCount = await goldenPage.evaluate(
        (html) => new DOMParser().parseFromString(html, "text/html").querySelectorAll("*").length,
        sourceHtml,
      );
      const liveElementCount = await goldenPage.evaluate(
        () => document.querySelectorAll("*").length,
      );
      expect(noRemovalCase.expect.removed_nodes).toBe(0);
      expect(sourceElementCount - liveElementCount).toBe(0);
    });

    test(`${revealCase.id}: ${revealCase.statement}`, async () => {
      const clickedLabel = stringField(revealCase.input, "click_label");
      await goldenPage.click(`[data-eval-label="${clickedLabel}"]`);
      for (const revealedLabel of stringListField(revealCase.expect, "revealed_labels")) {
        expect(await isLabelFullyClear(goldenPage, revealedLabel), revealedLabel).toBe(true);
      }
      for (const blurredLabel of stringListField(revealCase.expect, "still_blurred_labels")) {
        expect(await isLabelBlurred(goldenPage, blurredLabel), blurredLabel).toBe(true);
      }
      expect(goldenPage.url()).toBe(fixtureAddressFor(stringField(revealCase.input, "page")));
    });

    test(`${screenReaderCase.id}: ${screenReaderCase.statement}`, async () => {
      const label = stringField(screenReaderCase.input, "press_enter_on_label");
      const spokenName = stringField(screenReaderCase.expect, "spoken_name");
      const blurredBlock = goldenPage
        .locator(`[data-eval-label="${label}"]`)
        .locator("xpath=ancestor-or-self::*[contains(concat(' ', @class, ' '), ' sg-blur ')][1]");
      await expect(blurredBlock).toHaveAttribute("role", "button");
      await expect(blurredBlock).toHaveAttribute("aria-label", spokenName);
      await expect(goldenPage.getByRole("button", { name: spokenName }).first()).toBeVisible();
      const hiddenFromReaders = await blurredBlock.evaluate((block) =>
        [...block.children].every((child) => child instanceof HTMLElement && child.inert),
      );
      expect(hiddenFromReaders).toBe(true);
      await blurredBlock.focus();
      await goldenPage.keyboard.press("Enter");
      for (const revealedLabel of stringListField(screenReaderCase.expect, "revealed_labels")) {
        expect(await isLabelFullyClear(goldenPage, revealedLabel), revealedLabel).toBe(true);
      }
      const revealedBlock = goldenPage.locator(`[data-eval-label="${label}"]`);
      expect(await revealedBlock.evaluate((element) => element.closest("[inert]"))).toBeNull();
      expect(goldenPage.url()).toBe(fixtureAddressFor(stringField(screenReaderCase.input, "page")));
    });

    test(`${noRequestCase.id}: ${noRequestCase.statement}`, async () => {
      const requestedAddresses = requestedAddressesOfSession;
      const requestsLeavingTheBrowser = requestedAddresses.filter(
        (address) =>
          !address.startsWith(`${fixtureOrigin}/`) && !address.startsWith("chrome-extension://"),
      );
      expect(requestedAddresses.length).toBeGreaterThan(0);
      expect(noRequestCase.expect.extension_requests).toBe(0);
      expect(requestsLeavingTheBrowser).toEqual([]);
    });
  });
