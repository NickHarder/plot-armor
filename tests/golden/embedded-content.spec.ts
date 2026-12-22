/**
 * GP-24 to GP-26: what a page holds beside its own text and pictures. Frames, web components, and
 * pictures painted as a background or shown as a video's poster.
 */
import { type BrowserContext, expect, type Page, test } from "@playwright/test";
import { loadEvalCase, numberField, stringListField } from "../support/eval-cases.ts";
import {
  addPacksThroughPopup,
  type ExtensionSession,
  launchExtensionSession,
} from "../support/extension-session.ts";
import { readHoverCardTextThroughDevTools } from "../support/hover-card.ts";

const forumAddress = "https://forum.plot-armor.test/thread";
const spoiler = "Nobody was ready for the Red Wedding.";
const framesCase = loadEvalCase("GP-24");
const componentsCase = loadEvalCase("GP-25");
const picturesCase = loadEvalCase("GP-26");

let session: ExtensionSession;

/** Serves each address its page, and nothing else on those sites. */
async function servePages(
  context: BrowserContext,
  htmlByAddress: Readonly<Record<string, string>>,
): Promise<void> {
  for (const [address, html] of Object.entries(htmlByAddress)) {
    await context.route(address, (route) =>
      route.fulfill({ status: 200, contentType: "text/html; charset=utf-8", body: html }),
    );
  }
}

/** Returns the popup's line on the page, read with the page as the tab the popup opened over. */
async function pageStatusLine(page: Page): Promise<string> {
  const serviceWorker = session.context.serviceWorkers()[0];
  if (serviceWorker === undefined) throw new Error("no service worker");
  const tabId = await serviceWorker.evaluate(
    async (address) => (await chrome.tabs.query({ url: address }))[0]?.id,
    page.url(),
  );
  const popup = await session.context.newPage();
  await popup.addInitScript((pageTabId) => {
    const queryTabs = chrome.tabs.query.bind(chrome.tabs);
    chrome.tabs.query = (async () =>
      (await queryTabs({})).filter((tab) => tab.id === pageTabId)) as typeof chrome.tabs.query;
  }, tabId);
  await popup.goto(`chrome-extension://${session.extensionId}/popup.html`);
  await expect(popup.locator("#page-status")).not.toHaveText("");
  const line = (await popup.locator("#page-status").textContent()) ?? "";
  await popup.close();
  return line;
}

test.beforeAll(async () => {
  session = await launchExtensionSession();
  await addPacksThroughPopup(session, [
    {
      popupEntry: "GoT",
      expectedTitle: "Game of Thrones",
      expectedPackId: "game-of-thrones",
    },
  ]);
});

test.afterAll(async () => {
  await session.context.close();
});

test(`${framesCase.id}: ${framesCase.statement}`, async () => {
  const commentsAddress = "https://comments.plot-armor.test/box";
  const bankAddress = "https://my.bank.plot-armor.test/home";
  const commentsHtml = `<p id="comment">${spoiler}</p><p id="plain">I liked the music.</p>`;
  await servePages(session.context, {
    [commentsAddress]: commentsHtml,
    [forumAddress]: `<p id="own">${spoiler}</p>
      <iframe id="other-site" src="${commentsAddress}" width="400" height="200"></iframe>
      <iframe id="written" width="400" height="200" srcdoc="<p id='note'>${spoiler}</p>"></iframe>`,
    [bankAddress]: `<p>Your balance</p><iframe id="other-site" src="${commentsAddress}" width="400" height="200"></iframe>`,
  });
  const page = await session.context.newPage();
  await page.goto(forumAddress);
  const otherSite = page.frameLocator("#other-site");
  await expect(page.locator("#own")).toHaveClass(/sg-blur/);
  await expect(otherSite.locator("#comment")).toHaveClass(/sg-blur/);
  await expect(otherSite.locator("#plain")).not.toHaveClass(/sg-blur/);
  await expect(page.frameLocator("#written").locator("#note")).toHaveClass(/sg-blur/);
  const blurredCount = numberField(framesCase.expect, "blurred_in_page");
  expect(await pageStatusLine(page)).toBe(`${blurredCount} spoilers are blurred on this page.`);

  // The page the person sees is paused, not the site the comments come from.
  const serviceWorker = session.context.serviceWorkers()[0];
  await serviceWorker?.evaluate(() =>
    chrome.storage.local.set({ "sg.pausedSites": ["forum.plot-armor.test"] }),
  );
  await expect(otherSite.locator("#comment")).not.toHaveClass(/sg-blur/);
  await serviceWorker?.evaluate(() => chrome.storage.local.remove("sg.pausedSites"));
  await expect(otherSite.locator("#comment")).toHaveClass(/sg-blur/);
  await page.close();

  const bankPage = await session.context.newPage();
  await bankPage.goto(bankAddress);
  const frameInBank = bankPage.frameLocator("#other-site").locator("#comment");
  await expect(frameInBank).toBeVisible();
  await bankPage.waitForTimeout(500);
  await expect(frameInBank).not.toHaveClass(/sg-/);
  await expect(bankPage.frameLocator("#other-site").locator("html")).not.toHaveClass(/sg-/);
  await bankPage.close();
});

test(`${componentsCase.id}: ${componentsCase.statement}`, async () => {
  await servePages(session.context, {
    [forumAddress]: `<early-card></early-card><late-card></late-card>
      <script>
        const define = (name) => customElements.define(name, class extends HTMLElement {
          connectedCallback() {
            this.attachShadow({ mode: "open" }).innerHTML =
              "<p class='spoiler'>${spoiler}</p><p class='changes'>Loading</p>";
          }
        });
        define("early-card");
        setTimeout(() => define("late-card"), 600);
      </script>`,
  });
  const page = await session.context.newPage();
  await page.goto(forumAddress);
  const earlySpoiler = page.locator("early-card .spoiler");
  await expect(earlySpoiler).toHaveClass(/sg-blur/);
  await expect(page.locator("late-card .spoiler")).toHaveClass(/sg-blur/);
  await page.evaluate((text) => {
    const changing = document.querySelector("early-card")?.shadowRoot?.querySelector(".changes");
    if (changing) changing.textContent = text;
  }, spoiler);
  // Code and the tab's title are not on the page: added late, they are neither marked nor counted.
  await page.evaluate((text) => {
    const lateScript = document.createElement("script");
    lateScript.type = "application/json";
    lateScript.textContent = JSON.stringify({ text });
    document.body.append(lateScript);
    document.title = text;
  }, spoiler);
  await expect(page.locator("early-card .changes")).toHaveClass(/sg-blur/);
  await expect(page.locator("css=.sg-blur")).toHaveCount(
    numberField(componentsCase.expect, "blurred_in_component"),
  );
  // The class is worth nothing without its style, which a page's sheet cannot give a shadow root.
  expect(await earlySpoiler.evaluate((block) => getComputedStyle(block).filter)).toContain("blur");

  await earlySpoiler.hover();
  await expect.poll(() => readHoverCardTextThroughDevTools(page)).toContain("Red Wedding");
  await page.mouse.move(0, 400);
  const lateBox = await page.locator("late-card .spoiler").boundingBox();
  await page.mouse.click((lateBox?.x ?? 0) + (lateBox?.width ?? 0) - 5, (lateBox?.y ?? 0) + 5);
  await expect(page.locator("late-card .spoiler")).toHaveClass(/sg-revealed/);
  await expect(earlySpoiler).toHaveClass(/sg-blur/);
  await page.close();
});

test(`${picturesCase.id}: ${picturesCase.statement}`, async () => {
  const tileStyle = "width:200px;height:100px;background-image:url(/img/red-wedding.jpg)";
  await servePages(session.context, {
    [forumAddress]: `
      <div id="tile" style="${tileStyle}"></div>
      <div id="late-tile" style="width:200px;height:100px"></div>
      <div id="clear-tile" style="width:200px;height:100px;background-image:url('/img/garden.jpg')"></div>
      <video id="poster" poster="/img/red-wedding.jpg" width="200" height="100"></video>
      <video id="labelled-video" aria-label="The Red Wedding, full scene" width="200" height="100"></video>
      <video id="clear-video" src="/video/garden.mp4" width="200" height="100"></video>
      <div id="backdrop" style="background-image:url(/img/red-wedding.jpg)">
        <div><p id="beside">A text beside it.</p></div>
      </div>`,
  });
  const page = await session.context.newPage();
  await page.goto(forumAddress);
  await expect(page.locator("#tile")).toHaveClass(/sg-blur/);
  await page.locator("#late-tile").evaluate((tile) => {
    (tile as HTMLElement).style.backgroundImage = "url(/img/red-wedding.jpg)";
  });
  await expect(page.locator("#late-tile")).toHaveClass(/sg-blur/);
  const blurredIds = await page
    .locator(".sg-blur")
    .evaluateAll((blurred) => blurred.map((element) => element.id));
  expect(blurredIds.sort()).toEqual(
    [...stringListField(picturesCase.expect, "blurred_ids")].sort(),
  );
  await page.close();
});
