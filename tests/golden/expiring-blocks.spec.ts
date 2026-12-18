/**
 * Expiring blocks (UC7 of the brief): UI-07, a block until a date is set in the popup, blurs until
 * then, and is dropped by the service worker once the date has passed; UI-08, a block until the
 * title is marked watched ends with the "I watched it" answer, which is still recorded.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, type Page, test } from "@playwright/test";
import { loadEvalCase, numberField, stringField, stringListField } from "../support/eval-cases.ts";
import {
  addPacksThroughPopup,
  type ExtensionSession,
  launchExtensionSession,
  openPackOptions,
} from "../support/extension-session.ts";
import { blurredLabels, waitForSettledPage } from "../support/page-marks.ts";

const repositoryRoot = join(import.meta.dirname, "..", "..");
const untilDateCase = loadEvalCase("UI-07");
const untilWatchedCase = loadEvalCase("UI-08");
const fixtureOrigin = "https://forum.plot-armor.test";

/** Starts a session with Game of Thrones blocked through the popup. */
async function sessionWithGameOfThrones(): Promise<ExtensionSession> {
  const session = await launchExtensionSession();
  await addPacksThroughPopup(session, [
    { popupEntry: "GoT", expectedTitle: "Game of Thrones", expectedPackId: "game-of-thrones" },
  ]);
  return session;
}

/** Opens the popup. */
async function openPopup(session: ExtensionSession): Promise<Page> {
  const popupPage = await session.context.newPage();
  await popupPage.goto(`chrome-extension://${session.extensionId}/popup.html`);
  return popupPage;
}

/** Returns today's date in the browser's time zone, as YYYY-MM-DD. */
async function todayInBrowser(page: Page): Promise<string> {
  return page.evaluate(() => {
    const today = new Date();
    const month = String(today.getMonth() + 1).padStart(2, "0");
    const day = String(today.getDate()).padStart(2, "0");
    return `${today.getFullYear()}-${month}-${day}`;
  });
}

test(`${untilDateCase.id}: ${untilDateCase.statement}`, async () => {
  const session = await sessionWithGameOfThrones();
  const packId = stringField(untilDateCase.input, "blocked_pack");
  const pageHtml = readFileSync(
    join(repositoryRoot, stringField(untilDateCase.input, "page")),
    "utf8",
  );
  await session.context.route(`${fixtureOrigin}/**`, (route) =>
    route.fulfill({ status: 200, contentType: "text/html; charset=utf-8", body: pageHtml }),
  );
  const popupPage = await openPopup(session);
  await openPackOptions(popupPage, packId);
  await popupPage.selectOption(`#expiry-${packId}`, "until-date");
  await popupPage.fill(`#expiry-date-${packId}`, await todayInBrowser(popupPage));
  await popupPage.dispatchEvent(`#expiry-date-${packId}`, "change");
  await popupPage.waitForFunction(async (expiringPackId) => {
    const stored = (await chrome.storage.local.get("sg.blockExpiry"))["sg.blockExpiry"] as
      | Record<string, { kind: string }>
      | undefined;
    return stored?.[expiringPackId]?.kind === "until-date";
  }, packId);
  await expect(popupPage.locator("#blocked-packs")).toContainText("until");
  const serviceWorker = session.context.serviceWorkers()[0];
  if (serviceWorker === undefined) throw new Error("no service worker");
  expect(await serviceWorker.evaluate(() => chrome.alarms.get("block-expiry"))).toBeDefined();

  const beforePage = await session.context.newPage();
  await beforePage.goto(`${fixtureOrigin}/before.html`);
  await waitForSettledPage(beforePage);
  for (const label of stringListField(untilDateCase.expect, "blurred_before")) {
    expect(await blurredLabels(beforePage), label).toContain(label);
  }

  // The date passes: the stored end moves into the past, as the clock would move past it.
  await popupPage.evaluate(async (expiringPackId) => {
    await chrome.storage.local.set({
      "sg.blockExpiry": {
        [expiringPackId]: { kind: "until-date", until: new Date(Date.now() - 1000).toISOString() },
      },
    });
  }, packId);
  await popupPage.waitForFunction(async () => {
    const stored = await chrome.storage.local.get(["sg.blockList", "sg.activeTermSet"]);
    const activePacks = (stored["sg.activeTermSet"] as { packs?: unknown[] } | undefined)?.packs;
    return (
      (stored["sg.blockList"] as unknown[] | undefined)?.length === 0 && activePacks?.length === 0
    );
  });
  const afterPage = await session.context.newPage();
  await afterPage.goto(`${fixtureOrigin}/after.html`);
  await waitForSettledPage(afterPage);
  const blurredAfter = await blurredLabels(afterPage);
  const storedBlockList = await popupPage.evaluate(
    async () => (await chrome.storage.local.get("sg.blockList"))["sg.blockList"],
  );
  await session.context.close();
  expect(blurredAfter).toEqual(stringListField(untilDateCase.expect, "blurred_after"));
  expect(storedBlockList).toEqual(stringListField(untilDateCase.expect, "block_list_after"));
});

test(`${untilWatchedCase.id}: ${untilWatchedCase.statement}`, async () => {
  const session = await sessionWithGameOfThrones();
  const packId = stringField(untilWatchedCase.input, "blocked_pack");
  const popupPage = await openPopup(session);
  await openPackOptions(popupPage, packId);
  await popupPage.selectOption(`#expiry-${packId}`, "until-watched");
  await popupPage.waitForFunction(async (expiringPackId) => {
    const stored = (await chrome.storage.local.get("sg.blockExpiry"))["sg.blockExpiry"] as
      | Record<string, { kind: string }>
      | undefined;
    return stored?.[expiringPackId]?.kind === "until-watched";
  }, packId);
  await popupPage.click(`#check-in-${stringField(untilWatchedCase.input, "answer")}-${packId}`);
  await popupPage.waitForFunction(async () => {
    const stored = await chrome.storage.local.get("sg.blockList");
    return (stored["sg.blockList"] as unknown[] | undefined)?.length === 0;
  });
  const stored = await popupPage.evaluate(async () =>
    chrome.storage.local.get(["sg.blockList", "sg.checkIns"]),
  );
  await session.context.close();
  expect(stored["sg.blockList"]).toEqual(
    stringListField(untilWatchedCase.expect, "block_list_after"),
  );
  expect((stored["sg.checkIns"] as unknown[]).length).toBe(
    numberField(untilWatchedCase.expect, "check_ins_recorded"),
  );
});
