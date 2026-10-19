/**
 * Hidden scores (GP-12, UC10 of the brief): a team's scores hidden in the popup blur a result that
 * names it, not its fixtures or news, until the game is marked watched.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "@playwright/test";
import { loadEvalCase, stringField, stringListField } from "../support/eval-cases.ts";
import { launchExtensionSession } from "../support/extension-session.ts";
import { blurredLabels, waitForSettledPage } from "../support/page-marks.ts";

const repositoryRoot = join(import.meta.dirname, "..", "..");
const scoresCase = loadEvalCase("GP-12");
const fixtureOrigin = "https://forum.spoiler-guard.test";

test(`${scoresCase.id}: ${scoresCase.statement}`, async () => {
  const session = await launchExtensionSession();
  const pageHtml = readFileSync(
    join(repositoryRoot, stringField(scoresCase.input, "page")),
    "utf8",
  );
  await session.context.route(`${fixtureOrigin}/**`, (route) =>
    route.fulfill({ status: 200, contentType: "text/html; charset=utf-8", body: pageHtml }),
  );
  const team = stringField(scoresCase.input, "team");
  const popupPage = await session.context.newPage();
  await popupPage.goto(`chrome-extension://${session.extensionId}/popup.html`);
  await popupPage.fill("#score-team", team);
  await popupPage.click("#add-score-team");
  await expect(popupPage.locator("#score-teams")).toContainText(team);
  await popupPage.waitForFunction(async () => {
    const stored = await chrome.storage.local.get("sg.activeTermSet");
    return JSON.stringify(stored).includes('"scoresOnly":true');
  });

  const beforePage = await session.context.newPage();
  await beforePage.goto(`${fixtureOrigin}/weekend.html`);
  await waitForSettledPage(beforePage);
  const blurredBefore = await blurredLabels(beforePage);
  for (const label of stringListField(scoresCase.expect, "blurred_labels")) {
    expect(blurredBefore, label).toContain(label);
  }
  for (const label of stringListField(scoresCase.expect, "visible_labels")) {
    expect(blurredBefore, label).not.toContain(label);
  }

  await popupPage.click(`#score-watched-${team.toLowerCase()}`);
  await popupPage.waitForFunction(async () => {
    const stored = await chrome.storage.local.get("sg.activeTermSet");
    return !JSON.stringify(stored).includes('"scoresOnly":true');
  });
  const afterPage = await session.context.newPage();
  await afterPage.goto(`${fixtureOrigin}/weekend.html`);
  await waitForSettledPage(afterPage);
  const blurredAfter = await blurredLabels(afterPage);
  await session.context.close();
  expect(blurredAfter).toEqual(stringListField(scoresCase.expect, "blurred_after_watched"));
});
