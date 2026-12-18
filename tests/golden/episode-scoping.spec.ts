/**
 * Episode-aware scoping (GP-11): a blocked title watched up to an episode, set in the popup, leaves
 * the characters already met visible and keeps later and unknown ones blurred.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "@playwright/test";
import { loadEvalCase, numberField, stringField, stringListField } from "../support/eval-cases.ts";
import {
  downloadDailyFile,
  launchExtensionSession,
  openPackOptions,
} from "../support/extension-session.ts";
import { blurredLabels, waitForSettledPage } from "../support/page-marks.ts";

const repositoryRoot = join(import.meta.dirname, "..", "..");
const scopingCase = loadEvalCase("GP-11");
const fixtureOrigin = "https://forum.plot-armor.test";

test(`${scopingCase.id}: ${scopingCase.statement}`, async () => {
  const session = await launchExtensionSession();
  await downloadDailyFile(
    session,
    readFileSync(join(repositoryRoot, stringField(scopingCase.input, "daily_bundle")), "utf8"),
  );
  const pageHtml = readFileSync(
    join(repositoryRoot, stringField(scopingCase.input, "page")),
    "utf8",
  );
  await session.context.route(`${fixtureOrigin}/**`, (route) =>
    route.fulfill({ status: 200, contentType: "text/html; charset=utf-8", body: pageHtml }),
  );
  const packId = stringField(scopingCase.input, "blocked_pack");
  const popupPage = await session.context.newPage();
  await popupPage.goto(`chrome-extension://${session.extensionId}/popup.html`);
  await popupPage.click(`#trending-add-${packId}`);
  await openPackOptions(popupPage, packId);
  await popupPage.fill(
    `#watched-season-${packId}`,
    String(numberField(scopingCase.input, "watched_season")),
  );
  await popupPage.fill(
    `#watched-episode-${packId}`,
    String(numberField(scopingCase.input, "watched_episode")),
  );
  await popupPage.dispatchEvent(`#watched-episode-${packId}`, "change");
  const watchedThrough = stringField(scopingCase.expect, "watched_through");
  await popupPage.waitForFunction(
    async ([scopedPackId, episode]) => {
      const stored = await chrome.storage.local.get(["sg.watchedThrough", "sg.activeTermSet"]);
      const watched = stored["sg.watchedThrough"] as Record<string, string> | undefined;
      const activePacks = (
        stored["sg.activeTermSet"] as { packs?: { packId: string; strong: string[] }[] }
      )?.packs;
      const scopedPack = activePacks?.find((pack) => pack.packId === scopedPackId);
      return (
        watched?.[scopedPackId] === episode &&
        scopedPack !== undefined &&
        !scopedPack.strong.includes("Marisol Quintavalle")
      );
    },
    [packId, watchedThrough] as const,
  );
  await expect(popupPage.locator("#blocked-packs")).toContainText(watchedThrough);

  const forumPage = await session.context.newPage();
  await forumPage.goto(`${fixtureOrigin}/weekend.html`);
  await waitForSettledPage(forumPage);
  const blurred = await blurredLabels(forumPage);
  await session.context.close();
  for (const label of stringListField(scopingCase.expect, "blurred_labels")) {
    expect(blurred, label).toContain(label);
  }
  for (const label of stringListField(scopingCase.expect, "visible_labels")) {
    expect(blurred, label).not.toContain(label);
  }
});
