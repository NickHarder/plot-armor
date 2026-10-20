/**
 * PV-04 in the real popup: typing a title with no pack offers "Ask for a pack", and the two report
 * links open the packs repository's new-issue page. They are links: nothing is requested until the
 * person clicks one and submits the issue themselves.
 */
import { expect, test } from "@playwright/test";
import { loadEvalCase, numberField, stringField } from "../support/eval-cases.ts";
import { launchExtensionSession } from "../support/extension-session.ts";

const reportCase = loadEvalCase("PV-04");

test(`${reportCase.id} in the popup: the links are offered, and nothing is sent before a click`, async () => {
  const session = await launchExtensionSession();
  const popupPage = await session.context.newPage();
  await popupPage.goto(`chrome-extension://${session.extensionId}/popup.html`);
  const issuePrefix = `https://${stringField(reportCase.expect, "issue_host")}${stringField(reportCase.expect, "issue_path")}?`;

  await expect(popupPage.locator("#request-pack")).toBeHidden();
  await popupPage.fill("#pack-entry", stringField(reportCase.input, "typed_title"));
  await expect(popupPage.locator("#pack-resolution")).toHaveText("No pack for that yet.");
  await expect(popupPage.locator("#request-pack")).toBeVisible();
  const requestHref = (await popupPage.locator("#request-pack").getAttribute("href")) ?? "";
  expect(requestHref.startsWith(issuePrefix)).toBe(true);
  expect(new URL(requestHref).searchParams.get("title")).toContain(
    stringField(reportCase.input, "typed_title"),
  );
  await popupPage.fill("#pack-entry", "GoT");
  await expect(popupPage.locator("#request-pack")).toBeHidden();

  for (const linkId of ["#report-missed", "#report-false-blur"]) {
    const href = (await popupPage.locator(linkId).getAttribute("href")) ?? "";
    expect(href.startsWith(issuePrefix), linkId).toBe(true);
  }
  const networkRequests = session.requestRecords.filter(
    (record) => !record.url.startsWith("chrome-extension://"),
  );
  await session.context.close();
  expect(networkRequests.length).toBe(
    numberField(reportCase.expect, "network_requests_before_a_click"),
  );
});
