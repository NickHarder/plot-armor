/**
 * GP-15, the image add-on's picture match: a signed references file, made here with the add-on's
 * own encoder from drawn "reference pictures" of a blocked title, is served at the published
 * address; with the picture match on, a picture that looks like them blurs as a picture match and
 * one unlike them stays clear. A file signed with another key is never used. Text reading is
 * turned off, so only how a picture looks can blur it.
 */
import { readFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { join } from "node:path";
import { type BrowserContext, expect, type Page, test, type Worker } from "@playwright/test";
import { startPictureEncoder } from "../../pipeline/picture_encoder.ts";
import { signPayload } from "../../pipeline/sign.ts";
import { pictureReferencesAddress } from "../../src/addon/picture-references.ts";
import {
  matchPicturesStorageKey,
  pictureReferencesStorageKey,
  readTextInImagesStorageKey,
} from "../../src/addon/settings.ts";
import { testExtensionIdOf } from "../support/build-test-extension.ts";
import { loadEvalCase, numberField, stringField, stringListField } from "../support/eval-cases.ts";
import { addPacksThroughPopup, launchExtensionSession } from "../support/extension-session.ts";
import { readHoverCardTextThroughDevTools } from "../support/hover-card.ts";

const repositoryRoot = join(import.meta.dirname, "..", "..");
const pictureMatchCase = loadEvalCase("GP-15");
const referenceVariantCount = numberField(pictureMatchCase.input, "reference_variants");
const testSigningPrivateKey = JSON.parse(
  readFileSync(join(repositoryRoot, "tests/fixtures/test-signing-private-key.json"), "utf8"),
) as JsonWebKey;

/** Returns a drawn scene of a castle under a red sky, moved a little and tinted a little. */
function castleSceneHtml(shiftPixels: number, skyColor: string): string {
  const wall = "position:absolute;background:#5a4632";
  return `<div style="position:relative;width:400px;height:300px;background:${skyColor}">
    <div style="${wall};left:${60 + shiftPixels}px;top:120px;width:280px;height:180px"></div>
    <div style="${wall};left:${60 + shiftPixels}px;top:60px;width:60px;height:80px"></div>
    <div style="${wall};left:${280 + shiftPixels}px;top:60px;width:60px;height:80px"></div>
    <div style="position:absolute;left:${170 + shiftPixels}px;top:200px;width:60px;height:100px;background:#1b1209;border-radius:30px 30px 0 0"></div>
    <div style="position:absolute;left:${300 + shiftPixels}px;top:20px;width:40px;height:40px;background:#f4e27a;border-radius:50%"></div>
  </div>`;
}

/** A scene unlike the castle: blue and white stripes. */
const unrelatedSceneHtml =
  '<div style="width:400px;height:300px;background:repeating-linear-gradient(45deg,#2a9df4 0 20px,#ffffff 20px 40px)"></div>';

/** Draws a scene and returns its PNG bytes. */
async function drawScene(context: BrowserContext, sceneHtml: string): Promise<Buffer> {
  const drawingPage = await context.newPage();
  await drawingPage.setViewportSize({ width: 400, height: 300 });
  await drawingPage.setContent(`<body style="margin:0">${sceneHtml}</body>`);
  const pictureBytes = await drawingPage.screenshot({ type: "png" });
  await drawingPage.close();
  return pictureBytes;
}

/** Returns a references file for one pack, made from the castle's variants and signed. */
async function signedReferencesFile(
  referencePictures: readonly Buffer[],
  packId: string,
  signingKey: JsonWebKey,
): Promise<string> {
  const encoder = await startPictureEncoder(join(repositoryRoot, "dist-addon-test"));
  const vectors: string[] = [];
  try {
    for (const pictureBytes of referencePictures) vectors.push(await encoder.encode(pictureBytes));
  } finally {
    await encoder.close();
  }
  return signPayload(
    {
      format_version: 1,
      sequence: 20261218,
      for_date: "2026-12-18",
      titles: [{ pack_id: packId, vectors }],
    },
    signingKey,
  );
}

/** Serves the page and its two pictures from this machine. */
async function servePictures(
  pictureBytesByName: ReadonlyMap<string, Buffer>,
): Promise<{ server: Server; origin: string }> {
  const pageHtml = readFileSync(join(repositoryRoot, stringField(pictureMatchCase.input, "page")));
  const server = createServer((request, response) => {
    const pictureName = /^\/pictures\/([a-z-]+)\.png$/.exec(request.url ?? "")?.[1];
    const pictureBytes =
      pictureName === undefined ? undefined : pictureBytesByName.get(pictureName);
    if (pictureBytes !== undefined) {
      response.writeHead(200, { "content-type": "image/png" });
      response.end(pictureBytes);
    } else if (request.url === "/wallpapers") {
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

/** Returns the add-on's service worker, waiting for it to start. */
async function imageAddonWorker(context: BrowserContext): Promise<Worker> {
  const addonId = testExtensionIdOf("image-addon");
  const isAddonWorker = (worker: Worker): boolean => new URL(worker.url()).host === addonId;
  return (
    context.serviceWorkers().find(isAddonWorker) ??
    (await context.waitForEvent("serviceworker", { predicate: isAddonWorker }))
  );
}

/**
 * Turns the picture match on and text reading off, serves the references file at its published
 * address, and starts the download until the add-on either stored references or the time ran out.
 * The add-on's install handler may replace an early alarm with its own, so the alarm is set again
 * on each try.
 */
async function downloadReferences(
  context: BrowserContext,
  referencesFileText: string,
): Promise<boolean> {
  await context.route(pictureReferencesAddress, (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: referencesFileText,
      headers: { "access-control-allow-origin": "*" },
    }),
  );
  const addonWorker = await imageAddonWorker(context);
  const settingsToStore = {
    [matchPicturesStorageKey]: true,
    [readTextInImagesStorageKey]: false,
  };
  for (let attempt = 0; attempt < 30; attempt += 1) {
    const hasReferences = await addonWorker
      .evaluate(
        async ({ settings, referencesKey }) => {
          const storageArea = globalThis.chrome?.storage?.local;
          if (storageArea === undefined) return false;
          await storageArea.set(settings);
          if (referencesKey in (await storageArea.get(referencesKey))) return true;
          await chrome.alarms.create("picture-references-download", { when: Date.now() + 50 });
          return false;
        },
        { settings: settingsToStore, referencesKey: pictureReferencesStorageKey },
      )
      .catch(() => false);
    if (hasReferences) return true;
    await new Promise((resolve) => setTimeout(resolve, 300));
  }
  return false;
}

/** Waits until every labelled picture is marked read. */
async function waitForPicturesRead(page: Page): Promise<void> {
  await page.waitForFunction(
    () =>
      [...document.querySelectorAll("img[data-eval-label]")].every(
        (picture) =>
          picture.classList.contains("pai-blur") || picture.classList.contains("pai-clear"),
      ),
    undefined,
    { timeout: 30_000 },
  );
}

/** Returns the labels of the pictures the add-on blurred. */
function blurredPictureLabels(page: Page): Promise<string[]> {
  return page.evaluate(() =>
    [...document.querySelectorAll("img[data-eval-label].pai-blur")].map(
      (picture) => picture.getAttribute("data-eval-label") ?? "",
    ),
  );
}

/** Draws the castle's reference variants, the look-alike and the unrelated picture. */
async function drawAllPictures(
  context: BrowserContext,
): Promise<{ referencePictures: Buffer[]; pictureBytesByName: Map<string, Buffer> }> {
  const skyColors = ["#7a1f1f", "#8a2a1a", "#6a1a2a", "#7a2a2a"];
  const shiftsPixels = [0, -20, 20, -10];
  const referencePictures: Buffer[] = [];
  for (let variantIndex = 0; variantIndex < referenceVariantCount; variantIndex += 1) {
    referencePictures.push(
      await drawScene(
        context,
        castleSceneHtml(shiftsPixels[variantIndex] ?? 0, skyColors[variantIndex] ?? "#7a1f1f"),
      ),
    );
  }
  const pictureBytesByName = new Map<string, Buffer>([
    ["look-alike", await drawScene(context, castleSceneHtml(10, "#7f2420"))],
    ["unrelated", await drawScene(context, unrelatedSceneHtml)],
  ]);
  return { referencePictures, pictureBytesByName };
}

test.describe("the image add-on's picture match", () => {
  test.setTimeout(120_000);

  test(`${pictureMatchCase.id}: ${pictureMatchCase.statement}`, async () => {
    const session = await launchExtensionSession({ withImageAddon: true });
    const { referencePictures, pictureBytesByName } = await drawAllPictures(session.context);
    const referencesFileText = await signedReferencesFile(
      referencePictures,
      "game-of-thrones",
      testSigningPrivateKey,
    );
    const { server, origin } = await servePictures(pictureBytesByName);
    try {
      expect(await downloadReferences(session.context, referencesFileText)).toBe(true);
      await addPacksThroughPopup(session, [
        { popupEntry: "GoT", expectedTitle: "Game of Thrones", expectedPackId: "game-of-thrones" },
      ]);
      const page = await session.context.newPage();
      await page.goto(`${origin}/wallpapers`);
      await waitForPicturesRead(page);
      expect([...(await blurredPictureLabels(page))].sort()).toEqual(
        [...stringListField(pictureMatchCase.expect, "blurred_labels")].sort(),
      );
      for (const clearLabel of stringListField(pictureMatchCase.expect, "clear_labels")) {
        await expect(page.locator(`[data-eval-label="${clearLabel}"]`)).toHaveClass(/pai-clear/);
      }
      const lookAlikePicture = page.locator('[data-eval-label="look-alike"]');
      await lookAlikePicture.hover({ position: { x: 200, y: 250 } });
      await expect
        .poll(() => readHoverCardTextThroughDevTools(page))
        .toContain(stringField(pictureMatchCase.expect, "hover_reason_contains"));
    } finally {
      server.close();
      await session.context.close();
    }
  });

  test(`${pictureMatchCase.id}: a references file signed with another key is never used`, async () => {
    const session = await launchExtensionSession({ withImageAddon: true });
    const { referencePictures, pictureBytesByName } = await drawAllPictures(session.context);
    const otherKeyPair = await crypto.subtle.generateKey(
      { name: "ECDSA", namedCurve: "P-256" },
      true,
      ["sign", "verify"],
    );
    const otherPrivateKey = await crypto.subtle.exportKey("jwk", otherKeyPair.privateKey);
    const forgedFileText = await signedReferencesFile(
      referencePictures,
      "game-of-thrones",
      otherPrivateKey,
    );
    const { server, origin } = await servePictures(pictureBytesByName);
    try {
      expect(await downloadReferences(session.context, forgedFileText)).toBe(false);
      await addPacksThroughPopup(session, [
        { popupEntry: "GoT", expectedTitle: "Game of Thrones", expectedPackId: "game-of-thrones" },
      ]);
      const page = await session.context.newPage();
      await page.goto(`${origin}/wallpapers`);
      await waitForPicturesRead(page);
      expect(await blurredPictureLabels(page)).toEqual([]);
    } finally {
      server.close();
      await session.context.close();
    }
  });
});
