/**
 * Trending (Phase 6): PV-02 (the daily download is one GET of one address, with no query and no
 * body, and nothing else leaves the browser) and TR-04 (a trending title with a pack is offered in
 * the popup and one tap adds it; a title without a pack is not offered). The download is started
 * through the worker's real alarm, and served from a bundle signed with the test key.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "@playwright/test";
import { dailyBundleAddress } from "../../src/download/daily-bundle.ts";
import { loadEvalCase, numberField, stringField, stringListField } from "../support/eval-cases.ts";
import { launchExtensionSession } from "../support/extension-session.ts";

const repositoryRoot = join(import.meta.dirname, "..", "..");
const oneRequestCase = loadEvalCase("PV-02");
const oneTapCase = loadEvalCase("TR-04");

test(`${oneRequestCase.id} and ${oneTapCase.id}: one signed download, then one tap blocks a trending title`, async () => {
  const bundleText = readFileSync(
    join(repositoryRoot, stringField(oneTapCase.input, "daily_bundle")),
    "utf8",
  );
  expect(stringField(oneRequestCase.input, "daily_fetch_served_from")).toBe(
    stringField(oneTapCase.input, "daily_bundle"),
  );
  const session = await launchExtensionSession();
  await session.context.route(dailyBundleAddress, (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: bundleText,
      headers: { "access-control-allow-origin": "*" },
    }),
  );
  const serviceWorker =
    session.context.serviceWorkers()[0] ?? (await session.context.waitForEvent("serviceworker"));
  // Wait until the worker's install handler has run: it schedules the daily alarm too, and would
  // otherwise replace the one set here with its usual one-minute delay.
  await serviceWorker.evaluate(async () => {
    for (let attempt = 0; attempt < 100; attempt += 1) {
      if ("sg.activeTermSet" in (await chrome.storage.local.get("sg.activeTermSet"))) return;
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
  });
  await serviceWorker.evaluate(() =>
    chrome.alarms.create("daily-download", { when: Date.now() + 50 }),
  );

  const popupPage = await session.context.newPage();
  await popupPage.goto(`chrome-extension://${session.extensionId}/popup.html`);
  await expect(popupPage.locator("#trending")).toContainText(
    stringListField(oneTapCase.expect, "offered_titles")[0] ?? "",
  );
  for (const notOfferedTitle of stringListField(oneTapCase.expect, "not_offered_titles")) {
    await expect(popupPage.locator("#trending")).not.toContainText(notOfferedTitle);
  }
  const addedPack = stringField(oneTapCase.expect, "added_pack");
  await popupPage.click(`#trending-add-${addedPack}`);
  await expect(popupPage.locator("#blocked-packs")).toContainText(
    stringField(oneTapCase.input, "tap_title"),
  );
  const storedBlockList = await popupPage.evaluate(
    async () => (await chrome.storage.local.get("sg.blockList"))["sg.blockList"],
  );
  expect(storedBlockList).toEqual([addedPack]);

  const dailyRequests = session.requestRecords.filter((record) =>
    record.url.startsWith(dailyBundleAddress.split("?")[0] ?? ""),
  );
  const otherRequests = session.requestRecords.filter(
    (record) => !record.url.startsWith("chrome-extension://") && !dailyRequests.includes(record),
  );
  await session.context.close();
  expect(dailyRequests.length).toBe(numberField(oneRequestCase.expect, "extension_requests"));
  expect(dailyRequests[0]?.url).toBe(dailyBundleAddress);
  expect(new URL(dailyRequests[0]?.url ?? "https://x/").search).toBe(
    stringField(oneRequestCase.expect, "daily_fetch_query"),
  );
  expect(dailyRequests[0]?.method).toBe("GET");
  expect(dailyRequests[0]?.bodyBytes ?? -1).toBe(
    numberField(oneRequestCase.expect, "daily_fetch_body_bytes"),
  );
  expect(otherRequests).toEqual([]);
});
