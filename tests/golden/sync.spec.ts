/**
 * UI-11: sync across the person's computers, through the browser's own sync storage. Another
 * computer is played by writing to chrome.storage.sync directly, as the browser's sync would.
 */
import { expect, type Page, test } from "@playwright/test";
import { loadEvalCase, stringField, stringListField } from "../support/eval-cases.ts";
import { launchExtensionSession, settingsAddress } from "../support/extension-session.ts";

const syncCase = loadEvalCase("UI-11");

/** Waits until the device's block list is the expected one. */
async function waitForDeviceBlockList(page: Page, expected: readonly string[]): Promise<void> {
  await page.waitForFunction(
    async (expectedList) =>
      JSON.stringify((await chrome.storage.local.get("sg.blockList"))["sg.blockList"]) ===
      JSON.stringify(expectedList),
    expected,
  );
}

test(`${syncCase.id}: ${syncCase.statement}`, async () => {
  const session = await launchExtensionSession();
  const popupPage = await session.context.newPage();
  await popupPage.goto(settingsAddress(session));

  const localBlockList = stringListField(syncCase.input, "local_block_list");
  await popupPage.evaluate(
    (blockList) => chrome.storage.local.set({ "sg.blockList": blockList }),
    localBlockList,
  );
  await popupPage.waitForTimeout(300);
  const syncedWhileOff = await popupPage.evaluate(() => chrome.storage.sync.get(null));
  expect(syncedWhileOff).toEqual(syncCase.expect.synced_while_off);

  // Another computer already synced its own list.
  await popupPage.evaluate(
    (blockList) => chrome.storage.sync.set({ "sg.blockList": blockList }),
    stringListField(syncCase.input, "synced_block_list"),
  );
  await popupPage.click("#sync-enabled");
  const afterTurningOn = stringListField(syncCase.expect, "block_list_after_turning_on");
  await waitForDeviceBlockList(popupPage, afterTurningOn);
  await popupPage.waitForFunction(
    async (expectedList) =>
      JSON.stringify((await chrome.storage.sync.get("sg.blockList"))["sg.blockList"]) ===
      JSON.stringify(expectedList),
    afterTurningOn,
  );

  // The other computer blocks one more title.
  await popupPage.evaluate(
    (blockList) => chrome.storage.sync.set({ "sg.blockList": blockList }),
    [...afterTurningOn, stringField(syncCase.input, "remote_added_pack")],
  );
  await waitForDeviceBlockList(
    popupPage,
    stringListField(syncCase.expect, "block_list_after_remote_change"),
  );
  const blockedListPage = await session.context.newPage();
  await blockedListPage.goto(`chrome-extension://${session.extensionId}/popup.html`);
  await expect(blockedListPage.locator("#blocked-packs")).toContainText("The Sopranos");

  const syncedKeys = Object.keys(await popupPage.evaluate(() => chrome.storage.sync.get(null)));
  await session.context.close();
  for (const neverSynced of stringListField(syncCase.expect, "never_synced")) {
    expect(syncedKeys, neverSynced).not.toContain(neverSynced);
  }
});
