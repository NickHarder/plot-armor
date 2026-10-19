/**
 * UI-05: a term the person adds in the popup blurs on the next scan, even a common word, because
 * local edits win over the linters meant for shared packs; it never leaves the device.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "@playwright/test";
import { loadEvalCase, numberField, stringField, stringListField } from "../support/eval-cases.ts";
import { launchExtensionSession } from "../support/extension-session.ts";

const repositoryRoot = join(import.meta.dirname, "..", "..");
const fixtureOrigin = "https://forum.spoiler-guard.test";
const personalTermCase = loadEvalCase("UI-05");

test(`${personalTermCase.id}: ${personalTermCase.statement}`, async () => {
  const session = await launchExtensionSession();
  const goldenPageHtml = readFileSync(
    join(repositoryRoot, stringField(personalTermCase.input, "page")),
    "utf8",
  );
  await session.context.route(`${fixtureOrigin}/**`, (route) =>
    route.fulfill({ status: 200, contentType: "text/html; charset=utf-8", body: goldenPageHtml }),
  );
  const popupPage = await session.context.newPage();
  await popupPage.goto(`chrome-extension://${session.extensionId}/popup.html`);
  await popupPage.fill("#personal-term", stringField(personalTermCase.input, "personal_term"));
  await popupPage.click("#add-personal-term");
  await expect(popupPage.locator("#personal-terms")).toContainText("noodle");
  await popupPage.waitForFunction(async () =>
    JSON.stringify(await chrome.storage.local.get("sg.activeTermSet")).includes("noodle"),
  );
  await popupPage.close();
  const goldenPage = await session.context.newPage();
  await goldenPage.goto(`${fixtureOrigin}/got-forum-thread.html`);
  await goldenPage.waitForFunction(
    () => document.readyState === "complete" && document.querySelector(".sg-pending") === null,
  );
  for (const blurredLabel of stringListField(personalTermCase.expect, "blurred_labels")) {
    const isBlurred = await goldenPage.evaluate(
      (label) =>
        document.querySelector(`[data-eval-label="${label}"]`)?.closest(".sg-blur") !== null,
      blurredLabel,
    );
    expect(isBlurred, blurredLabel).toBe(true);
  }
  const requestsLeavingTheBrowser = session.requestedAddresses.filter(
    (address) =>
      !address.startsWith("chrome-extension://") && !address.startsWith(`${fixtureOrigin}/`),
  );
  await session.context.close();
  expect(requestsLeavingTheBrowser.length).toBe(
    numberField(personalTermCase.expect, "extension_requests"),
  );
});
