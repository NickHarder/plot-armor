/**
 * GP-16, the community list of spoiler pictures: a signed list, made here with the add-on's own
 * fingerprint of a drawn "spoiler meme", is served at its published address; a smaller,
 * recompressed copy of that picture on a page blurs as a known spoiler picture, and an unrelated
 * picture stays clear. With the list switched off, the copy stays clear. Text reading is off, so
 * only the list can blur.
 */
import { readFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { join } from "node:path";
import { type BrowserContext, expect, type Page, test } from "@playwright/test";
import { startPictureEncoder } from "../../pipeline/picture_encoder.ts";
import { signPayload } from "../../pipeline/sign.ts";
import { memeFingerprintsAddress } from "../../src/addon/meme-fingerprints.ts";
import {
  matchFingerprintsStorageKey,
  memeFingerprintsStorageKey,
  readTextInImagesStorageKey,
} from "../../src/addon/settings.ts";
import { loadEvalCase, stringField, stringListField } from "../support/eval-cases.ts";
import { addPacksThroughPopup, launchExtensionSession } from "../support/extension-session.ts";
import { readHoverCardTextThroughDevTools } from "../support/hover-card.ts";
import { downloadThroughImageAddon } from "../support/image-addon.ts";

const repositoryRoot = join(import.meta.dirname, "..", "..");
const knownPicturesCase = loadEvalCase("GP-16");
const [listedWidthPixels, listedHeightPixels] = knownPicturesCase.input.listed_size as number[];
const [copyWidthPixels, copyHeightPixels] = knownPicturesCase.input.copy_size as number[];
const testSigningPrivateKey = JSON.parse(
  readFileSync(join(repositoryRoot, "tests/fixtures/test-signing-private-key.json"), "utf8"),
) as JsonWebKey;

/** A drawn meme: a dark scene with a bright figure and a caption band, no title named. */
const memeSceneHtml = `<div style="position:relative;width:100%;height:100%;background:linear-gradient(90deg,#20140c,#6b4423 60%,#d8b27a)">
  <div style="position:absolute;left:18%;top:20%;width:22%;height:60%;background:#e9e1cf;border-radius:40% 40% 10% 10%"></div>
  <div style="position:absolute;left:55%;top:35%;width:30%;height:45%;background:#3a0d0d"></div>
  <div style="position:absolute;left:0;top:0;width:100%;height:16%;background:#fafafa"></div>
</div>`;

/** An unrelated scene: green and pink checks. */
const unrelatedSceneHtml =
  '<div style="width:100%;height:100%;background:repeating-conic-gradient(#3cb043 0 25%,#ff69b4 0 50%) 0 0/60px 60px"></div>';

/** Draws a scene at a size, as PNG or as JPEG of middling quality (a re-saved copy). */
async function drawScene(
  context: BrowserContext,
  sceneHtml: string,
  widthPixels: number,
  heightPixels: number,
  pictureType: "png" | "jpeg",
): Promise<Buffer> {
  const drawingPage = await context.newPage();
  await drawingPage.setViewportSize({ width: widthPixels, height: heightPixels });
  await drawingPage.setContent(
    `<body style="margin:0"><div style="width:${widthPixels}px;height:${heightPixels}px">${sceneHtml}</div></body>`,
  );
  const pictureBytes =
    pictureType === "png"
      ? await drawingPage.screenshot({ type: "png" })
      : await drawingPage.screenshot({ type: "jpeg", quality: 60 });
  await drawingPage.close();
  return pictureBytes;
}

/** Returns the signed list naming the listed picture's fingerprint for one pack. */
async function signedListFile(listedPicture: Buffer, packId: string): Promise<string> {
  const encoder = await startPictureEncoder(join(repositoryRoot, "dist-addon-test"));
  let listedFingerprint: string | undefined; // assigned inside the try, so the encoder always closes
  try {
    listedFingerprint = await encoder.fingerprint(listedPicture);
  } finally {
    await encoder.close();
  }
  if (listedFingerprint === undefined) throw new Error("the listed picture could not be read");
  return signPayload(
    {
      format_version: 1,
      sequence: 20261218,
      for_date: "2026-12-18",
      titles: [{ pack_id: packId, fingerprints: [listedFingerprint] }],
    },
    testSigningPrivateKey,
  );
}

/** Serves the page and its two pictures from this machine. */
async function servePictures(
  pictureBytesByName: ReadonlyMap<string, Buffer>,
): Promise<{ server: Server; origin: string }> {
  const pageHtml = readFileSync(join(repositoryRoot, stringField(knownPicturesCase.input, "page")));
  const server = createServer((request, response) => {
    const pictureName = /^\/pictures\/([a-z-]+)\.jpg$/.exec(request.url ?? "")?.[1];
    const pictureBytes =
      pictureName === undefined ? undefined : pictureBytesByName.get(pictureName);
    if (pictureBytes !== undefined) {
      response.writeHead(200, { "content-type": "image/jpeg" });
      response.end(pictureBytes);
    } else if (request.url === "/reactions") {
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

/**
 * Starts a session with both extensions, downloads a list naming the drawn meme, stores the
 * community list's switch as given, blocks Game of Thrones and opens the page.
 */
async function openPageWithList(isListOn: boolean): Promise<{
  page: Page;
  close: () => Promise<void>;
}> {
  const session = await launchExtensionSession({ withImageAddon: true });
  const listedPicture = await drawScene(
    session.context,
    memeSceneHtml,
    listedWidthPixels ?? 600,
    listedHeightPixels ?? 300,
    "png",
  );
  const pictureBytesByName = new Map<string, Buffer>([
    [
      "listed-copy",
      await drawScene(
        session.context,
        memeSceneHtml,
        copyWidthPixels ?? 420,
        copyHeightPixels ?? 210,
        "jpeg",
      ),
    ],
    ["unrelated", await drawScene(session.context, unrelatedSceneHtml, 420, 210, "jpeg")],
  ]);
  const listFileText = await signedListFile(listedPicture, "game-of-thrones");
  const { server, origin } = await servePictures(pictureBytesByName);
  const isStored = await downloadThroughImageAddon(
    session.context,
    {
      address: memeFingerprintsAddress,
      text: listFileText,
      storageKey: memeFingerprintsStorageKey,
    },
    { [readTextInImagesStorageKey]: false, [matchFingerprintsStorageKey]: isListOn },
  );
  expect(isStored).toBe(true);
  await addPacksThroughPopup(session, [
    { popupEntry: "GoT", expectedTitle: "Game of Thrones", expectedPackId: "game-of-thrones" },
  ]);
  const page = await session.context.newPage();
  await page.goto(`${origin}/reactions`);
  return {
    page,
    close: async () => {
      server.close();
      await session.context.close();
    },
  };
}

test.describe("the community list of spoiler pictures", () => {
  test.setTimeout(120_000);

  test(`${knownPicturesCase.id}: ${knownPicturesCase.statement}`, async () => {
    const { page, close } = await openPageWithList(true);
    try {
      await waitForPicturesRead(page);
      expect([...(await blurredPictureLabels(page))].sort()).toEqual(
        [...stringListField(knownPicturesCase.expect, "blurred_labels")].sort(),
      );
      for (const clearLabel of stringListField(knownPicturesCase.expect, "clear_labels")) {
        await expect(page.locator(`[data-eval-label="${clearLabel}"]`)).toHaveClass(/pai-clear/);
      }
      const listedCopy = page.locator('[data-eval-label="listed-copy"]');
      await listedCopy.hover({ position: { x: 210, y: 180 } });
      await expect
        .poll(() => readHoverCardTextThroughDevTools(page))
        .toContain(stringField(knownPicturesCase.expect, "hover_reason_contains"));
      expect(await readHoverCardTextThroughDevTools(page)).not.toContain(
        stringField(knownPicturesCase.expect, "hover_lacks_without_on_device_ai"),
      );
    } finally {
      await close();
    }
  });

  test(`${knownPicturesCase.id}: with the list switched off, the copy stays clear`, async () => {
    const { page, close } = await openPageWithList(false);
    try {
      // With text reading and the list off, and the picture match never on, the add-on stands down.
      await expect(page.locator("html")).toHaveClass(/pai-off/, { timeout: 15_000 });
      expect(await blurredPictureLabels(page)).toEqual([]);
    } finally {
      await close();
    }
  });
});
