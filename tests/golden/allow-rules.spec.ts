/**
 * Why a block is blurred, and "Not a spoiler" (Phase 5): UI-04 (the hover card names the term and
 * pack, unreadable to the page) and UI-01 (a rule keeps the block visible on the next load, stores
 * no address, and can be deleted from the popup), with the popup's weekly panel counting it.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { type BrowserContext, expect, type Page, test } from "@playwright/test";
import { loadEvalCase, stringField, stringListField } from "../support/eval-cases.ts";
import {
  addPacksThroughPopup,
  type ExtensionSession,
  launchExtensionSession,
} from "../support/extension-session.ts";
import {
  hoverCardBoxesThroughDevTools,
  hoverCardTag,
  hoverLabel,
  pressHoverCardButton,
  readHoverCardTextThroughDevTools,
} from "../support/hover-card.ts";

const repositoryRoot = join(import.meta.dirname, "..", "..");
const fixtureOrigin = "https://forum.spoiler-guard.test";
const hoverCase = loadEvalCase("UI-04");
const allowRuleCase = loadEvalCase("UI-01");
const goldenPageAddress = `${fixtureOrigin}/got-forum-thread.html`;

/** Returns whether a labelled block, its ancestors and descendants are free of blur. */
async function isLabelClear(page: Page, label: string): Promise<boolean> {
  return page.evaluate((evalLabel) => {
    const labelled = document.querySelector(`[data-eval-label="${evalLabel}"]`);
    return (
      labelled !== null &&
      labelled.closest(".sg-blur") === null &&
      labelled.querySelector(".sg-blur") === null
    );
  }, label);
}

/** Loads the golden page and waits until every block is scanned. */
async function loadGoldenPage(page: Page): Promise<void> {
  await page.goto(goldenPageAddress);
  await page.waitForFunction(
    () => document.readyState === "complete" && document.querySelector(".sg-pending") === null,
  );
}

test.describe
  .serial("why it blurred, and not a spoiler", () => {
    let session: ExtensionSession;
    let extensionContext: BrowserContext;
    let goldenPage: Page;

    test.beforeAll(async () => {
      session = await launchExtensionSession();
      extensionContext = session.context;
      const goldenPageHtml = readFileSync(
        join(repositoryRoot, stringField(allowRuleCase.input, "page")),
        "utf8",
      );
      await extensionContext.route(`${fixtureOrigin}/**`, (route) =>
        route.fulfill(
          route.request().url() === goldenPageAddress
            ? { status: 200, contentType: "text/html; charset=utf-8", body: goldenPageHtml }
            : { status: 404, body: "" },
        ),
      );
      await addPacksThroughPopup(session, [
        { popupEntry: "GoT", expectedTitle: "Game of Thrones", expectedPackId: "game-of-thrones" },
      ]);
      goldenPage = await extensionContext.newPage();
      await loadGoldenPage(goldenPage);
    });

    test.afterAll(async () => {
      await extensionContext.close();
    });

    test(`${hoverCase.id}: ${hoverCase.statement}`, async () => {
      await hoverLabel(goldenPage, stringField(hoverCase.input, "hover_label"));
      const cardText = await readHoverCardTextThroughDevTools(goldenPage);
      for (const expectedText of stringListField(hoverCase.expect, "reason_contains")) {
        expect(cardText).toContain(expectedText);
      }
      const pageWorldReads = await goldenPage.evaluate((tag) => {
        const card = document.querySelector(tag);
        return card === null
          ? "no card"
          : `${card.shadowRoot === null ? "" : "open root"}${card.innerHTML}${card.textContent}`;
      }, hoverCardTag);
      expect(pageWorldReads).toBe(stringField(hoverCase.expect, "page_world_reads_of_card"));
      // Both buttons sit whole inside the card, so neither is clipped (found on a store screenshot).
      const { card, buttons } = await hoverCardBoxesThroughDevTools(goldenPage);
      expect(buttons.length).toBe(2);
      for (const button of buttons) {
        expect(button.top).toBeGreaterThanOrEqual(card.top);
        expect(button.bottom).toBeLessThanOrEqual(card.bottom);
      }
      await goldenPage.mouse.move(1, 1);
      await expect(goldenPage.locator(hoverCardTag)).toHaveCount(0);
    });

    test(`${allowRuleCase.id}: ${allowRuleCase.statement}`, async () => {
      const markedLabel = stringField(allowRuleCase.input, "mark_not_a_spoiler");
      await hoverLabel(goldenPage, markedLabel);
      await pressHoverCardButton(goldenPage, "not-a-spoiler");
      expect(await isLabelClear(goldenPage, markedLabel)).toBe(true);
      expect(allowRuleCase.input.reload).toBe(true);
      await loadGoldenPage(goldenPage);
      for (const visibleLabel of stringListField(allowRuleCase.expect, "visible_labels")) {
        expect(await isLabelClear(goldenPage, visibleLabel), visibleLabel).toBe(true);
      }
      expect(await isLabelClear(goldenPage, "red-wedding-post")).toBe(false);

      const popupPage = await extensionContext.newPage();
      await popupPage.goto(`chrome-extension://${session.extensionId}/popup.html`);
      const storedRulesText = await popupPage.evaluate(async () =>
        JSON.stringify(await chrome.storage.local.get("sg.allowRules")),
      );
      expect(storedRulesText).toContain("Daenerys");
      for (const forbiddenText of [
        ...stringListField(allowRuleCase.expect, "stored_rule_must_not_contain"),
        "spoiler-guard.test",
        "deserved",
      ]) {
        expect(storedRulesText).not.toContain(forbiddenText);
      }
      await expect(popupPage.locator("#allow-rule-count")).toContainText("1");
      await expect(popupPage.locator("#weekly-panel")).toContainText("1 marked not a spoiler");
      await popupPage.click("#delete-allow-rules");
      await expect(popupPage.locator("#allow-rule-count")).toContainText("0");
      await popupPage.close();
      await loadGoldenPage(goldenPage);
      expect(await isLabelClear(goldenPage, markedLabel)).toBe(false);
    });
  });
