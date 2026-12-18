/**
 * GP-08, strict mode (the brief's "unknown shows"; P-04): with strict mode on for a blocked title,
 * every text block of a page whose title names it is blurred before it paints, and the hover card
 * names the trigger; with strict mode off, the same page blurs only the block with a term. Strict
 * mode is switched on through the popup.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "@playwright/test";
import { loadEvalCase, stringField, stringListField } from "../support/eval-cases.ts";
import {
  addPacksThroughPopup,
  launchExtensionSession,
  openPackOptions,
} from "../support/extension-session.ts";
import { hoverLabel, readHoverCardTextThroughDevTools } from "../support/hover-card.ts";

const repositoryRoot = join(import.meta.dirname, "..", "..");
const fixtureOrigin = "https://forum.plot-armor.test";
const strictCase = loadEvalCase("GP-08");
const blockedPackId = stringField(strictCase.input, "blocked_pack");

/** Returns the labels of the page's blocks that are blurred. */
async function blurredLabels(page: import("@playwright/test").Page): Promise<string[]> {
  return page.evaluate(() =>
    [...document.querySelectorAll("[data-eval-label]")]
      .filter((element) => element.closest(".sg-blur") !== null)
      .map((element) => element.getAttribute("data-eval-label") ?? ""),
  );
}

for (const strictModeOn of [true, false]) {
  test(`${strictCase.id}: strict mode ${strictModeOn ? "on" : "off"}`, async () => {
    const session = await launchExtensionSession();
    const pageHtml = readFileSync(
      join(repositoryRoot, stringField(strictCase.input, "page")),
      "utf8",
    );
    await session.context.route(`${fixtureOrigin}/**`, (route) =>
      route.fulfill({ status: 200, contentType: "text/html; charset=utf-8", body: pageHtml }),
    );
    await addPacksThroughPopup(session, [
      { popupEntry: "GoT", expectedTitle: "Game of Thrones", expectedPackId: blockedPackId },
    ]);
    if (strictModeOn) {
      const popupPage = await session.context.newPage();
      await popupPage.goto(`chrome-extension://${session.extensionId}/popup.html`);
      await openPackOptions(popupPage, blockedPackId);
      await popupPage.check(`#strict-${blockedPackId}`);
      await popupPage.waitForFunction(async () =>
        JSON.stringify(await chrome.storage.local.get("sg.activeTermSet")).includes(
          '"strict":true',
        ),
      );
      await popupPage.close();
    }
    const page = await session.context.newPage();
    await page.goto(`${fixtureOrigin}/talk/last-season.html`);
    await page.waitForFunction(
      () => document.readyState === "complete" && document.querySelector(".sg-pending") === null,
    );
    const expectedLabels = stringListField(
      strictCase.expect,
      strictModeOn ? "strict_blurred_labels" : "not_strict_blurred_labels",
    );
    expect((await blurredLabels(page)).sort()).toEqual([...expectedLabels].sort());
    expect(await page.evaluate(() => document.querySelector("textarea")?.closest(".sg-blur"))).toBe(
      null,
    );
    if (strictModeOn) {
      await hoverLabel(page, "comment-one");
      expect(await readHoverCardTextThroughDevTools(page)).toContain(
        stringField(strictCase.expect, "hover_reason"),
      );
    }
    await session.context.close();
  });
}
