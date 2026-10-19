/**
 * PV-03, the privacy page (UC-07; CMP-01, CMP-03, SEC-01): linked from the popup, inside the
 * extension, saying what is read, kept and sent, what a site can still see, why every site, and
 * where the packs come from; it loads nothing from the network.
 */
import { expect, test } from "@playwright/test";
import { loadEvalCase, numberField, stringField, stringListField } from "../support/eval-cases.ts";
import { launchExtensionSession } from "../support/extension-session.ts";

const privacyCase = loadEvalCase("PV-03");

test(`${privacyCase.id}: ${privacyCase.statement}`, async () => {
  const session = await launchExtensionSession();
  const popupPage = await session.context.newPage();
  await popupPage.goto(`chrome-extension://${session.extensionId}/popup.html`);
  const privacyHref = await popupPage.locator("#privacy-link").getAttribute("href");
  expect(privacyHref).toBe(stringField(privacyCase.input, "page"));
  const privacyPage = await session.context.newPage();
  await privacyPage.goto(`chrome-extension://${session.extensionId}/${privacyHref}`);
  const headings = await privacyPage.locator("h2").allTextContents();
  expect(headings).toEqual(stringListField(privacyCase.expect, "sections"));
  const pageText = (await privacyPage.locator("main").textContent()) ?? "";
  for (const mention of stringListField(privacyCase.expect, "mentions")) {
    expect(pageText, mention).toContain(mention);
  }
  const networkRequests = session.requestRecords.filter(
    (record) => !record.url.startsWith("chrome-extension://"),
  );
  await session.context.close();
  expect(networkRequests.length).toBe(numberField(privacyCase.expect, "network_requests"));
});
