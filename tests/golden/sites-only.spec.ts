/**
 * UI-06, sites-only mode (the brief's permissions guardrail; DV-03): switched on in the popup, the
 * content script leaves every page outside the adapter sites as the site sent it, and still blurs a
 * matching card on an adapter site.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "@playwright/test";
import { loadEvalCase, numberField, stringField, stringListField } from "../support/eval-cases.ts";
import { addPacksThroughPopup, launchExtensionSession } from "../support/extension-session.ts";
import { blurredLabels, countMarkedElements, waitForSettledPage } from "../support/page-marks.ts";

const repositoryRoot = join(import.meta.dirname, "..", "..");
const sitesOnlyCase = loadEvalCase("UI-06");

test(`${sitesOnlyCase.id}: ${sitesOnlyCase.statement}`, async () => {
  const session = await launchExtensionSession();
  const genericHtml = readFileSync(
    join(repositoryRoot, stringField(sitesOnlyCase.input, "generic_page")),
    "utf8",
  );
  const adapterHtml = readFileSync(
    join(repositoryRoot, stringField(sitesOnlyCase.input, "adapter_page")),
    "utf8",
  );
  await session.context.route("https://forum.spoiler-guard.test/**", (route) =>
    route.fulfill({ status: 200, contentType: "text/html; charset=utf-8", body: genericHtml }),
  );
  await session.context.route("https://www.youtube.com/**", (route) =>
    route.fulfill({ status: 200, contentType: "text/html; charset=utf-8", body: adapterHtml }),
  );
  await addPacksThroughPopup(session, [
    { popupEntry: "GoT", expectedTitle: "Game of Thrones", expectedPackId: "game-of-thrones" },
    {
      popupEntry: "You Can See Everything",
      expectedTitle: "You Can See Everything",
      expectedPackId: "you-can-see-everything",
    },
  ]);
  const popupPage = await session.context.newPage();
  await popupPage.goto(`chrome-extension://${session.extensionId}/popup.html`);
  await expect(popupPage.locator("#sites-only-label")).toContainText("YouTube");
  await popupPage.check("#sites-only");
  await popupPage.waitForFunction(
    async () => (await chrome.storage.local.get("sg.sitesOnly"))["sg.sitesOnly"] === true,
  );
  await popupPage.close();

  const genericPage = await session.context.newPage();
  await genericPage.goto("https://forum.spoiler-guard.test/got-forum-thread.html");
  await waitForSettledPage(genericPage);
  expect(await countMarkedElements(genericPage)).toBe(
    numberField(sitesOnlyCase.expect, "generic_marked_elements"),
  );

  const adapterPage = await session.context.newPage();
  await adapterPage.goto("https://www.youtube.com/results?search_query=you+can+see+everything");
  // The page's cards arrive after load, as on youtube.com.
  await adapterPage.waitForSelector('[data-eval-label="review-card"]', { state: "attached" });
  await waitForSettledPage(adapterPage);
  const adapterBlurred = await blurredLabels(adapterPage);
  await session.context.close();
  for (const label of stringListField(sitesOnlyCase.expect, "adapter_blurred_labels")) {
    expect(adapterBlurred, label).toContain(label);
  }
});
