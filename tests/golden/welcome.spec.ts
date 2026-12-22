/**
 * UI-09: the first-run page. On a fresh install the service worker opens it; a tap there blocks a
 * show, which then blurs on a page; its sample blur reveals on a click, as a real one does; and it
 * loads nothing from the network.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, type Page, test } from "@playwright/test";
import { loadEvalCase, numberField, stringField, stringListField } from "../support/eval-cases.ts";
import { launchExtensionSession } from "../support/extension-session.ts";

const repositoryRoot = join(import.meta.dirname, "..", "..");
const fixtureOrigin = "https://forum.plot-armor.test";
const welcomeCase = loadEvalCase("UI-09");

test(`${welcomeCase.id}: ${welcomeCase.statement}`, async () => {
  const session = await launchExtensionSession();
  const welcomeAddress = `chrome-extension://${session.extensionId}/${stringField(welcomeCase.input, "welcome_page")}`;
  const isWelcomePage = (page: Page): boolean => page.url() === welcomeAddress;
  // Polled, not awaited as a "page" event: a new tab reports itself before it has its address.
  await expect.poll(() => session.context.pages().some(isWelcomePage)).toBe(true);
  const welcomePage = session.context.pages().find(isWelcomePage);
  if (welcomePage === undefined) throw new Error("the welcome page closed");
  expect(isWelcomePage(welcomePage)).toBe(welcomeCase.expect.opens_on_install);
  await welcomePage.waitForLoadState("domcontentloaded");

  const showToBlock = stringField(welcomeCase.input, "show_to_block");
  await welcomePage.click(`#welcome-block-${showToBlock}`);
  await expect(welcomePage.locator(`#welcome-block-${showToBlock}`)).toHaveText("Blocked");
  await welcomePage.waitForFunction(
    async (packId) =>
      JSON.stringify(await chrome.storage.local.get("sg.activeTermSet")).includes(packId),
    showToBlock,
  );
  const blockList = await welcomePage.evaluate(
    async () => (await chrome.storage.local.get("sg.blockList"))["sg.blockList"],
  );
  expect(blockList).toEqual(stringListField(welcomeCase.expect, "blocked_after_tap"));

  await expect(welcomePage.locator("#sample-spoiler")).toHaveClass(/sample-blurred/);
  await welcomePage.click("#sample-spoiler");
  const sampleRevealed = await welcomePage
    .locator("#sample-spoiler")
    .evaluate((element) => !element.classList.contains("sample-blurred"));
  expect(sampleRevealed).toBe(welcomeCase.expect.sample_revealed_after_click);
  const requestsFromTheWelcomePage = session.requestedAddresses.filter(
    (address) => !address.startsWith("chrome-extension://"),
  );

  const goldenPageHtml = readFileSync(
    join(repositoryRoot, stringField(welcomeCase.input, "page")),
    "utf8",
  );
  await session.context.route(`${fixtureOrigin}/**`, (route) =>
    route.fulfill({ status: 200, contentType: "text/html; charset=utf-8", body: goldenPageHtml }),
  );
  const goldenPage = await session.context.newPage();
  await goldenPage.goto(`${fixtureOrigin}/got-forum-thread.html`);
  await goldenPage.waitForFunction(
    () => document.readyState === "complete" && document.querySelector(".sg-pending") === null,
  );
  const blurredCount = await goldenPage.locator(".sg-blur").count();
  await session.context.close();
  expect(blurredCount).toBeGreaterThan(0);
  expect(requestsFromTheWelcomePage.length).toBe(
    numberField(welcomeCase.expect, "network_requests"),
  );
});
