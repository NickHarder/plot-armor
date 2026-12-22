/**
 * Makes Plot Armor Images' promo set into store/addon/, to the family's promo plan: one idea,
 * *spoilers hide in memes, and this reads them*, opened on the viewer's problem, with the family's
 * brand codes (the icon in the corner from the first frame, the blade that cuts the problem in two,
 * the shared end card):
 *
 * - `promo-trailer.mp4`: 30 seconds, 1920x1080, with music (scripts/family_music.ts): a meme wall
 *   where one picture spells out a spoiler that a text blocker cannot read; the blade cuts the
 *   wall and the same wall with the add-on flies in, the spoiler blurred; the hover card says why
 *   and a click shows it; the memes that name nothing stay clear, each read on the computer; the
 *   end card.
 * - `promo-video.mp4`: 15 seconds, 1280x720: the problem, the fix, the end card.
 * - `promo-short.mp4`: the same 15 seconds upright, 1080x1920, on the spoiler's own post.
 * - Five 1280x800 screenshots, the 440x280 tile and the 1400x560 marquee, in the family's frames
 *   (scripts/store_frames.ts).
 *
 * Every picture of a page is the real add-on beside the real Plot Armor, both built from this
 * repository (the test builds, tests/support/build-test-extension.ts), on an invented meme wall
 * (store/addon/demo-feed.html) whose pictures are drawn here. The blocked title is a real one,
 * House of the Dragon, by its name and a character's name only: no poster, still or logo appears.
 * Run it with the CLIP model in .cache/models (scripts/build_addon.ts fetches it):
 *
 *     node scripts/make_addon_promo.ts [--stills <directory>]
 *
 * --stills saves two stills of every scene of every cut, and the page shots, and encodes nothing.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { join } from "node:path";
import { type BrowserContext, chromium, type Page } from "@playwright/test";
import buildTestExtension, { testExtensionIdOf } from "../tests/support/build-test-extension.ts";
import {
  addPacksThroughPopup,
  launchExtensionSession,
} from "../tests/support/extension-session.ts";
import { promoMusicWav } from "./family_music.ts";
import {
  cameraMovedIn,
  cornerIconHtml,
  cornerIconShown,
  endCardAnimations,
  endCardHtml,
  type FamilyBrand,
  type Filming,
  familyStageCss,
  film,
  flownIn,
  type PointerStop,
  pointerPath,
  pointerPresses,
  pointerSvg,
  poppedIn,
  type StageAnimation,
  sceneShown,
  shownBetween,
  subtractAnimations,
  subtractStrokeHtml,
  uprightStageSize,
} from "./family_stage.ts";
import {
  cutFormats,
  keptShot,
  musicPlanOf,
  onStage,
  type PixelBox,
  type PromoCut,
  pngAddress,
  type ShotPlace,
  saveStills,
  shotWindowHtml,
  stageBoxOf,
} from "./promo_cuts.ts";
import {
  beforeAfterPictures,
  croppedPicture,
  type FamilyMember,
  familyClosingLineWithRequests,
  familyFontFaceCss,
  marqueeTilePage,
  marqueeTileSizeInPixels,
  pictureAreaHeightInPixels,
  privacyFactsPicture,
  screenshotPage,
  screenshotSizeInPixels,
  smallTilePage,
  smallTileSizeInPixels,
} from "./store_frames.ts";

const repositoryRoot = join(import.meta.dirname, "..");
const addonStoreDirectory = join(repositoryRoot, "store/addon");
const stillsArgumentIndex = process.argv.indexOf("--stills");
const stillsDirectory =
  stillsArgumentIndex >= 0 ? process.argv[stillsArgumentIndex + 1] : undefined;

/** Plot Armor's navy and amber, which the add-on's icon B shares. */
const navy = "#1d2a44";
const amber = "#e6a54a";

/** The meme wall's viewport, in CSS pixels; its shots are taken at twice that. */
const feedViewport = { width: 1012, height: 470 } as const;

/**
 * The memes on the wall, drawn here: a caption band in bold black capitals over a flat picture,
 * the way memes are made. Only the spoiler's caption names a term of the blocked title
 * (House of the Dragon's pack lists "Vhagar"); the other two name nothing.
 */
const memes = {
  "meme-pizza": { caption: "WHEN THE PIZZA ARRIVES", emoji: "\u{1F355}", background: "#ffd9a8" },
  "meme-spoiler": {
    caption: "ME AFTER THAT VHAGAR SCENE",
    emoji: "\u{1F62D}",
    background: "#c9d6ff",
  },
  "meme-coffee": { caption: "MONDAY, FIRST COFFEE", emoji: "\u2615", background: "#cfeedd" },
} as const;
type MemeName = keyof typeof memes;

/** Keeps a page shot, and saves it beside the stills when --stills asks for them. */
function kept(name: string, shot: Buffer): Buffer {
  return keptShot(name, shot, stillsDirectory);
}

/** Draws one meme, 600x600, and returns its PNG bytes. */
async function drawMeme(context: BrowserContext, memeName: MemeName): Promise<Buffer> {
  const meme = memes[memeName];
  const drawingPage = await context.newPage();
  await drawingPage.setViewportSize({ width: 600, height: 600 });
  await drawingPage.setContent(`<body style="margin:0;width:600px;height:600px;display:flex;flex-direction:column">
    <div style="flex:none;height:190px;background:#fff;display:flex;align-items:center;justify-content:center;text-align:center;padding:0 26px;font:bold 56px/1.1 Arial, sans-serif;color:#000">${meme.caption}</div>
    <div style="flex:1;background:${meme.background};display:flex;align-items:center;justify-content:center;font-size:250px;font-family:'Noto Color Emoji'">${meme.emoji}</div>
  </body>`);
  const memeBytes = await drawingPage.screenshot({ type: "png" });
  await drawingPage.close();
  return memeBytes;
}

/** Waits until the add-on has read every picture of the wall. */
async function waitForWallRead(page: Page): Promise<void> {
  await page.waitForFunction(
    () =>
      [...document.querySelectorAll("img[data-promo]")].every(
        (picture) =>
          picture.classList.contains("pai-blur") || picture.classList.contains("pai-clear"),
      ),
    undefined,
    { timeout: 60_000 },
  );
  // The blur's own transition, finished.
  await page.waitForTimeout(600);
}

/** Returns an element's box, in CSS pixels, or fails. */
async function boxOf(page: Page, selector: string): Promise<PixelBox> {
  const box = await page.locator(selector).first().boundingBox();
  if (box === null) throw new Error(`make_addon_promo: ${selector} is not on the page`);
  return box;
}

// ---------------------------------------------------------------------------------------------
// The shots: the wall without the add-on, with it, its hover card, the add-on's popup.

buildTestExtension();
const session = await launchExtensionSession({ withImageAddon: true, deviceScaleFactor: 2 });
const memeBytesByName = new Map<string, Buffer>();
for (const memeName of Object.keys(memes) as MemeName[]) {
  memeBytesByName.set(memeName, await drawMeme(session.context, memeName));
}
const feedHtml = readFileSync(join(addonStoreDirectory, "demo-feed.html"));
const server = createServer((request, response) => {
  const memeName = /^\/pictures\/([a-z-]+)\.png$/.exec(request.url ?? "")?.[1];
  const memeBytes = memeName === undefined ? undefined : memeBytesByName.get(memeName);
  if (memeBytes !== undefined) {
    response.writeHead(200, { "content-type": "image/png" });
    response.end(memeBytes);
  } else if (request.url === "/feed") {
    response.writeHead(200, { "content-type": "text/html; charset=utf-8" });
    response.end(feedHtml);
  } else {
    response.writeHead(404).end();
  }
});
await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
const feedAddress = `http://127.0.0.1:${(server.address() as AddressInfo).port}/feed`;

const plainBrowser = await chromium.launch({ channel: "chromium" });
const plainPage = await plainBrowser.newPage({ viewport: feedViewport, deviceScaleFactor: 2 });
await plainPage.goto(feedAddress);
await plainPage.waitForLoadState("load");
const wallBeforeShot = kept("wall-before", await plainPage.screenshot());
const memeBoxes = {
  pizza: await boxOf(plainPage, '[data-promo="meme-pizza"]'),
  spoiler: await boxOf(plainPage, '[data-promo="meme-spoiler"]'),
  coffee: await boxOf(plainPage, '[data-promo="meme-coffee"]'),
};
const spoilerPostBox = await boxOf(plainPage, "article:has([data-promo='meme-spoiler'])");
/** The spoiler's post with a margin of the wall around it, for the narrow shots. */
const postMarginPixels = 12;
const paddedPostClip = {
  x: spoilerPostBox.x - postMarginPixels,
  y: spoilerPostBox.y - postMarginPixels,
  width: spoilerPostBox.width + postMarginPixels * 2,
  height: spoilerPostBox.height + postMarginPixels * 2,
};
const postBeforeShot = kept("post-before", await plainPage.screenshot({ clip: paddedPostClip }));
await plainBrowser.close();

await addPacksThroughPopup(session, [
  {
    popupEntry: "House of the Dragon",
    expectedTitle: "House of the Dragon",
    expectedPackId: "house-of-the-dragon",
  },
]);
const wallPage = await session.context.newPage();
await wallPage.setViewportSize(feedViewport);
await wallPage.goto(feedAddress);
await waitForWallRead(wallPage);
const blurredMemes = await wallPage.evaluate(() =>
  [...document.querySelectorAll("img[data-promo].pai-blur")].map((picture) =>
    picture.getAttribute("data-promo"),
  ),
);
if (blurredMemes.join() !== "meme-spoiler") {
  throw new Error(`make_addon_promo: the add-on blurred ${blurredMemes.join() || "nothing"}`);
}
const wallAfterShot = kept("wall-after", await wallPage.screenshot());
const postAfterShot = kept("post-after", await wallPage.screenshot({ clip: paddedPostClip }));
const hoverPoint = {
  x: memeBoxes.spoiler.x + memeBoxes.spoiler.width / 2,
  y: memeBoxes.spoiler.y + memeBoxes.spoiler.height * 0.62,
};
await wallPage.mouse.move(hoverPoint.x, hoverPoint.y);
await wallPage.waitForTimeout(700);
const wallHoverShot = kept("wall-hover", await wallPage.screenshot());
await wallPage.mouse.click(hoverPoint.x, hoverPoint.y);
await wallPage.waitForFunction(() =>
  document.querySelector('[data-promo="meme-spoiler"]')?.classList.contains("pai-revealed"),
);
await wallPage.mouse.move(feedViewport.width - 4, feedViewport.height - 4);
await wallPage.waitForTimeout(700);
const wallRevealedShot = kept("wall-revealed", await wallPage.screenshot());

const addonPopupPage = await session.context.newPage();
await addonPopupPage.setViewportSize({ width: 320, height: 560 });
await addonPopupPage.goto(`chrome-extension://${testExtensionIdOf("image-addon")}/popup.html`);
await addonPopupPage.waitForTimeout(600);
const addonPopupShot = kept("addon-popup", await addonPopupPage.screenshot());
const lastSwitchBox = await boxOf(addonPopupPage, "label:has(#match-pictures)");
const addonPopupCropHeight = Math.ceil(lastSwitchBox.y + lastSwitchBox.height + 14);
server.close();
await session.context.close();

// ---------------------------------------------------------------------------------------------
// The videos.

const brand: FamilyBrand = {
  name: "Plot Armor Images",
  iconAddress: pngAddress(readFileSync(join(addonStoreDirectory, "icon-512.png"))),
  deepAccent: navy,
  brightAccent: amber,
  tagline: "Stay unspoiled. Even in memes.",
  detail: "Works with Plot Armor.",
  closingLine: familyClosingLineWithRequests,
};

/** The scenes, in order; the short cuts play the first, the second and the last. */
type SceneName = "problem" | "fix" | "why" | "clear" | "close";

const shortScenes = { problem: [0, 4], fix: [4, 10], close: [10, 15] } as const;
const cuts: readonly PromoCut<SceneName>[] = [
  {
    ...cutFormats.trailer,
    subtractSeconds: 5.5,
    sceneSeconds: {
      problem: [0, 5],
      fix: [5, 13],
      why: [13, 19],
      clear: [19, 25],
      close: [25, 30],
    },
  },
  { ...cutFormats.wideShort, subtractSeconds: 4.5, sceneSeconds: shortScenes },
  { ...cutFormats.uprightShort, subtractSeconds: 4.5, sceneSeconds: shortScenes },
];

/** The wall on the wide stage, and the spoiler's post on the upright one. */
const widePlace: ShotPlace = {
  crop: { x: 0, y: 0, width: feedViewport.width, height: feedViewport.height },
  left: (1280 - feedViewport.width * 1.05) / 2,
  top: 196,
  scale: 1.05,
};
const uprightPlace: ShotPlace = {
  crop: paddedPostClip,
  left: (720 - paddedPostClip.width * 1.9) / 2,
  top: 420,
  scale: 1.9,
};

/** The hover scene's window: the spoiler's post, close enough to read its hover card. */
const whyPlace: ShotPlace = {
  crop: {
    x: spoilerPostBox.x - 150,
    y: memeBoxes.spoiler.y - 8,
    width: spoilerPostBox.width + 300,
    height: 288,
  },
  left: (1280 - (spoilerPostBox.width + 300) * 1.72) / 2,
  top: 184,
  scale: 1.72,
};

/** A ring around one meme, on the stage. */
function ringHtml(id: string, memeBox: PixelBox, place: ShotPlace, color: string): string {
  const corner = onStage(memeBox, place);
  return `<div class="at ring" id="${id}" style="left:${corner.x - 10}px;top:${corner.y - 10}px;
    width:${memeBox.width * place.scale + 20}px;height:${memeBox.height * place.scale + 20}px;border-color:${color}"></div>`;
}

/** The stage of a cut: every scene, the corner icon, the pointer. */
function stageHtmlOf(upright: boolean): string {
  const width = upright ? uprightStageSize.width : 1280;
  const height = upright ? uprightStageSize.height : 720;
  const place = upright ? uprightPlace : widePlace;
  const captionTop = upright ? 170 : 84;
  const caption = (id: string, text: string): string =>
    `<div class="at centered caption" id="${id}" style="top:${captionTop}px;opacity:0">${text}</div>`;
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><style>
  ${familyFontFaceCss(repositoryRoot)}
  ${familyStageCss(width, height)}
  .ring { border: 6px solid ${amber}; border-radius: 16px; opacity: 0; box-shadow: 0 0 0 8px rgba(230, 165, 74, .35); z-index: 5; }
  .pointer { position: absolute; left: 0; top: 0; opacity: 0; z-index: 10; }
  .pointer svg { display: block; filter: drop-shadow(0 3px 4px rgba(0,0,0,.35)); }
</style></head><body>
  ${cornerIconHtml(brand)}

  <div class="scene" id="problem">
    ${caption("problem-hide", "Spoilers hide in memes.")}
    ${caption("problem-cannot", "Text blockers can\u2019t read pictures.")}
    ${shotWindowHtml("problem-wall", wallBeforeShot, place)}
    ${ringHtml("problem-ring", memeBoxes.spoiler, place, amber)}
  </div>

  <div class="scene" id="fix">
    ${caption("fix-can", "Plot Armor Images can.")}
    ${caption("fix-blurs", "It blurs the ones that spoil.")}
    ${shotWindowHtml("fix-before", wallBeforeShot, place)}
    <div class="at" id="fix-camera" style="inset:0">
      ${shotWindowHtml("fix-after", wallAfterShot, place, "opacity:0")}
    </div>
    ${subtractStrokeHtml("fix-stroke", brand, stageBoxOf(place))}
  </div>

  ${
    upright
      ? ""
      : `<div class="scene" id="why">
    ${caption("why-hover", "Hover to see why.")}
    ${caption("why-click", "Click to show it.")}
    ${shotWindowHtml("why-wall", wallAfterShot, whyPlace)}
    ${shotWindowHtml("why-hovered", wallHoverShot, whyPlace, "opacity:0;box-shadow:none")}
    ${shotWindowHtml("why-revealed", wallRevealedShot, whyPlace, "opacity:0;box-shadow:none")}
  </div>

  <div class="scene" id="clear">
    ${caption("clear-stay", "The other memes stay clear.")}
    ${caption("clear-read", "All read on your computer.")}
    <div class="at" id="clear-camera" style="inset:0">
      ${shotWindowHtml("clear-wall", wallAfterShot, place)}
      ${ringHtml("clear-ring-pizza", memeBoxes.pizza, place, "#3f8f6b")}
      ${ringHtml("clear-ring-coffee", memeBoxes.coffee, place, "#3f8f6b")}
    </div>
  </div>`
  }

  ${endCardHtml(brand, upright)}

  <div class="pointer" id="pointer"><div id="pointer-press">${pointerSvg}</div></div>
  <div class="at" style="left:0;right:0;bottom:0;height:10px;background:${navy};z-index:20"></div>
</body></html>`;
}

/** The problem: the wall, a ring on the spoiler, and what a text blocker cannot do. */
function problemAnimations(endSeconds: number): StageAnimation[] {
  const cannotSeconds = endSeconds * 0.5;
  return [
    shownBetween("#problem-hide", -1, cannotSeconds, 0.001),
    shownBetween("#problem-cannot", cannotSeconds, endSeconds + 1, 0.001),
    poppedIn("#problem-ring", 0.7, "scale(1.3)"),
  ];
}

/** The fix: the blade cuts the wall, the same wall flies in blurred, the camera goes in on it. */
function fixAnimations(cut: PromoCut<SceneName>, endSeconds: number): StageAnimation[] {
  const arrivesSeconds = cut.subtractSeconds + 0.6;
  const blursSeconds = arrivesSeconds + 2.2;
  return [
    ...subtractAnimations("fix-stroke", cut.subtractSeconds, ["#fix-before"]),
    flownIn("#fix-after", arrivesSeconds, "translate(30px, -120px) scale(1.08) rotate(-3deg)"),
    shownBetween("#fix-can", arrivesSeconds + 0.35, blursSeconds, 0.1),
    shownBetween("#fix-blurs", blursSeconds, endSeconds + 1, 0.1),
    cut.upright
      ? cameraMovedIn("#fix-camera", blursSeconds, endSeconds, { x: 50, y: 62 }, 1.06)
      : cameraMovedIn("#fix-camera", blursSeconds, endSeconds - 0.6, { x: 50, y: 27 }, 1.14),
  ];
}

/** Hover to see why, then a click, and the picture is back. */
function whyAnimations(start: number, end: number): StageAnimation[] {
  const hoverSeconds = start + 1.2;
  const clickSeconds = start + 3.4;
  const restPoint = onStage(hoverPoint, whyPlace);
  const fromPoint = { x: restPoint.x + 220, y: restPoint.y + 200 };
  const pointerStops: PointerStop[] = [
    { at: 0, ...fromPoint, shown: false },
    { at: start + 0.3, ...fromPoint, shown: false },
    { at: start + 0.4, ...fromPoint, shown: true },
    { at: hoverSeconds, ...restPoint, shown: true },
    { at: clickSeconds + 0.6, ...restPoint, shown: true },
    { at: clickSeconds + 0.7, ...restPoint, shown: false },
  ];
  return [
    shownBetween("#why-hover", start - 1, clickSeconds - 0.3, 0.001),
    shownBetween("#why-click", clickSeconds - 0.3, end + 1, 0.001),
    shownBetween("#why-hovered", hoverSeconds, clickSeconds + 0.3, 0.12),
    shownBetween("#why-revealed", clickSeconds + 0.1, end + 1, 0.2),
    pointerPath("#pointer", pointerStops),
    pointerPresses("#pointer-press", [clickSeconds]),
  ];
}

/** The memes that name nothing: a ring on each, then where the reading happens. */
function clearAnimations(start: number, end: number): StageAnimation[] {
  const readSeconds = start + 3;
  return [
    shownBetween("#clear-stay", start - 1, readSeconds, 0.001),
    shownBetween("#clear-read", readSeconds, end + 1, 0.001),
    poppedIn("#clear-ring-pizza", start + 0.9, "scale(1.3)"),
    poppedIn("#clear-ring-coffee", start + 1.4, "scale(1.3)"),
    cameraMovedIn("#clear-camera", readSeconds, end - 0.4, { x: 50, y: 27 }, 1.1),
  ];
}

/** Every animation of a cut. */
function animationsOf(cut: PromoCut<SceneName>): StageAnimation[] {
  const { problem, fix, why, clear, close } = cut.sceneSeconds;
  const animations: StageAnimation[] = [cornerIconShown(close?.[0] ?? cut.totalSeconds)];
  for (const [sceneName, span] of Object.entries(cut.sceneSeconds)) {
    animations.push(sceneShown(`#${sceneName}`, span[0], span[1], cut.totalSeconds));
  }
  if (problem !== undefined) animations.push(...problemAnimations(problem[1]));
  if (fix !== undefined) animations.push(...fixAnimations(cut, fix[1]));
  if (why !== undefined) animations.push(...whyAnimations(...why));
  if (clear !== undefined) animations.push(...clearAnimations(...clear));
  if (close !== undefined) animations.push(...endCardAnimations(close[0], brand.detail !== null));
  return animations;
}

await Promise.all(
  cuts.map(async (cut) => {
    const filming: Filming = {
      stageHtml: stageHtmlOf(cut.upright),
      animations: animationsOf(cut),
      totalSeconds: cut.totalSeconds,
      framesPerSecond: 30,
      scale: cut.scale,
      outputPath: join(addonStoreDirectory, cut.fileName),
      ...(cut.upright ? { stage: uprightStageSize } : {}),
      ...(stillsDirectory === undefined ? { musicWav: promoMusicWav(musicPlanOf(cut)) } : {}),
    };
    if (stillsDirectory !== undefined) {
      await saveStills(cut, filming, stillsDirectory);
      return;
    }
    await film(filming);
    console.log(`make_addon_promo: store/addon/${cut.fileName}`);
  }),
);

// ---------------------------------------------------------------------------------------------
// The store's images, in the family's frames.

const member: FamilyMember = { name: brand.name, deepAccent: navy, iconDataUrl: brand.iconAddress };
const fontFaceCss = familyFontFaceCss(repositoryRoot);
const framesDirectory = stillsDirectory ?? addonStoreDirectory;
const framingBrowser = await chromium.launch({ channel: "chromium" });
const framingPage = await framingBrowser.newPage({ deviceScaleFactor: 1 });
/** Draws one frame at its size and writes it. */
async function writeFrame(
  fileName: string,
  size: { readonly width: number; readonly height: number },
  pageHtml: string,
): Promise<void> {
  await framingPage.setViewportSize(size);
  await framingPage.setContent(pageHtml);
  await framingPage.evaluate(() => document.fonts.ready);
  writeFileSync(join(framesDirectory, fileName), await framingPage.screenshot());
}
await writeFrame(
  "screenshot-1-effect.png",
  screenshotSizeInPixels,
  screenshotPage(
    fontFaceCss,
    "Spoilers in memes blur too.",
    null,
    croppedPicture(
      pngAddress(wallAfterShot),
      feedViewport.width,
      { x: 16, y: 74, width: feedViewport.width - 32, height: 396 },
      1.14,
    ),
  ),
);
await writeFrame(
  "screenshot-2-before-after.png",
  screenshotSizeInPixels,
  screenshotPage(
    fontFaceCss,
    "Text blockers miss memes. This doesn\u2019t.",
    "It reads the words in each picture and blurs the spoilers.",
    beforeAfterPictures(
      member,
      pngAddress(postBeforeShot),
      pngAddress(postAfterShot),
      pictureAreaHeightInPixels.withSubline,
    ),
  ),
);
await writeFrame(
  "screenshot-3-hover.png",
  screenshotSizeInPixels,
  screenshotPage(
    fontFaceCss,
    "Hover to see why. Click to show it.",
    "Memes that name nothing you block stay clear.",
    croppedPicture(
      pngAddress(wallHoverShot),
      feedViewport.width,
      {
        x: spoilerPostBox.x - 150,
        y: memeBoxes.spoiler.y - 8,
        width: spoilerPostBox.width + 300,
        height: 288,
      },
      1.8,
    ),
  ),
);
await writeFrame(
  "screenshot-4-control.png",
  screenshotSizeInPixels,
  screenshotPage(
    fontFaceCss,
    "Turn each check on or off.",
    "It blurs for the titles you block in Plot Armor.",
    croppedPicture(
      pngAddress(addonPopupShot),
      320,
      { x: 0, y: 0, width: 320, height: addonPopupCropHeight },
      Math.min(pictureAreaHeightInPixels.withSubline / addonPopupCropHeight, 2),
    ),
  ),
);
await writeFrame(
  "screenshot-5-privacy.png",
  screenshotSizeInPixels,
  screenshotPage(
    fontFaceCss,
    familyClosingLineWithRequests,
    null,
    privacyFactsPicture(member, [
      "Pictures are read inside your browser.",
      "Nothing is uploaded.",
      "No account. No ads. No analytics.",
      "Off on banks, email and documents.",
    ]),
  ),
);
await writeFrame(
  "promo-tile-440x280.png",
  smallTileSizeInPixels,
  smallTilePage(fontFaceCss, member),
);
await writeFrame(
  "marquee-tile-1400x560.png",
  marqueeTileSizeInPixels,
  marqueeTilePage(
    fontFaceCss,
    member,
    croppedPicture(
      pngAddress(postAfterShot),
      paddedPostClip.width,
      { x: 0, y: 0, width: paddedPostClip.width, height: paddedPostClip.height },
      1.12,
    ),
  ),
);
await framingBrowser.close();
console.log(`make_addon_promo: store images in ${framesDirectory}`);
