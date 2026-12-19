/**
 * Makes Plot Armor Images' promo set into store/addon/, to the family's promo plan: one idea,
 * *spoilers hide in memes, and this reads them*, opened on the viewer's problem, with the family's
 * brand codes (the icon in the corner from the first frame, the blade that cuts the problem in two,
 * the shared end card):
 *
 * - `promo-trailer.mp4`: 40 seconds, 1920x1080, with music (scripts/family_music.ts): a meme wall
 *   where one picture spells out a spoiler that a text blocker cannot read; the blade cuts the
 *   wall and the same wall with the add-on flies in, the spoiler blurred; the hover card says why
 *   and a click shows it; the memes that name nothing stay clear; read on the device; the end card.
 * - `promo-video.mp4`: 15 seconds, 1280x720: the problem, the fix, the end card.
 * - `promo-short.mp4`: the same 15 seconds upright, 1080x1920, on the spoiler's own post.
 * - Four 1280x800 screenshots, the 440x280 tile and the 1400x560 marquee, in the family's frames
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
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { join } from "node:path";
import { type BrowserContext, chromium, type Page } from "@playwright/test";
import buildTestExtension, { testExtensionIdOf } from "../tests/support/build-test-extension.ts";
import {
  addPacksThroughPopup,
  launchExtensionSession,
} from "../tests/support/extension-session.ts";
import { beatSeconds, type MusicPlan, promoMusicWav } from "./family_music.ts";
import {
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
  shownOnCut,
  slammedIn,
  stills,
  subtractAnimations,
  subtractStrokeHtml,
  uprightStageSize,
} from "./family_stage.ts";
import {
  beforeAfterPictures,
  cardPicture,
  croppedPicture,
  type FamilyMember,
  familyFontFaceCss,
  marqueeTilePage,
  marqueeTileSizeInPixels,
  pictureAreaHeightInPixels,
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

/** A PNG or SVG as a data address. */
function dataAddressOf(bytes: Buffer, mimeType = "image/png"): string {
  return `data:${mimeType};base64,${bytes.toString("base64")}`;
}

/** Keeps a page shot, and saves it beside the stills when --stills asks for them. */
function kept(name: string, shot: Buffer): Buffer {
  if (stillsDirectory !== undefined) {
    mkdirSync(stillsDirectory, { recursive: true });
    writeFileSync(join(stillsDirectory, `shot-${name}.png`), shot);
  }
  return shot;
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
async function boxOf(page: Page, selector: string) {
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
await addonPopupPage.setViewportSize({ width: 360, height: 560 });
await addonPopupPage.goto(`chrome-extension://${testExtensionIdOf("image-addon")}/popup.html`);
await addonPopupPage.waitForTimeout(600);
const addonPopupShot = kept(
  "addon-popup",
  await addonPopupPage.screenshot({ clip: { x: 0, y: 0, width: 360, height: 395 } }),
);
server.close();
await session.context.close();

// ---------------------------------------------------------------------------------------------
// The videos.

const brand: FamilyBrand = {
  name: "Plot Armor Images",
  iconAddress: dataAddressOf(readFileSync(join(addonStoreDirectory, "icon-512.png"))),
  deepAccent: navy,
  brightAccent: amber,
  tagline: "Stay unspoiled. Even in memes.",
  detail: "Works with Plot Armor.",
};

/** The scenes, in order; a cut plays some of them. */
const sceneNames = ["problem", "fix", "why", "clear", "privacy", "close"] as const;
type SceneName = (typeof sceneNames)[number];

/** A cut: when each scene starts and ends, its stage, its scale and its file. */
interface Cut {
  readonly fileName: string;
  readonly totalSeconds: number;
  readonly upright: boolean;
  readonly scale: number;
  readonly sceneSeconds: Partial<Record<SceneName, readonly [number, number]>>;
}

const trailerCut: Cut = {
  fileName: "promo-trailer.mp4",
  totalSeconds: 40,
  upright: false,
  scale: 1.5,
  sceneSeconds: {
    problem: [0, 8],
    fix: [8, 15],
    why: [15, 22],
    clear: [22, 28],
    privacy: [28, 33],
    close: [33, 40],
  },
};
/** The 15-second cuts: the problem, the fix, the end card. */
const shortScenes = { problem: [0, 5], fix: [5, 10], close: [10, 15] } as const;
const shortCut: Cut = {
  fileName: "promo-video.mp4",
  totalSeconds: 15,
  upright: false,
  scale: 1,
  sceneSeconds: shortScenes,
};
const uprightCut: Cut = {
  fileName: "promo-short.mp4",
  totalSeconds: 15,
  upright: true,
  scale: 1.5,
  sceneSeconds: shortScenes,
};

/** Moments, in seconds from a scene's start in the trailer; shorter cuts keep the proportions. */
const problemMoments = { ring: 1.4, cannot: 3.6 } as const;
/** The answer lands with the new wall, on the frame the blade's work ends. */
const fixMoments = { subtract: 0.5, blurs: 3.6 } as const;
const whyMoments = { pointerShown: 0.6, hover: 1.6, click: 4.0 } as const;

/** Where a shot sits on the stage: the part of it shown (CSS pixels), its corner and its scale. */
interface ShotPlace {
  readonly crop: {
    readonly x: number;
    readonly y: number;
    readonly width: number;
    readonly height: number;
  };
  readonly left: number;
  readonly top: number;
  readonly scale: number;
}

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

/** A point of the page, on the stage. */
function onStage(point: { x: number; y: number }, place: ShotPlace): { x: number; y: number } {
  return {
    x: place.left + (point.x - place.crop.x) * place.scale,
    y: place.top + (point.y - place.crop.y) * place.scale,
  };
}

/** A shot of the page, cropped and scaled to its place, in a window with rounded corners. */
function shotWindowHtml(id: string, shot: Buffer, place: ShotPlace, extraClass = ""): string {
  return `<div class="at window ${extraClass}" id="${id}" style="left:${place.left}px;top:${place.top}px;
    width:${place.crop.width * place.scale}px;height:${place.crop.height * place.scale}px">
    <img alt="" src="${dataAddressOf(shot)}" style="position:absolute;left:${-place.crop.x * place.scale}px;
      top:${-place.crop.y * place.scale}px;width:${feedViewport.width * place.scale}px"></div>`;
}

/** A ring around one meme, on the stage. */
function ringHtml(
  id: string,
  memeBox: { x: number; y: number; width: number; height: number },
  place: ShotPlace,
  color: string,
): string {
  const corner = onStage(memeBox, place);
  return `<div class="at ring" id="${id}" style="left:${corner.x - 10}px;top:${corner.y - 10}px;
    width:${memeBox.width * place.scale + 20}px;height:${memeBox.height * place.scale + 20}px;border-color:${color}"></div>`;
}

/** The stage of a cut: every scene, the corner icon, the pointer. */
function stageHtmlOf(upright: boolean): string {
  const width = upright ? uprightStageSize.width : 1280;
  const height = upright ? uprightStageSize.height : 720;
  const place = upright ? uprightPlace : widePlace;
  const captionTop = upright ? 150 : 84;
  const captionSize = upright ? 62 : 54;
  const caption = (id: string, text: string): string =>
    `<div class="at centered caption" id="${id}" style="top:${captionTop}px;opacity:0">${text}</div>`;
  const windowBox = {
    left: place.left,
    top: place.top,
    width: place.crop.width * place.scale,
    height: place.crop.height * place.scale,
  };
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><style>
  ${familyFontFaceCss(repositoryRoot)}
  ${familyStageCss(width, height)}
  .caption { font-size: ${captionSize}px; font-weight: 800; letter-spacing: -0.025em; line-height: 1.08; padding: 0 48px; }
  .window { border-radius: 16px; overflow: hidden; background: #eef1f5; box-shadow: 0 24px 60px rgba(29, 42, 68, .25); }
  .ring { border: 6px solid ${amber}; border-radius: 16px; opacity: 0; box-shadow: 0 0 0 8px rgba(230, 165, 74, .35); z-index: 5; }
  .pointer { position: absolute; left: 0; top: 0; opacity: 0; z-index: 10; }
  .pointer svg { display: block; filter: drop-shadow(0 3px 4px rgba(0,0,0,.35)); }
  .privacy-line { font-size: 72px; font-weight: 800; letter-spacing: -0.03em; line-height: 1.25; color: #f5f1e8; opacity: 0; }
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
    ${caption("fix-blurs", "It blurs the ones that spoil your show.")}
    ${shotWindowHtml("fix-before", wallBeforeShot, place)}
    ${shotWindowHtml("fix-after", wallAfterShot, place)}
    ${subtractStrokeHtml("fix-stroke", brand, windowBox)}
  </div>

  ${
    upright
      ? ""
      : `<div class="scene" id="why">
    ${caption("why-hover", "Hover to see why.")}
    ${caption("why-click", "Click to show it.")}
    ${shotWindowHtml("why-wall", wallAfterShot, place)}
    ${shotWindowHtml("why-hovered", wallHoverShot, place)}
    ${shotWindowHtml("why-revealed", wallRevealedShot, place)}
  </div>

  <div class="scene" id="clear">
    ${caption("clear-caption", "Memes that spoil nothing stay clear.")}
    ${shotWindowHtml("clear-wall", wallAfterShot, place)}
    ${ringHtml("clear-ring-pizza", memeBoxes.pizza, place, "#3f8f6b")}
    ${ringHtml("clear-ring-coffee", memeBoxes.coffee, place, "#3f8f6b")}
  </div>

  <div class="scene" id="privacy" style="background:${navy};display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center">
    <div class="privacy-line" id="privacy-1">Read on your computer.</div>
    <div class="privacy-line" id="privacy-2">No upload.</div>
    <div class="privacy-line" id="privacy-3">No server.</div>
    <div class="privacy-line" id="privacy-4" style="color:${amber}">No catch.</div>
  </div>`
  }

  ${endCardHtml(brand, upright)}

  <div class="pointer" id="pointer"><div id="pointer-press">${pointerSvg}</div></div>
  <div class="at" style="left:0;right:0;bottom:0;height:10px;background:${navy};z-index:20"></div>
</body></html>`;
}

/** Every animation of a cut. */
function animationsOf(cut: Cut): StageAnimation[] {
  const place = cut.upright ? uprightPlace : widePlace;
  const animations: StageAnimation[] = [];
  const pointerStops: PointerStop[] = [{ at: 0, x: 1300, y: 760, shown: false }];
  const pointerPressSeconds: number[] = [];
  const closeStart = cut.sceneSeconds.close?.[0] ?? cut.totalSeconds;
  animations.push(cornerIconShown(closeStart));
  for (const sceneName of sceneNames) {
    const sceneTimes = cut.sceneSeconds[sceneName];
    if (sceneTimes === undefined) continue;
    const [startSeconds, endSeconds] = sceneTimes;
    const trailerTimes = trailerCut.sceneSeconds[sceneName] ?? sceneTimes;
    const pace = (endSeconds - startSeconds) / (trailerTimes[1] - trailerTimes[0]);
    const at = (trailerOffsetSeconds: number): number => startSeconds + trailerOffsetSeconds * pace;
    animations.push(sceneShown(`#${sceneName}`, startSeconds, endSeconds, cut.totalSeconds));
    if (sceneName === "problem") {
      animations.push(
        shownBetween("#problem-hide", at(0), at(problemMoments.cannot), 0.001),
        shownBetween("#problem-cannot", at(problemMoments.cannot), endSeconds + 1),
        shownOnCut("#problem-wall", at(0)),
        poppedIn("#problem-ring", at(problemMoments.ring), "scale(1.3)"),
      );
    }
    if (sceneName === "fix") {
      const subtractAt = at(fixMoments.subtract);
      animations.push(
        ...subtractAnimations("fix-stroke", subtractAt, ["#fix-before"]),
        flownIn(
          "#fix-after",
          subtractAt + 0.6,
          "translate(30px, -120px) scale(1.08) rotate(-3deg)",
        ),
        cut.totalSeconds === trailerCut.totalSeconds
          ? shownBetween("#fix-can", subtractAt + 0.6, at(fixMoments.blurs))
          : slammedIn("#fix-can", subtractAt + 0.6),
      );
      if (cut.totalSeconds === trailerCut.totalSeconds) {
        animations.push(shownBetween("#fix-blurs", at(fixMoments.blurs), endSeconds + 1));
      }
    }
    if (sceneName === "why") {
      const hoverOnStage = onStage(hoverPoint, place);
      animations.push(
        shownBetween("#why-hover", at(0), at(whyMoments.click), 0.001),
        shownBetween("#why-click", at(whyMoments.click), endSeconds + 1),
        shownBetween("#why-hovered", at(whyMoments.hover), at(whyMoments.click) + 0.2, 0.12),
        shownBetween("#why-revealed", at(whyMoments.click), endSeconds + 1, 0.2),
      );
      pointerStops.push(
        {
          at: at(whyMoments.pointerShown),
          x: hoverOnStage.x + 220,
          y: hoverOnStage.y + 200,
          shown: false,
        },
        {
          at: at(whyMoments.pointerShown) + 0.1,
          x: hoverOnStage.x + 220,
          y: hoverOnStage.y + 200,
          shown: true,
        },
        { at: at(whyMoments.hover) - 0.1, x: hoverOnStage.x, y: hoverOnStage.y, shown: true },
        { at: at(whyMoments.click) + 0.6, x: hoverOnStage.x, y: hoverOnStage.y, shown: true },
        { at: at(whyMoments.click) + 0.7, x: hoverOnStage.x, y: hoverOnStage.y, shown: false },
      );
      pointerPressSeconds.push(at(whyMoments.click));
    }
    if (sceneName === "clear") {
      animations.push(
        shownOnCut("#clear-caption", at(0)),
        poppedIn("#clear-ring-pizza", at(1.2), "scale(1.3)"),
        poppedIn("#clear-ring-coffee", at(1.6), "scale(1.3)"),
      );
    }
    if (sceneName === "privacy") {
      for (const lineIndex of [1, 2, 3, 4]) {
        // The first line is there on the cut; the rest follow it, one a beat and a half.
        const lineAt = at((lineIndex - 1) * 0.75);
        animations.push(
          lineIndex === 1
            ? shownOnCut("#privacy-1", lineAt)
            : lineIndex === 4
              ? slammedIn(`#privacy-${lineIndex}`, lineAt)
              : poppedIn(`#privacy-${lineIndex}`, lineAt),
        );
      }
    }
    if (sceneName === "close") {
      animations.push(...endCardAnimations(startSeconds, brand.detail !== null));
    }
  }
  animations.push(pointerPath("#pointer", pointerStops));
  if (pointerPressSeconds.length > 0) {
    animations.push(pointerPresses("#pointer-press", pointerPressSeconds));
  }
  return animations;
}

/** The music: A minor under the problem, C major from the fix, the family's sting on the blade. */
function musicPlanOf(cut: Cut): MusicPlan {
  const fix = cut.sceneSeconds.fix ?? [0, 0];
  const close = cut.sceneSeconds.close ?? [cut.totalSeconds, cut.totalSeconds];
  const trailerFix = trailerCut.sceneSeconds.fix ?? [0, 1];
  const pace = (fix[1] - fix[0]) / (trailerFix[1] - trailerFix[0]);
  const subtractAt = fix[0] + fixMoments.subtract * pace;
  return {
    totalSeconds: cut.totalSeconds,
    problemSeconds: 0,
    fixSeconds: Math.ceil((subtractAt + 0.6) / beatSeconds) * beatSeconds,
    closeSeconds: close[0],
    subtractSeconds: subtractAt,
    problemChords: [
      [57, 60, 64],
      [53, 57, 60],
      [55, 59, 62],
      [52, 56, 59],
    ],
    grooveChords: [
      [60, 64, 67],
      [57, 60, 64],
      [53, 57, 60],
      [55, 59, 62],
    ],
    closingChord: [60, 64, 67],
  };
}

/** Saves two stills of every scene of a cut. */
async function saveStills(cut: Cut, filming: Filming, directory: string): Promise<void> {
  const moments = sceneNames.flatMap((sceneName) => {
    const sceneTimes = cut.sceneSeconds[sceneName];
    if (sceneTimes === undefined) return [];
    const [startSeconds, endSeconds] = sceneTimes;
    return [
      { name: `${sceneName}-a`, seconds: startSeconds + (endSeconds - startSeconds) * 0.3 },
      { name: `${sceneName}-b`, seconds: endSeconds - 0.3 },
    ];
  });
  const pictures = await stills(
    filming,
    moments.map((moment) => moment.seconds),
  );
  pictures.forEach((picture, pictureIndex) => {
    const moment = moments[pictureIndex];
    if (moment !== undefined)
      writeFileSync(join(directory, `${cut.fileName}-${moment.name}.png`), picture);
  });
}

for (const cut of [trailerCut, shortCut, uprightCut]) {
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
    continue;
  }
  await film(filming);
  console.log(`store/addon/${cut.fileName}`);
}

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
    cardPicture(dataAddressOf(wallAfterShot), 1120, pictureAreaHeightInPixels.headlineOnly),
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
      dataAddressOf(postBeforeShot),
      dataAddressOf(postAfterShot),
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
      dataAddressOf(wallHoverShot),
      feedViewport.width,
      { x: 0, y: 60, width: feedViewport.width, height: 410 },
      1.1,
    ),
  ),
);
await writeFrame(
  "screenshot-4-privacy.png",
  screenshotSizeInPixels,
  screenshotPage(
    fontFaceCss,
    "Read on your computer. Never uploaded.",
    "It blurs for the titles you block in Plot Armor.",
    cardPicture(dataAddressOf(addonPopupShot), 560, pictureAreaHeightInPixels.withSubline),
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
  marqueeTilePage(fontFaceCss, member, cardPicture(dataAddressOf(postAfterShot), 700, 440)),
);
await framingBrowser.close();
console.log(`make_addon_promo: store images in ${framesDirectory}`);
