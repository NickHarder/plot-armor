/**
 * Makes Plot Armor Images' promo set into store/addon/, to the family's promo plan: one idea,
 * *a picture can spoil a show, and this blurs it*, told slowly and in everyday words for someone
 * who has never heard of it (the brand guide's fourth update):
 *
 * - `promo-trailer.mp4`: 30 seconds, 1920x1080, with music (scripts/family_music.ts): a feed with an
 *   ordinary picture; a meme that gives a finale away; the family's blade cuts it and the same meme
 *   flies in blurred; the ordinary picture, still clear, beside it; the end card.
 * - `promo-video.mp4`: 15 seconds, 1280x720: the meme, the blur, the clear picture, the end card.
 * - `promo-short.mp4`: the same 15 seconds upright, 1080x1920.
 * - Five 1280x800 screenshots, the 440x280 tile and the 1400x560 marquee, in the family's frames
 *   (scripts/store_frames.ts).
 *
 * Every picture of a page is the real add-on beside the real Plot Armor, both built from this
 * repository (the test builds, tests/support/build-test-extension.ts), on invented pages whose
 * pictures are drawn here. The screenshots' meme wall (store/addon/demo-feed.html) blocks a real
 * title, House of the Dragon, by its name and a character's name only: no poster, still or logo
 * appears. The videos' feed (store/addon/demo-film.html) gives away an invented finale, so that no
 * video spoils anything: its character is blocked as one of the person's own words.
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
  cornerIconHtml,
  cornerIconShown,
  easings,
  endCardAnimations,
  endCardHtml,
  type FamilyBrand,
  type Filming,
  familyStageCss,
  film,
  flownIn,
  poppedIn,
  type StageAnimation,
  shownPlainly,
  subtractAnimations,
  subtractStrokeHtml,
  uprightStageSize,
} from "./family_stage.ts";
import {
  cutFormats,
  keptShot,
  musicPlanOf,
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

/** The videos' feed, whole: its two posts, one above the other. */
const filmViewport = { width: 660, height: 980 } as const;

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

/** The character whose end the videos' meme gives away: invented, blocked by name in the popup. */
const inventedCharacter = "Captain Mara";
/** The videos' pictures: an ordinary one with no words, and the meme with the spoiler in it. */
const filmPictures = {
  "film-pizza": { caption: "", emoji: "\u{1F355}", background: "#ffd9a8" },
  "film-spoiler": {
    caption: `${inventedCharacter.toUpperCase()} DIES`,
    emoji: "\u{1F62D}",
    background: "#c9d6ff",
  },
} as const;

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

/** Draws one of the videos' pictures at twice its size on the page, and returns its PNG bytes. */
async function drawFilmPicture(
  context: BrowserContext,
  pictureName: keyof typeof filmPictures,
): Promise<Buffer> {
  const picture = filmPictures[pictureName];
  const drawingPage = await context.newPage();
  await drawingPage.setViewportSize({ width: 1176, height: 740 });
  const captionHtml =
    picture.caption === ""
      ? ""
      : `<div style="flex:none;height:220px;background:#fff;display:flex;align-items:center;justify-content:center;font:bold 104px/1 Arial, sans-serif;color:#000">${picture.caption}</div>`;
  await drawingPage.setContent(`<body style="margin:0;width:1176px;height:740px;display:flex;flex-direction:column">
    ${captionHtml}
    <div style="flex:1;background:${picture.background};display:flex;align-items:center;justify-content:center;font-size:360px;line-height:1;font-family:'Noto Color Emoji'">${picture.emoji}</div>
  </body>`);
  const pictureBytes = await drawingPage.screenshot({ type: "png" });
  await drawingPage.close();
  return pictureBytes;
}

/** Waits until the add-on has read every picture of the wall. */
async function waitForWallRead(page: Page): Promise<void> {
  await page.waitForFunction(
    () =>
      [...document.querySelectorAll("[data-promo]")].every(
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
for (const pictureName of Object.keys(filmPictures) as (keyof typeof filmPictures)[]) {
  memeBytesByName.set(pictureName, await drawFilmPicture(session.context, pictureName));
}
const filmHtml = readFileSync(join(addonStoreDirectory, "demo-film.html"));
const feedHtml = readFileSync(join(addonStoreDirectory, "demo-feed.html"));
const server = createServer((request, response) => {
  const memeName = /^\/pictures\/([a-z-]+)\.png$/.exec(request.url ?? "")?.[1];
  const memeBytes = memeName === undefined ? undefined : memeBytesByName.get(memeName);
  if (memeBytes !== undefined) {
    response.writeHead(200, { "content-type": "image/png" });
    response.end(memeBytes);
  } else if (request.url === "/feed" || request.url === "/film") {
    response.writeHead(200, { "content-type": "text/html; charset=utf-8" });
    response.end(request.url === "/film" ? filmHtml : feedHtml);
  } else {
    response.writeHead(404).end();
  }
});
await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
const serverAddress = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
const feedAddress = `${serverAddress}/feed`;

const plainBrowser = await chromium.launch({ channel: "chromium" });
const plainPage = await plainBrowser.newPage({ viewport: feedViewport, deviceScaleFactor: 2 });
await plainPage.goto(feedAddress);
await plainPage.waitForLoadState("load");
const memeBoxes = {
  spoiler: await boxOf(plainPage, '[data-promo="meme-spoiler"]'),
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
await plainPage.setViewportSize(filmViewport);
await plainPage.goto(`${serverAddress}/film`);
await plainPage.waitForLoadState("load");
const filmBeforeShot = kept("film-before", await plainPage.screenshot());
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
  [...document.querySelectorAll("[data-promo].pai-blur")].map((picture) =>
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
await wallPage.close();

// The videos' feed, with the invented character blocked as the person's own words.
const popupPage = await session.context.newPage();
await popupPage.goto(`chrome-extension://${session.extensionId}/popup.html`);
await popupPage.fill("#pack-entry", inventedCharacter);
await popupPage.click("#blur-words");
await popupPage.waitForFunction(
  (term) => document.querySelector("#own-terms")?.textContent?.includes(term),
  inventedCharacter,
);
await popupPage.close();
const filmPage = await session.context.newPage();
await filmPage.setViewportSize(filmViewport);
await filmPage.goto(`${serverAddress}/film`);
await waitForWallRead(filmPage);
const blurredFilmPictures = await filmPage.evaluate(() =>
  [...document.querySelectorAll("[data-promo].pai-blur")].map((picture) =>
    picture.getAttribute("data-promo"),
  ),
);
if (blurredFilmPictures.join() !== "film-spoiler") {
  throw new Error(`make_addon_promo: in the videos' feed it blurred ${blurredFilmPictures.join()}`);
}
const filmAfterShot = kept("film-after", await filmPage.screenshot());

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
  detail: "Blurs spoilers hidden in pictures. Works with Plot Armor.",
  closingLine: familyClosingLineWithRequests,
};

/** The scenes, in order; the 15-second cuts leave the first one out. */
type SceneName = "calm" | "spoiled" | "fix" | "clear" | "close";

const shortScenes = {
  spoiled: [0, 4.2],
  fix: [4.2, 7.3],
  clear: [7.3, 10],
  close: [10, 15],
} as const;
const cuts: readonly PromoCut<SceneName>[] = [
  {
    ...cutFormats.trailer,
    subtractSeconds: 14.2,
    sceneSeconds: {
      calm: [0, 5],
      spoiled: [5, 12.5],
      fix: [12.5, 19.3],
      clear: [19.3, 25],
      close: [25, 30],
    },
  },
  { ...cutFormats.wideShort, subtractSeconds: 4.9, sceneSeconds: shortScenes },
  { ...cutFormats.uprightShort, subtractSeconds: 4.9, sceneSeconds: shortScenes },
];

/** How far the feed moves from the ordinary post to the meme's, in the page's pixels. */
const feedStepPixels = 480;
/** One post's part of the feed, with the wall around it. */
const ordinaryCrop: PixelBox = { x: 0, y: 0, width: filmViewport.width, height: 500 };
const spoilerCrop: PixelBox = { ...ordinaryCrop, y: feedStepPixels };

/** Where the feed's one large window sits on a stage. */
function feedPlaceOf(crop: PixelBox, upright: boolean): ShotPlace {
  return upright
    ? { crop, left: (uprightStageSize.width - crop.width) / 2, top: 400, scale: 1 }
    : { crop, left: (1280 - crop.width) / 2, top: 178, scale: 1 };
}

/** Where the two posts of the last scene sit: beside each other, or one above the other. */
function pairPlacesOf(upright: boolean): { blurred: ShotPlace; clear: ShotPlace } {
  const scale = upright ? 0.86 : 0.87;
  const left = upright ? (uprightStageSize.width - filmViewport.width * scale) / 2 : 56;
  const top = upright ? 335 : 200;
  return {
    blurred: { crop: spoilerCrop, left, top, scale },
    clear: upright
      ? { crop: ordinaryCrop, left, top: top + 450, scale }
      : { crop: ordinaryCrop, left: 1280 - 56 - filmViewport.width * scale, top, scale },
  };
}

/** The stage of a cut: every scene and the corner icon. */
function stageHtmlOf(cut: PromoCut<SceneName>): string {
  const { upright } = cut;
  const spoiledLine =
    cut.sceneSeconds.calm === undefined ? "A meme spoils the finale." : "Then a meme spoils it.";
  const width = upright ? uprightStageSize.width : 1280;
  const height = upright ? uprightStageSize.height : 720;
  const spoilerPlace = feedPlaceOf(spoilerCrop, upright);
  const pair = pairPlacesOf(upright);
  const caption = (text: string): string =>
    `<div class="at centered caption" style="top:${upright ? 190 : 72}px">${text}</div>`;
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><style>
  ${familyFontFaceCss(repositoryRoot)}
  ${familyStageCss(width, height)}
  .reaction { display: flex; align-items: center; gap: 16px; opacity: 0; }
  .reaction i { width: 64px; height: 64px; border-radius: 50%; background: ${navy}; color: #fff;
    font: 700 20px/64px "Family Inter", sans-serif; text-align: center; }
  .reaction b { background: #fff; border-radius: 18px; padding: 16px 26px; font-size: 38px;
    box-shadow: 0 16px 40px rgba(40, 36, 28, .24); }
</style></head><body>
  ${cornerIconHtml(brand)}

  <div class="scene" id="calm">
    ${caption("You haven\u2019t seen the finale yet.")}
    ${shotWindowHtml("calm-feed", filmBeforeShot, feedPlaceOf(ordinaryCrop, upright))}
  </div>

  <div class="scene" id="spoiled">
    ${caption(spoiledLine)}
    ${shotWindowHtml("spoiled-feed", filmBeforeShot, spoilerPlace)}
    <div class="at reaction" id="spoiled-reaction" style="left:${spoilerPlace.left + (upright ? 400 : 500)}px;top:${spoilerPlace.top + (upright ? 450 : 410)}px">
      <i>You</i><b>Oh no!</b>
    </div>
  </div>

  <div class="scene" id="fix">
    ${caption(upright ? "Plot Armor Images<br>blurs it." : "Plot Armor Images blurs it.")}
    ${shotWindowHtml("fix-before", filmBeforeShot, spoilerPlace)}
    ${shotWindowHtml("fix-after", filmAfterShot, spoilerPlace, "opacity:0")}
    ${subtractStrokeHtml("fix-stroke", brand, stageBoxOf(spoilerPlace))}
  </div>

  <div class="scene" id="clear">
    ${caption(upright ? "Other pictures<br>stay clear." : "Other pictures stay clear.")}
    ${shotWindowHtml("clear-blurred", filmAfterShot, pair.blurred)}
    ${shotWindowHtml("clear-other", filmAfterShot, pair.clear, "opacity:0")}
  </div>

  ${endCardHtml(brand, upright)}
  <div class="at" style="left:0;right:0;bottom:0;height:10px;background:${navy};z-index:20"></div>
</body></html>`;
}

/** The feed moving once inside its window, from a height on the page, until it rests. */
function feedMoved(
  selector: string,
  startSeconds: number,
  endSeconds: number,
  fromPixels: number,
): StageAnimation {
  return {
    selector: `${selector}-picture`,
    keyframes: [
      { at: startSeconds, transform: `translateY(${fromPixels}px)`, easing: easings.glide },
      { at: endSeconds, transform: "translateY(0)" },
    ],
  };
}

/** Every animation of a cut: one thing moves at a time, then rests while it is read. */
function animationsOf(cut: PromoCut<SceneName>): StageAnimation[] {
  const { calm, spoiled, fix, clear, close } = cut.sceneSeconds;
  const animations: StageAnimation[] = [cornerIconShown(close?.[0] ?? cut.totalSeconds)];
  for (const [sceneName, span] of Object.entries(cut.sceneSeconds)) {
    animations.push(shownPlainly(`#${sceneName}`, span[0], span[1], cut.totalSeconds));
  }
  if (calm !== undefined) {
    // The feed comes to rest on the ordinary picture, as if just scrolled to.
    animations.push(feedMoved("#calm-feed", 0.1, 0.9, 160));
  }
  if (spoiled !== undefined) {
    const movesSeconds = spoiled[0] + (calm === undefined ? 0 : 0.4);
    animations.push(
      feedMoved("#spoiled-feed", movesSeconds, movesSeconds + 0.8, feedStepPixels),
      poppedIn("#spoiled-reaction", spoiled[1] - (calm === undefined ? 1.6 : 3)),
    );
  }
  if (fix !== undefined) {
    animations.push(
      ...subtractAnimations("fix-stroke", cut.subtractSeconds, ["#fix-before"]),
      flownIn("#fix-after", cut.subtractSeconds + 0.6, "translateY(-60px)"),
    );
  }
  if (clear !== undefined) {
    animations.push(poppedIn("#clear-other", clear[0] + (calm === undefined ? 0.3 : 1)));
  }
  if (close !== undefined) animations.push(...endCardAnimations(close[0], brand.detail !== null));
  return animations;
}

await Promise.all(
  cuts.map(async (cut) => {
    const filming: Filming = {
      stageHtml: stageHtmlOf(cut),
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
