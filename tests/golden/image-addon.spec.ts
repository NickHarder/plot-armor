/**
 * GP-14, the image add-on (src/addon): with Plot Armor Images beside Plot Armor, the text inside a
 * picture is read on the device and a picture naming a blocked term blurs, says why and reveals;
 * innocent pictures and icons stay clear; with nothing blocked the add-on stands down. The page
 * and its pictures are served from this machine, so the add-on's own fetch of each picture is
 * answered without the network; the pictures are drawn here from the case's words.
 */
import { readFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { join } from "node:path";
import { type BrowserContext, expect, type Page, test } from "@playwright/test";
import { loadEvalCase, stringField, stringListField } from "../support/eval-cases.ts";
import { addPacksThroughPopup, launchExtensionSession } from "../support/extension-session.ts";
import { readHoverCardTextThroughDevTools } from "../support/hover-card.ts";

const repositoryRoot = join(import.meta.dirname, "..", "..");
const imageAddonCase = loadEvalCase("GP-14");
const pageChangesCase = loadEvalCase("GP-22");
const pictureWords = imageAddonCase.input.pictures as Record<string, string>;

/** Draws a picture of words, as a meme carries them, and returns its PNG bytes. */
async function drawPicture(
  context: BrowserContext,
  words: string,
  widthPixels: number,
  heightPixels: number,
): Promise<Buffer> {
  const drawingPage = await context.newPage();
  await drawingPage.setViewportSize({ width: widthPixels, height: heightPixels });
  await drawingPage.setContent(
    `<body style="margin:0;background:#fff"><div style="width:${widthPixels}px;height:${heightPixels}px;display:flex;align-items:center;justify-content:center;text-align:center;font:bold ${Math.round(heightPixels / 6)}px Arial, sans-serif;color:#000">${words}</div></body>`,
  );
  const pictureBytes = await drawingPage.screenshot({ type: "png" });
  await drawingPage.close();
  return pictureBytes;
}

/** Serves the page and its pictures from this machine, and returns the server and its address. */
async function servePictures(
  pictureBytesByName: ReadonlyMap<string, Buffer>,
  pagePath = stringField(imageAddonCase.input, "page"),
): Promise<{ server: Server; origin: string }> {
  const pageHtml = readFileSync(join(repositoryRoot, pagePath));
  const server = createServer((request, response) => {
    const pictureName = /^\/pictures\/([a-z-]+)\.png(?:\?.*)?$/.exec(request.url ?? "")?.[1];
    const pictureBytes =
      pictureName === undefined ? undefined : pictureBytesByName.get(pictureName);
    if (pictureBytes !== undefined) {
      response.writeHead(200, { "content-type": "image/png" });
      response.end(pictureBytes);
    } else if (request.url === "/funny") {
      response.writeHead(200, { "content-type": "text/html; charset=utf-8" });
      response.end(pageHtml);
    } else {
      response.writeHead(404).end();
    }
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as AddressInfo;
  return { server, origin: `http://127.0.0.1:${port}` };
}

/** Waits until every labelled picture is marked read or the page stood down. */
async function waitForPicturesRead(page: Page): Promise<void> {
  await page.waitForFunction(
    () =>
      document.documentElement.classList.contains("pai-off") ||
      [...document.querySelectorAll("[data-eval-label]")].every(
        (picture) =>
          picture.classList.contains("pai-blur") || picture.classList.contains("pai-clear"),
      ),
    undefined,
    { timeout: 25_000 },
  );
}

/** Returns the labels of the pictures the add-on blurred. */
function blurredPictureLabels(page: Page): Promise<string[]> {
  return page.evaluate(() =>
    [...document.querySelectorAll("[data-eval-label].pai-blur")].map(
      (picture) => picture.getAttribute("data-eval-label") ?? "",
    ),
  );
}

test.describe("the image add-on", () => {
  test.setTimeout(60_000);

  test(`${imageAddonCase.id}: ${imageAddonCase.statement}`, async () => {
    const session = await launchExtensionSession({ withImageAddon: true });
    const pictureBytesByName = new Map<string, Buffer>([
      [
        "meme-spoiler",
        await drawPicture(session.context, pictureWords["meme-spoiler"] ?? "", 600, 300),
      ],
      [
        "meme-innocent",
        await drawPicture(session.context, pictureWords["meme-innocent"] ?? "", 600, 300),
      ],
      [
        "icon-spoiler",
        await drawPicture(session.context, pictureWords["icon-spoiler"] ?? "", 64, 64),
      ],
    ]);
    const { server, origin } = await servePictures(pictureBytesByName);
    try {
      await addPacksThroughPopup(session, [
        { popupEntry: "GoT", expectedTitle: "Game of Thrones", expectedPackId: "game-of-thrones" },
      ]);
      const page = await session.context.newPage();
      await page.goto(`${origin}/funny`);
      await waitForPicturesRead(page);
      const blurred = await blurredPictureLabels(page);
      expect([...blurred].sort()).toEqual(
        [...stringListField(imageAddonCase.expect, "blurred_labels")].sort(),
      );
      await expect(page.frameLocator("iframe").locator("#framed")).toHaveClass(/pai-blur/, {
        timeout: 15_000,
      });
      for (const clearLabel of stringListField(imageAddonCase.expect, "clear_labels")) {
        await expect(page.locator(`[data-eval-label="${clearLabel}"]`)).toHaveClass(/pai-clear/);
      }

      // The blur grows with the picture, so a meme's large letters cannot be read through it.
      const { radius, shorterSide } = await page
        .locator('[data-eval-label="meme-spoiler"]')
        .evaluate((picture) => ({
          radius: Number(/blur\(([\d.]+)px\)/.exec(getComputedStyle(picture).filter)?.[1] ?? 0),
          shorterSide: Math.min(picture.clientWidth, picture.clientHeight),
        }));
      expect(radius).toBeGreaterThan(shorterSide * 0.07);

      // The hover card names the term read in the picture; a click below it shows the picture.
      const spoilerPicture = page.locator('[data-eval-label="meme-spoiler"]');
      await spoilerPicture.hover({ position: { x: 300, y: 250 } });
      await expect
        .poll(() => readHoverCardTextThroughDevTools(page))
        .toContain(stringField(imageAddonCase.expect, "hover_reason_contains"));
      await spoilerPicture.click({ position: { x: 300, y: 250 } });
      await expect(spoilerPicture).toHaveClass(/pai-revealed/);
      await expect(spoilerPicture).not.toHaveClass(/pai-blur/);
    } finally {
      server.close();
      await session.context.close();
    }
  });

  test(`${imageAddonCase.id}: with nothing blocked the add-on stands down`, async () => {
    const session = await launchExtensionSession({ withImageAddon: true });
    const pictureBytesByName = new Map<string, Buffer>([
      [
        "meme-spoiler",
        await drawPicture(session.context, pictureWords["meme-spoiler"] ?? "", 600, 300),
      ],
    ]);
    const { server, origin } = await servePictures(pictureBytesByName);
    try {
      const page = await session.context.newPage();
      await page.goto(`${origin}/funny`);
      await expect(page.locator("html")).toHaveClass(/pai-off/, { timeout: 15_000 });
      expect(await blurredPictureLabels(page)).toEqual([]);
    } finally {
      server.close();
      await session.context.close();
    }
  });

  test(`${pageChangesCase.id}: ${pageChangesCase.statement}`, async () => {
    const session = await launchExtensionSession({ withImageAddon: true });
    const spoilerWords = pictureWords["meme-spoiler"] ?? "";
    const { server, origin } = await servePictures(
      new Map([
        ["meme-spoiler", await drawPicture(session.context, spoilerWords, 600, 300)],
        [
          "meme-innocent",
          await drawPicture(session.context, pictureWords["meme-innocent"] ?? "", 600, 300),
        ],
      ]),
      stringField(pageChangesCase.input, "page"),
    );
    try {
      const page = await session.context.newPage();
      await page.goto(`${origin}/funny`);
      const spoilerPicture = page.locator('[data-eval-label="meme-spoiler"]');
      const embeddedPicture = page.locator('[data-eval-label="embedded"]');
      // The page was open with nothing blocked; a title is blocked, and the person comes back to it.
      await expect(page.locator("html")).toHaveClass(/pai-off/, { timeout: 15_000 });
      await addPacksThroughPopup(session, [
        { popupEntry: "GoT", expectedTitle: "Game of Thrones", expectedPackId: "game-of-thrones" },
      ]);
      await page.evaluate(() => window.dispatchEvent(new Event("focus")));
      await expect(spoilerPicture).toHaveClass(/pai-blur/, { timeout: 25_000 });
      await expect(embeddedPicture).toHaveClass(/pai-clear/);

      // A screen reader hears a button, not the alt text, and the page's own label comes back.
      const spokenLabel = stringField(pageChangesCase.expect, "spoken_label");
      await expect(spoilerPicture).toHaveAttribute("aria-label", spokenLabel);
      await expect(spoilerPicture).toHaveAttribute("role", "button");
      await expect(spoilerPicture).not.toHaveAttribute("title");

      // The page redraws the picture's class, then clicks the picture from a script.
      await spoilerPicture.evaluate((picture) => {
        picture.setAttribute("class", "redrawn");
      });
      await expect(spoilerPicture).toHaveClass(/pai-blur/);
      await spoilerPicture.evaluate((picture) => {
        const holdLink = (clickEvent: Event): void => clickEvent.preventDefault();
        document.addEventListener("click", holdLink, { once: true }); // the script's click only
        (picture as HTMLElement).click();
      });
      await expect(spoilerPicture).toHaveClass(/pai-blur/);

      // Sites-only mode and a pause both leave the page alone, and ending them blurs it again.
      const plotArmorPage = await session.context.newPage();
      await plotArmorPage.goto(`chrome-extension://${session.extensionId}/settings.html`);
      for (const [storageKey, onValue, offValue] of [
        ["sg.sitesOnly", true, false],
        ["sg.pausedEverywhere", true, false],
      ] as const) {
        await plotArmorPage.evaluate((items) => chrome.storage.local.set(items), {
          [storageKey]: onValue,
        });
        await page.evaluate(() => window.dispatchEvent(new Event("focus")));
        await expect(page.locator("html"), storageKey).toHaveClass(/pai-off/);
        await expect(spoilerPicture).toHaveAttribute(
          "aria-label",
          stringField(pageChangesCase.expect, "own_label"),
        );
        await plotArmorPage.evaluate((items) => chrome.storage.local.set(items), {
          [storageKey]: offValue,
        });
        await page.evaluate(() => window.dispatchEvent(new Event("focus")));
        await expect(spoilerPicture, storageKey).toHaveClass(/pai-blur/);
      }

      // Enter on it shows it, and does not follow the link around it.
      await page.bringToFront();
      await spoilerPicture.focus();
      await page.keyboard.press("Enter");
      await expect(spoilerPicture).toHaveClass(/pai-revealed/);
      expect(page.url()).toBe(`${origin}/funny`);

      // The same element given another spoiler picture blurs again.
      await spoilerPicture.evaluate((picture) => {
        (picture as HTMLImageElement).src = "/pictures/meme-spoiler.png?another";
      });
      await expect(spoilerPicture).toHaveClass(/pai-blur/, { timeout: 25_000 });
    } finally {
      server.close();
      await session.context.close();
    }
  });
});
