/**
 * Packs shared as files (UC9 of the brief): PK-09, a person's own terms are exported from the popup
 * as a pack file, and that file imported in a second profile's popup blocks the title there.
 */
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, type Page, test } from "@playwright/test";
import { loadEvalCase, stringField, stringListField } from "../support/eval-cases.ts";
import {
  type ExtensionSession,
  launchExtensionSession,
  settingsAddress,
} from "../support/extension-session.ts";
import { blurredLabels, waitForSettledPage } from "../support/page-marks.ts";

const repositoryRoot = join(import.meta.dirname, "..", "..");
const sharedPackCase = loadEvalCase("PK-09");
const fixtureOrigin = "https://forum.plot-armor.test";

/** Opens the settings page, where packs are shared. */
async function openSettings(session: ExtensionSession): Promise<Page> {
  const settingsPage = await session.context.newPage();
  await settingsPage.goto(settingsAddress(session));
  return settingsPage;
}

test(`${sharedPackCase.id}: ${sharedPackCase.statement}`, async () => {
  const personalTerms = stringListField(sharedPackCase.input, "personal_terms");
  const packTitle = stringField(sharedPackCase.input, "pack_title");

  // The sharer: adds their own terms and exports them as a pack file.
  const sharingSession = await launchExtensionSession();
  const sharingPopup = await openSettings(sharingSession);
  for (const personalTerm of personalTerms) {
    await sharingPopup.fill("#personal-term", personalTerm);
    await sharingPopup.click("#add-personal-term");
    await expect(sharingPopup.locator("#personal-terms")).toContainText(personalTerm);
  }
  await sharingPopup.fill("#personal-pack-title", packTitle);
  const downloadPromise = sharingPopup.waitForEvent("download");
  await sharingPopup.click("#export-personal-terms");
  const download = await downloadPromise;
  // Saved outside the profile, which deletes its downloads when it closes.
  const exportedPath = join(mkdtempSync(join(tmpdir(), "plot-armor-pack-file-")), "pack.json");
  await download.saveAs(exportedPath);
  const exportedPack = JSON.parse(readFileSync(exportedPath, "utf8")) as {
    id: string;
    strong: string[];
  };
  await sharingSession.context.close();
  expect(exportedPack.id).toBe(stringField(sharedPackCase.expect, "exported_pack_id"));
  expect(exportedPack.strong).toEqual(stringListField(sharedPackCase.expect, "exported_strong"));

  // The receiver: imports the file in a profile of their own.
  const receivingSession = await launchExtensionSession();
  const pageHtml = readFileSync(
    join(repositoryRoot, stringField(sharedPackCase.input, "page")),
    "utf8",
  );
  await receivingSession.context.route(`${fixtureOrigin}/**`, (route) =>
    route.fulfill({ status: 200, contentType: "text/html; charset=utf-8", body: pageHtml }),
  );
  const receivingPopup = await openSettings(receivingSession);
  await receivingPopup.setInputFiles("#import-pack", exportedPath);
  await expect(receivingPopup.locator("#import-result")).toContainText(packTitle);
  const importedPackId = stringField(sharedPackCase.expect, "exported_pack_id");
  const blockedListPage = await receivingSession.context.newPage();
  await blockedListPage.goto(`chrome-extension://${receivingSession.extensionId}/popup.html`);
  await expect(blockedListPage.locator(`#badge-${importedPackId}`)).toHaveText(
    stringField(sharedPackCase.expect, "badge_after_import"),
  );
  await receivingPopup.waitForFunction(async (packId) => {
    const stored = await chrome.storage.local.get("sg.activeTermSet");
    return JSON.stringify(stored).includes(`"${packId}"`);
  }, importedPackId);
  const storedBlockList = await receivingPopup.evaluate(
    async () => (await chrome.storage.local.get("sg.blockList"))["sg.blockList"],
  );

  const forumPage = await receivingSession.context.newPage();
  await forumPage.goto(`${fixtureOrigin}/harbor-lights.html`);
  await waitForSettledPage(forumPage);
  const blurred = await blurredLabels(forumPage);
  await receivingSession.context.close();
  expect(storedBlockList).toEqual(
    stringListField(sharedPackCase.expect, "block_list_after_import"),
  );
  for (const label of stringListField(sharedPackCase.expect, "blurred")) {
    expect(blurred, label).toContain(label);
  }
  for (const label of stringListField(sharedPackCase.expect, "not_blurred")) {
    expect(blurred, label).not.toContain(label);
  }
});
