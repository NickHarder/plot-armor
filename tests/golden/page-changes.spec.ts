/**
 * GP-18 to GP-21, and GP-23: pages that do not hold still. Text in plain elements; pages that rewrite, reuse
 * or forge what Plot Armor marks; the adapter sites with nothing blocked; and pages already open
 * when a title is blocked, the last one removed, or a pause ended. Then the hover card's two answers, by keyboard.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { type BrowserContext, chromium, expect, type Page, test } from "@playwright/test";
import { hiddenUntilScannedStylesheet, siteAdapters } from "../../src/adapters/site-adapter.ts";
import { loadEvalCase, numberField, stringField, stringListField } from "../support/eval-cases.ts";
import {
  addPacksThroughPopup,
  type ExtensionSession,
  launchExtensionSession,
} from "../support/extension-session.ts";
import { hoverCardTag, readHoverCardTextThroughDevTools } from "../support/hover-card.ts";

const repositoryRoot = join(import.meta.dirname, "..", "..");
const pageAddress = "https://forum.plot-armor.test/thread";
const gameOfThrones = {
  popupEntry: "GoT",
  expectedTitle: "Game of Thrones",
  expectedPackId: "game-of-thrones",
};

/** Opens a page with this HTML at this address, once Plot Armor's content script is registered. */
async function openPage(
  context: BrowserContext,
  html: string,
  address = pageAddress,
): Promise<Page> {
  await context.route(`${new URL(address).origin}/**`, (route) =>
    route.request().resourceType() === "document"
      ? route.fulfill({ status: 200, contentType: "text/html; charset=utf-8", body: html })
      : route.abort(),
  );
  const page = await context.newPage();
  await page.goto(address);
  return page;
}

/** Waits until the worker has registered the content script, as it does on install. */
async function waitForRegistration(session: ExtensionSession): Promise<void> {
  const serviceWorker = session.context.serviceWorkers()[0];
  if (serviceWorker === undefined) throw new Error("no service worker");
  await expect
    .poll(() =>
      serviceWorker
        .evaluate(async () => (await chrome.scripting.getRegisteredContentScripts()).length)
        .catch(() => 0),
    )
    .toBe(1);
}

/** Writes values to the extension's storage. */
async function store(session: ExtensionSession, items: Record<string, unknown>): Promise<void> {
  await session.context
    .serviceWorkers()[0]
    ?.evaluate((storedItems) => chrome.storage.local.set(storedItems), items);
}

const plainTextCase = loadEvalCase("GP-18");

test(`${plainTextCase.id}: ${plainTextCase.statement}`, async () => {
  const session = await launchExtensionSession();
  await addPacksThroughPopup(session, [gameOfThrones]);
  const html = readFileSync(join(repositoryRoot, stringField(plainTextCase.input, "page")), "utf8");
  const page = await openPage(session.context, html);
  await expect(page.locator(".sg-blur").first()).toBeVisible();
  await page.waitForFunction(() => document.querySelector(".sg-pending") === null);
  const wrongElements = await page.evaluate(() =>
    [...document.querySelectorAll("[data-expect]")]
      .filter(
        (element) =>
          (element.closest(".sg-blur") !== null) !==
          (element.getAttribute("data-expect") === "blurred"),
      )
      .map((element) => element.outerHTML),
  );
  const isBodyBlurred = await page.locator("body.sg-blur").count();
  await session.context.close();
  expect(wrongElements).toEqual(stringListField(plainTextCase.expect, "wrong_elements"));
  expect(isBodyBlurred).toBe(0);
});

const changingPageCase = loadEvalCase("GP-19");

test(`${changingPageCase.id}: ${changingPageCase.statement}`, async () => {
  const session = await launchExtensionSession();
  await addPacksThroughPopup(session, [gameOfThrones]);
  const spoiler = "Ned Stark loses his head in the square";
  const page = await openPage(
    session.context,
    `<!doctype html><body>
      <p id="rerendered">${spoiler}</p><p id="relabelled">${spoiler}</p>
      <p id="forged" class="sg-revealed">${spoiler}</p><p id="script-clicked">${spoiler}</p>
      <p id="recycled">${spoiler}</p><p id="expanded">${spoiler}</p>
      <img id="late-source" width="50" height="50"><img id="late-alt" width="50" height="50">
    </body>`,
  );
  await expect(page.locator(".sg-blur")).toHaveCount(6);
  await page.locator("#recycled").focus();
  await page.keyboard.press("Enter");
  await page.locator("#expanded").focus();
  await page.keyboard.press("Enter");
  await expect(page.locator(".sg-blur")).toHaveCount(4);
  await page.evaluate((grownText) => {
    const elementById = (elementId: string): HTMLElement => {
      const element = document.getElementById(elementId);
      if (element === null) throw new Error(`no #${elementId}`);
      return element;
    };
    elementById("rerendered").className = "drawn-again";
    elementById("relabelled").setAttribute("aria-label", grownText);
    elementById("script-clicked").click();
    elementById("recycled").textContent = "Robb Stark falls at the Red Wedding";
    elementById("expanded").textContent = grownText;
    elementById("late-source").setAttribute("src", "/ned-stark-loses-his-head.jpg");
    elementById("late-alt").setAttribute("alt", "Ned Stark on the steps");
  }, `${spoiler}, and the crowd goes quiet while his daughters watch`);
  for (const elementId of stringListField(changingPageCase.expect, "blurred")) {
    await expect(page.locator(`#${elementId}`)).toHaveClass(/sg-blur/);
  }
  for (const elementId of stringListField(changingPageCase.expect, "shown")) {
    await expect(page.locator(`#${elementId}`)).not.toHaveClass(/sg-blur/);
  }
  await expect(page.locator("#relabelled")).toHaveAttribute("aria-label", /Spoiler blocked/);
  await session.context.close();
});

const emptyListCase = loadEvalCase("GP-20");

test(`${emptyListCase.id}: ${emptyListCase.statement}`, async () => {
  const cardsHtml = siteAdapters
    .flatMap((adapter) => adapter.containerSelectors)
    .map((selector) => `<${selector} class="card">A cooking video</${selector}>`)
    .join("");
  const hiddenCardCount = (page: Page): Promise<number> =>
    page.evaluate(
      () =>
        [...document.querySelectorAll(".card")].filter(
          (card) => getComputedStyle(card).visibility !== "visible",
        ).length,
    );
  const session = await launchExtensionSession();
  await waitForRegistration(session);
  for (const address of stringListField(emptyListCase.input, "addresses")) {
    const page = await openPage(session.context, `<!doctype html><body>${cardsHtml}`, address);
    await expect
      .poll(() => hiddenCardCount(page), { timeout: 1500 })
      .toBe(numberField(emptyListCase.expect, "hidden_cards"));
  }
  await session.context.close();

  const browser = await chromium.launch({ channel: "chromium" });
  const unprotectedPage = await browser.newPage();
  await unprotectedPage.setContent(
    `<style>${siteAdapters.map(hiddenUntilScannedStylesheet).join("\n")}</style>${cardsHtml}`,
  );
  expect(await hiddenCardCount(unprotectedPage)).toBeGreaterThan(0);
  await expect.poll(() => hiddenCardCount(unprotectedPage), { timeout: 5000 }).toBe(0);
  await browser.close();
});

const openPageCase = loadEvalCase("GP-21");

test(`${openPageCase.id}: ${openPageCase.statement}`, async () => {
  const session = await launchExtensionSession();
  await waitForRegistration(session);
  const page = await openPage(
    session.context,
    "<!doctype html><body><p>Ned Stark loses his head</p><p>Tickets are on sale.</p>",
  );
  const blurredBlocks = page.locator(".sg-blur");
  await addPacksThroughPopup(session, [gameOfThrones]);
  await expect(blurredBlocks).toHaveCount(numberField(openPageCase.expect, "blurred_when_blocked"));
  await store(session, { "sg.pausedEverywhere": true });
  await expect(blurredBlocks).toHaveCount(numberField(openPageCase.expect, "blurred_when_paused"));
  await store(session, { "sg.pausedEverywhere": false });
  await expect(blurredBlocks).toHaveCount(numberField(openPageCase.expect, "blurred_when_resumed"));
  await store(session, { "sg.blockList": [] });
  await expect(blurredBlocks).toHaveCount(numberField(openPageCase.expect, "blurred_when_removed"));
  await session.context.close();
});

const keyboardCase = loadEvalCase("GP-23");

test(`${keyboardCase.id}: ${keyboardCase.statement}`, async () => {
  const session = await launchExtensionSession();
  await addPacksThroughPopup(session, [gameOfThrones]);
  const html = readFileSync(join(repositoryRoot, stringField(keyboardCase.input, "page")), "utf8");
  const page = await openPage(session.context, html);
  const firstBlock = page.locator('[data-expect="blurred"]').first();
  await expect(firstBlock).toHaveClass(/sg-blur/);
  await page.keyboard.press("Tab");
  await expect(firstBlock).toBeFocused();
  await expect
    .poll(() => readHoverCardTextThroughDevTools(page))
    .toContain(stringField(keyboardCase.expect, "reason_contains"));
  await page.keyboard.press("Tab");
  await page.keyboard.press("Shift+Tab");
  await expect(page.locator(hoverCardTag)).toHaveCount(1);
  await page.keyboard.press("n");
  await expect(firstBlock).not.toHaveClass(/sg-blur/);
  await expect(page.locator(hoverCardTag)).toHaveCount(0);
  await page.reload();
  await expect(page.locator(".sg-blur").first()).toBeVisible();
  await expect(firstBlock).not.toHaveClass(/sg-blur/);
  await session.context.close();
});
