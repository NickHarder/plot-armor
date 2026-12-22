/**
 * UI-12: the popup turns Plot Armor off for the site of the tab it opened over, or pauses it
 * everywhere, as Plainlink and No Sale allow. A paused page is left as the site sent it, at once
 * and on every load; other sites still blur; turned back on, the site blurs again on its next load.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, type Page, test } from "@playwright/test";
import { loadEvalCase, numberField, stringField } from "../support/eval-cases.ts";
import {
  addPacksThroughPopup,
  type ExtensionSession,
  launchExtensionSession,
} from "../support/extension-session.ts";
import { blurredLabels, waitForSettledPage } from "../support/page-marks.ts";

const repositoryRoot = join(import.meta.dirname, "..", "..");
const pauseCase = loadEvalCase("UI-12");

/** Opens the popup over a page, as the toolbar button does: the page stays the active tab. */
async function openPopupOver(session: ExtensionSession, page: Page): Promise<Page> {
  const popupPage = await session.context.newPage();
  await page.bringToFront();
  await popupPage.goto(`chrome-extension://${session.extensionId}/popup.html`);
  return popupPage;
}

/** Checks what a switch says, in its words and to a screen reader. */
async function expectSwitch(popupPage: Page, selector: string, isOn: boolean): Promise<void> {
  await expect(popupPage.locator(selector)).toHaveText(isOn ? "On" : "Off");
  await expect(popupPage.locator(selector)).toHaveAttribute("aria-checked", String(isOn));
}

/** Loads a page of a site and returns the labels it blurred once settled. */
async function blurredOnLoad(page: Page, address: string): Promise<string[]> {
  await page.goto(address);
  await waitForSettledPage(page);
  return blurredLabels(page);
}

test(`${pauseCase.id}: ${pauseCase.statement}`, async () => {
  const session = await launchExtensionSession();
  const pageHtml = readFileSync(join(repositoryRoot, stringField(pauseCase.input, "page")), "utf8");
  const pausedSite = stringField(pauseCase.input, "paused_site");
  const otherSite = stringField(pauseCase.input, "other_site");
  for (const site of [pausedSite, otherSite]) {
    await session.context.route(`https://${site}/**`, (route) =>
      route.fulfill({ status: 200, contentType: "text/html; charset=utf-8", body: pageHtml }),
    );
  }
  await addPacksThroughPopup(session, [
    { popupEntry: "GoT", expectedTitle: "Game of Thrones", expectedPackId: "game-of-thrones" },
  ]);
  const blurredLabel = stringField(pauseCase.expect, "blurred_label");
  const pausedAddress = `https://${pausedSite}/thread.html`;
  const otherAddress = `https://${otherSite}/thread.html`;

  const sitePage = await session.context.newPage();
  expect(await blurredOnLoad(sitePage, pausedAddress)).toContain(blurredLabel);

  // Turned off for this site: the open page stands down at once, and stays so on reload.
  const popupPage = await openPopupOver(session, sitePage);
  await expect(popupPage.locator("#site-label")).toHaveText(`On ${pausedSite}`);
  await expectSwitch(popupPage, "#toggle-site", true);
  await popupPage.click("#toggle-site");
  await expect(popupPage.locator("#pause-status")).toContainText(`Off on ${pausedSite}`);
  await expectSwitch(popupPage, "#toggle-site", false);
  await sitePage.waitForFunction(() => document.querySelector(".sg-blur") === null);
  expect(await blurredOnLoad(sitePage, pausedAddress)).toEqual([]);
  const otherPage = await session.context.newPage();
  expect(await blurredOnLoad(otherPage, otherAddress)).toContain(blurredLabel);

  // Paused everywhere: no site blurs, and the toolbar button says so.
  await popupPage.click("#toggle-pause");
  await expectSwitch(popupPage, "#toggle-pause", false);
  await expect(popupPage.locator("#pause-status")).toContainText("Paused everywhere");
  await otherPage.waitForFunction(() => document.querySelector(".sg-blur") === null);
  expect(await blurredOnLoad(otherPage, otherAddress)).toEqual([]);
  const badgeText = await popupPage.evaluate(() => chrome.action.getBadgeText({}));
  expect(badgeText).toBe(stringField(pauseCase.expect, "badge_while_paused"));

  // Resumed, and the site turned on again: both blur on their next load.
  await popupPage.click("#toggle-pause");
  await expectSwitch(popupPage, "#toggle-pause", true);
  await popupPage.click("#toggle-site");
  await expectSwitch(popupPage, "#toggle-site", true);
  expect(await blurredOnLoad(sitePage, pausedAddress)).toContain(blurredLabel);
  expect(await blurredOnLoad(otherPage, otherAddress)).toContain(blurredLabel);
  const badgeAfter = await popupPage.evaluate(() => chrome.action.getBadgeText({}));
  expect(badgeAfter).toBe("");

  const requestsLeavingTheBrowser = session.requestedAddresses.filter(
    (address) =>
      !address.startsWith("chrome-extension://") &&
      !address.startsWith(`https://${pausedSite}/`) &&
      !address.startsWith(`https://${otherSite}/`),
  );
  await session.context.close();
  expect(requestsLeavingTheBrowser.length).toBe(
    numberField(pauseCase.expect, "extension_requests"),
  );
});
