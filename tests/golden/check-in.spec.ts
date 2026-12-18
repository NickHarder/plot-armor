/**
 * UI-03: "I watched it — was I spoiled?" answered No in the popup adds one protected watch to the
 * person's own count, which stays on the device: no request leaves the browser.
 */
import { expect, test } from "@playwright/test";
import { loadEvalCase, numberField, stringField } from "../support/eval-cases.ts";
import {
  addPacksThroughPopup,
  launchExtensionSession,
  openPackOptions,
  settingsAddress,
} from "../support/extension-session.ts";

const checkInCase = loadEvalCase("UI-03");

/** Reads the protected-watch count the settings page shows. */
async function protectedWatchCount(popupText: string): Promise<number> {
  const countMatch = /Protected watches: (\d+)/.exec(popupText);
  return countMatch === null ? Number.NaN : Number(countMatch[1]);
}

test(`${checkInCase.id}: ${checkInCase.statement}`, async () => {
  const checkIn = checkInCase.input.check_in as Record<string, unknown>;
  expect(stringField(checkIn, "title")).toBe("Game of Thrones");
  expect(checkIn.spoiled).toBe(false);
  const session = await launchExtensionSession();
  await addPacksThroughPopup(session, [
    { popupEntry: "GoT", expectedTitle: "Game of Thrones", expectedPackId: "game-of-thrones" },
  ]);
  const popupPage = await session.context.newPage();
  await popupPage.goto(`chrome-extension://${session.extensionId}/popup.html`);
  // The count is on the settings page; the check-in is in the title's options in the popup.
  const settingsPage = await session.context.newPage();
  await settingsPage.goto(settingsAddress(session));
  const countBefore = await protectedWatchCount(
    (await settingsPage.locator("#protected-watches").textContent()) ?? "",
  );
  await openPackOptions(popupPage, "game-of-thrones");
  await popupPage.click("#check-in-no-game-of-thrones");
  await expect(settingsPage.locator("#protected-watches")).toContainText(
    `Protected watches: ${countBefore + numberField(checkInCase.expect, "protected_watch_count_increase")}`,
  );
  await settingsPage.reload();
  await expect(settingsPage.locator("#protected-watches")).toContainText(
    `Protected watches: ${countBefore + 1}`,
  );
  const requestsLeavingTheBrowser = session.requestedAddresses.filter(
    (address) => !address.startsWith("chrome-extension://"),
  );
  await session.context.close();
  expect(countBefore).toBe(0);
  expect(requestsLeavingTheBrowser.length).toBe(
    numberField(checkInCase.expect, "extension_requests"),
  );
});
