/**
 * Films Plot Armor's promo videos into store/, to the family's promo plan (the brand guide's "Promo
 * videos"), on the family's stage (scripts/family_stage.ts): one idea, *Stay online. Stay
 * unspoiled.*, opened on the viewer's own problem, with the family's brand codes (the icon in the
 * corner from the first frame, the blade that cuts the problem in two, the shared end card):
 *
 * - `promo-trailer.mp4`: 30 seconds, 1920x1080, with music, for the listing's YouTube video: a post
 *   being typed that ends on a character's name; the blade cuts it, and the same post flies in with
 *   the extension, blurred; a forum with its spoilers blurred; a show typed and added; the trending
 *   list; the hover card and a reveal; the end card.
 * - `promo-video.mp4`: 15 seconds, 1280x720, for X and LinkedIn: the post, the blade, the end card.
 * - `promo-short.mp4`: the same 15 seconds upright, 1080x1920, for Shorts, Reels and TikTok.
 *
 * Every shot of the extension is the real one, the test build of this repository
 * (tests/support/build-test-extension.ts, the release's code with the test signing key) on invented
 * pages (store/demo-post.html, store/demo-page.html). The trending list shows real titles by name
 * only, from a daily file signed here. Every frame is set from the clock, so each run shows the
 * same moments:
 *
 *     node scripts/make_promo_trailer.ts [--stills <directory>]
 *
 * --stills saves the page shots and two stills of every scene of every cut, and encodes nothing.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { chromium, type Page } from "@playwright/test";
import { signDailyPayload } from "../pipeline/sign.ts";
import buildTestExtension from "../tests/support/build-test-extension.ts";
import {
  addPacksThroughPopup,
  downloadDailyFile,
  launchExtensionSession,
} from "../tests/support/extension-session.ts";
import { waitForSettledPage } from "../tests/support/page-marks.ts";
import { promoMusicWav } from "./family_music.ts";
import {
  cameraMovedIn,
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
  pointerPath,
  pointerPresses,
  pointerSvg,
  poppedIn,
  type StageAnimation,
  sceneShown,
  shownBetween,
  shownOnCut,
  slammedIn,
  stageSize,
  subtractAnimations,
  subtractStrokeHtml,
  uprightStageSize,
} from "./family_stage.ts";
import {
  cutFormats,
  hookText,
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
  typingSchedule,
} from "./promo_cuts.ts";
import { familyClosingLineWithRequests, familyFontFaceCss } from "./store_frames.ts";

// Lets context.route answer the service worker's daily download, as playwright.config.ts does.
process.env.PW_EXPERIMENTAL_SERVICE_WORKER_NETWORK_EVENTS = "1";
const repositoryRoot = join(import.meta.dirname, "..");
const stillsArgumentIndex = process.argv.indexOf("--stills");
const stillsDirectory =
  stillsArgumentIndex >= 0 ? process.argv[stillsArgumentIndex + 1] : undefined;

/** Plot Armor's navy, and its amber, which marks and the blade use but text never does. */
const navy = "#1d2a44";
const amber = "#e6a54a";

/** The scenes, in order; the short cuts play the first, the second and the last. */
type SceneName = "hook" | "fix" | "feed" | "block" | "trending" | "control" | "close";

const shortScenes = { hook: [0, 4], fix: [4, 10], close: [10, 15] } as const;
const cuts: readonly PromoCut<SceneName>[] = [
  {
    ...cutFormats.trailer,
    subtractSeconds: 5.5,
    sceneSeconds: {
      hook: [0, 5],
      fix: [5, 9.5],
      feed: [9.5, 13],
      block: [13, 16.5],
      trending: [16.5, 19],
      control: [19, 25],
      close: [25, 30],
    },
  },
  { ...cutFormats.wideShort, subtractSeconds: 4.5, sceneSeconds: shortScenes },
  { ...cutFormats.uprightShort, subtractSeconds: 4.5, sceneSeconds: shortScenes },
];

/**
 * Four titles of the extension's own daily list of 2026-12-16 (plot-armor-site/daily.json), by
 * name only, with three names from each one's real pack. No poster, still or logo appears.
 */
const trendingShows = [
  {
    title: "Avengers: Doomsday",
    genre: "film",
    wikidataId: "Q113244839",
    characters: ["Bucky Barnes", "Kate Bishop", "Johnny Storm"],
  },
  {
    title: "Dune: Part Three",
    genre: "film",
    wikidataId: "Q124714245",
    characters: ["Paul Atreides", "Alia Atreides", "Leto II Atreides"],
  },
  {
    title: "Spider-Man: Brand New Day",
    genre: "film",
    wikidataId: "Q113244935",
    characters: ["May Parker", "Ned Leeds", "Michelle Jones"],
  },
  {
    title: "The Gilded Age",
    genre: "tv",
    wikidataId: "Q48816554",
    characters: ["Carrie Astor Wilson", "Stanford White", "Clara Barton"],
  },
] as const;

/** Returns a title's pack id: its words in lower case, joined by hyphens. */
function packIdOf(title: string): string {
  return title.toLowerCase().replace(/[^a-z0-9]+/g, "-");
}

/** Signs a daily file that offers the trending titles, with the test key the golden pages use. */
async function signedTrendingFile(): Promise<string> {
  const { purpose: _purpose, ...testPrivateKey } = JSON.parse(
    readFileSync(join(repositoryRoot, "tests/fixtures/test-signing-private-key.json"), "utf8"),
  ) as JsonWebKey & { purpose?: string };
  return signDailyPayload(
    {
      format_version: 2,
      sequence: 20261216,
      for_date: "2026-12-16",
      trending: trendingShows.map((show) => ({
        title: show.title,
        genre: show.genre,
        pack: packIdOf(show.title),
        wikidata_id: show.wikidataId,
      })),
      packs: trendingShows.map((show) => ({
        schema_version: 1,
        id: packIdOf(show.title),
        title: show.title,
        wikidata_id: show.wikidataId,
        quality: "auto",
        aliases: [show.title],
        triggers: [show.title],
        strong: [...show.characters],
        weak: [],
        require_context_for: [],
        exclude_phrases: [],
        first_appearance: { [show.characters[0]]: "S1E1" },
        credit: "Wikidata (CC0)",
      })),
    },
    testPrivateKey,
  );
}

/** Returns an element's box, in CSS pixels, or fails. */
async function boxOf(page: Page, selector: string): Promise<PixelBox> {
  const box = await page.locator(selector).first().boundingBox();
  if (box === null) throw new Error(`make_promo_trailer: ${selector} is not on the page`);
  return box;
}

/** Takes a shot of a page, kept beside the stills when --stills asks for them. */
async function shotOf(page: Page, name: string): Promise<Buffer> {
  return keptShot(name, await page.screenshot(), stillsDirectory);
}

/** Writes the hook's post as far as a character. */
async function typePost(page: Page, characterCount: number): Promise<void> {
  await page.evaluate(
    (text) => {
      const postText = document.querySelector("#post-text");
      if (postText !== null) postText.textContent = text;
    },
    hookText.slice(0, characterCount),
  );
}

// ---------------------------------------------------------------------------------------------
// The shots, each page at twice its CSS pixels.

/** The post's window sizes: as wide as it was drawn, and narrow for the upright short. */
const postViewports = {
  wide: { width: 980, height: 420 },
  upright: { width: 640, height: 460 },
} as const;
type PostWidth = keyof typeof postViewports;
const postHtml = readFileSync(join(repositoryRoot, "store/demo-post.html"), "utf8").replace(
  // The shots stand on the stage's own cream, so the post's window shows no edge of its own.
  "background: transparent",
  "background: #f5f1e8",
);
const forumHtml = readFileSync(join(repositoryRoot, "store/demo-page.html"), "utf8");
const forumViewport = { width: 700, height: 640 } as const;

/** The post typed a character at a time, as it reads without the extension. */
async function typedPostShots(page: Page, postWidth: PostWidth): Promise<Buffer[]> {
  await page.setViewportSize(postViewports[postWidth]);
  await page.setContent(postHtml);
  const shots: Buffer[] = [];
  for (let characterCount = 0; characterCount <= hookText.length; characterCount += 1) {
    await typePost(page, characterCount);
    shots.push(await page.screenshot());
  }
  keptShot(`post-${postWidth}-typed`, shots.at(-1) ?? Buffer.alloc(0), stillsDirectory);
  return shots;
}
const plainBrowser = await chromium.launch({ channel: "chromium" });
const plainPage = await plainBrowser.newPage({ deviceScaleFactor: 2 });
const typedShots: Record<PostWidth, Buffer[]> = {
  wide: await typedPostShots(plainPage, "wide"),
  upright: await typedPostShots(plainPage, "upright"),
};
await plainBrowser.close();

buildTestExtension();
const session = await launchExtensionSession({ deviceScaleFactor: 2 });
for (const [address, body] of [
  ["https://social.plot-armor.test/**", postHtml],
  ["https://forum.plot-armor.test/**", forumHtml],
] as const) {
  await session.context.route(address, (route) =>
    route.fulfill({ status: 200, contentType: "text/html; charset=utf-8", body }),
  );
}
await downloadDailyFile(session, await signedTrendingFile());
const topTrendingButton = `#trending-add-${packIdOf(trendingShows[0].title)}`;

// Blocking a show: the popup as it opens, "HotD" typed, and added.
const popupPage = await session.context.newPage();
await popupPage.setViewportSize({ width: 360, height: 900 });
await popupPage.goto(`chrome-extension://${session.extensionId}/popup.html`);
await popupPage.waitForSelector(topTrendingButton);
await popupPage.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
const popupEmptyShot = await shotOf(popupPage, "popup-empty");
const trendingHeadingBox = await boxOf(popupPage, "#trending-heading");
const trendingListBox = await boxOf(popupPage, "#trending");
const trendingButtonBox = await boxOf(popupPage, topTrendingButton);
await popupPage.fill("#pack-entry", "HotD");
await popupPage.waitForFunction(() =>
  /\d+ terms/.test(document.querySelector("#pack-resolution")?.textContent ?? ""),
);
const popupTypedShot = await shotOf(popupPage, "popup-typed");
const addButtonBox = await boxOf(popupPage, "#add-pack");
const entryLabelBox = await boxOf(popupPage, 'label[for="pack-entry"]');
await popupPage.click("#add-pack");
await popupPage.waitForSelector("#remove-house-of-the-dragon");
await popupPage.mouse.move(350, 890);
await popupPage.waitForTimeout(300);
const popupAddedShot = await shotOf(popupPage, "popup-added");
const blockedCardBox = await boxOf(popupPage, "#blocked-packs > li");
await popupPage.close();
await addPacksThroughPopup(session, [
  {
    popupEntry: "GoT",
    expectedTitle: "Game of Thrones",
    expectedPackId: "game-of-thrones",
  },
]);

/** The finished post with the extension on: blurred, or the run fails. */
async function blurredPostShot(postWidth: PostWidth): Promise<Buffer> {
  const page = await session.context.newPage();
  await page.setViewportSize(postViewports[postWidth]);
  await page.goto("https://social.plot-armor.test/finale_fan");
  await typePost(page, hookText.length);
  await page.waitForSelector(".sg-blur");
  await waitForSettledPage(page);
  const shot = await shotOf(page, `post-${postWidth}-blurred`);
  await page.close();
  return shot;
}
const blurredPostShots: Record<PostWidth, Buffer> = {
  wide: await blurredPostShot("wide"),
  upright: await blurredPostShot("upright"),
};

// The forum with Game of Thrones blocked: blurred, one post hovered, then shown.
const forumPage = await session.context.newPage();
await forumPage.setViewportSize(forumViewport);
await forumPage.goto("https://forum.plot-armor.test/weekend-tv-talk");
await forumPage.waitForSelector(".sg-blur");
await waitForSettledPage(forumPage);
const forumShot = await shotOf(forumPage, "forum");
const spoilerSelector = '[data-eval-label="spoiler-post"]';
const lastPostBox = await boxOf(forumPage, "article:last-of-type");
const spoilerPostBox = await boxOf(forumPage, spoilerSelector);
const blurredBox = await boxOf(
  forumPage,
  `${spoilerSelector}.sg-blur, ${spoilerSelector} .sg-blur`,
);
/** Where the pointer rests on the blurred post, and then on the hover card's "Show" button. */
const hoverPoint = {
  x: blurredBox.x + blurredBox.width * 0.4,
  y: blurredBox.y + blurredBox.height / 2,
};
// The card's "Show" button: the left half of its lower row (src/content/hover.ts).
const showPoint = { x: blurredBox.x + 65, y: blurredBox.y + 28 + 17 };
await forumPage.mouse.move(hoverPoint.x, hoverPoint.y);
await forumPage.waitForTimeout(600);
const forumHoverShot = await shotOf(forumPage, "forum-hover");
await forumPage.mouse.click(showPoint.x, showPoint.y);
await forumPage.mouse.move(690, 630);
await forumPage.waitForTimeout(400);
if (!(await forumPage.locator(spoilerSelector).innerHTML()).includes("sg-revealed")) {
  throw new Error("make_promo_trailer: the click on Show did not show the post");
}
const forumShownShot = await shotOf(forumPage, "forum-shown");
await session.context.close();

// ---------------------------------------------------------------------------------------------
// The stage.

const brand: FamilyBrand = {
  name: "Plot Armor",
  iconAddress: pngAddress(readFileSync(join(repositoryRoot, "store/images/icon-512.png"))),
  deepAccent: navy,
  brightAccent: amber,
  tagline: "Stay online. Stay unspoiled.",
  detail: null,
  closingLine: familyClosingLineWithRequests,
};

/** Where the post sits: its whole window, below the caption. */
const postPlaces: Record<PostWidth, ShotPlace> = {
  wide: {
    crop: { x: 0, y: 0, ...postViewports.wide },
    left: (stageSize.width - postViewports.wide.width * 1.12) / 2,
    top: 196,
    scale: 1.12,
  },
  upright: {
    crop: { x: 0, y: 0, ...postViewports.upright },
    left: (uprightStageSize.width - postViewports.upright.width * 1.05) / 2,
    top: 480,
    scale: 1.05,
  },
};
/** The forum's window: as wide as its text, with the page moving up behind it. */
const forumPlace: ShotPlace = {
  crop: { x: 0, y: 0, width: forumViewport.width, height: 300 },
  left: (stageSize.width - forumViewport.width * 1.6) / 2,
  top: 188,
  scale: 1.6,
};
/** The control scene's window: the spoiler's post, close enough to read its hover card. */
const controlPlace: ShotPlace = {
  crop: { x: 0, y: spoilerPostBox.y - 10, width: forumViewport.width, height: 236 },
  left: (stageSize.width - forumViewport.width * 1.7) / 2,
  top: 210,
  scale: 1.7,
};
/** The scale of the popup's windows: large enough to read its small print, beside the caption. */
const popupScale = 1.95;
/** Returns the place of a part of the popup, on the right, centred, that starts and ends at a height. */
function popupPlaceOf(top: number, bottom: number): ShotPlace {
  const height = Math.min(bottom - top, 640 / popupScale);
  return {
    crop: { x: 0, y: top, width: 360, height },
    left: stageSize.width - 60 - 360 * popupScale,
    top: (stageSize.height - height * popupScale) / 2,
    scale: popupScale,
  };
}
/** The popup from the field a show is typed in to the title just blocked. */
const popupPlace = popupPlaceOf(entryLabelBox.y - 8, blockedCardBox.y + blockedCardBox.height + 14);
/** The trending list. */
const trendingPlace = popupPlaceOf(
  trendingHeadingBox.y - 12,
  trendingListBox.y + trendingListBox.height + 12,
);

/** The stage of a cut: its scenes, the corner icon, the pointer and the accent bar. */
function stageHtmlOf(isUpright: boolean): string {
  const stage = isUpright ? uprightStageSize : stageSize;
  const postWidth: PostWidth = isUpright ? "upright" : "wide";
  const postPlace = postPlaces[postWidth];
  const captionTop = isUpright ? 300 : 84;
  const caption = (id: string, text: string): string =>
    `<div class="at centered caption" id="${id}" style="top:${captionTop}px;opacity:0">${text}</div>`;
  const lastTypedShot = typedShots[postWidth].at(-1) ?? Buffer.alloc(0);
  const trailerOnlyScenes = `
  <div class="scene" id="feed">
    ${caption("feed-caption", "Your feed, minus the heartbreak.")}
    ${shotWindowHtml("feed-forum", forumShot, forumPlace)}
  </div>
  <div class="scene" id="block">
    <div class="at" style="left:70px;top:200px;width:${popupPlace.left - 100}px">
      <div class="caption" id="block-caption" style="padding:0;opacity:0">Type a show. That’s it.</div>
      <div class="sub pop" id="block-sub" style="padding:0;margin-top:24px">Its characters, places and twists blur on every page.</div>
    </div>
    ${shotWindowHtml("block-empty", popupEmptyShot, popupPlace)}
    ${shotWindowHtml("block-typed", popupTypedShot, popupPlace, "opacity:0;box-shadow:none")}
    ${shotWindowHtml("block-added", popupAddedShot, popupPlace, "opacity:0;box-shadow:none")}
  </div>
  <div class="scene" id="trending">
    <div class="at" style="left:70px;top:200px;width:${trendingPlace.left - 100}px">
      <div class="caption" id="trending-caption" style="padding:0;opacity:0">Or tap what everyone’s watching.</div>
    </div>
    ${shotWindowHtml("trending-list", popupEmptyShot, trendingPlace)}
  </div>
  <div class="scene" id="control">
    ${caption("control-hover", "Hover to see why.")}
    ${caption("control-show", "Click to show it.")}
    ${shotWindowHtml("control-blurred", forumShot, controlPlace)}
    ${shotWindowHtml("control-hovered", forumHoverShot, controlPlace, "opacity:0;box-shadow:none")}
    ${shotWindowHtml("control-shown", forumShownShot, controlPlace, "opacity:0;box-shadow:none")}
  </div>`;
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><style>
  ${familyFontFaceCss(repositoryRoot)}
  ${familyStageCss(stage.width, stage.height)}
  .post-window { box-shadow: none; border-radius: 0; }
  .pointer { position: absolute; left: 0; top: 0; opacity: 0; z-index: 10; }
  .pointer svg { display: block; filter: drop-shadow(0 3px 4px rgba(0,0,0,.35)); }
</style></head><body>
  ${cornerIconHtml(brand)}
  <div class="scene" id="hook">
    ${caption("hook-before", "Just one quick scroll…")}
    ${caption("hook-after", "Season ruined.")}
    <div class="at" id="hook-post" style="inset:0">
      ${typedShots[postWidth].map((shot, shotIndex) => shotWindowHtml(`hook-tick-${shotIndex}`, shot, postPlace, "box-shadow:none;border-radius:0")).join("")}
    </div>
  </div>
  <div class="scene" id="fix">
    ${caption("fix-caption", "Nice try, finale_fan.")}
    ${shotWindowHtml("fix-before", lastTypedShot, postPlace, "box-shadow:none;border-radius:0")}
    <div class="at" id="fix-camera" style="inset:0">
      ${shotWindowHtml("fix-after", blurredPostShots[postWidth], postPlace, "box-shadow:none;border-radius:0;opacity:0")}
    </div>
    ${subtractStrokeHtml("fix-stroke", brand, stageBoxOf(postPlace))}
    <div class="at centered sub pop" id="fix-sub" style="top:${isUpright ? 1000 : 636}px">Plot Armor blurs it before you read it.</div>
  </div>
  ${isUpright ? "" : trailerOnlyScenes}
  ${endCardHtml(brand, isUpright)}
  <div class="pointer" id="pointer"><div id="pointer-press">${pointerSvg}</div></div>
  <div class="at" style="left:0;right:0;bottom:0;height:10px;background:${navy};z-index:20"></div>
</body></html>`;
}

/** The hook: the post typed a character at a time, then what it cost. */
function hookAnimations(endSeconds: number): StageAnimation[] {
  const lastCharacterSeconds = endSeconds - 1.7;
  const characterSeconds = [0, ...typingSchedule(lastCharacterSeconds)];
  const flipbook = characterSeconds.map(
    (startSeconds, shotIndex): StageAnimation => ({
      // Each picture covers the ones before it, so it only ever has to appear.
      selector: `#hook-tick-${shotIndex}`,
      keyframes: [
        ...(shotIndex === 0 ? [] : [{ at: startSeconds - 0.001, opacity: 0 }]),
        { at: startSeconds, opacity: 1 },
      ],
    }),
  );
  return [
    ...flipbook,
    shownBetween("#hook-before", -1, lastCharacterSeconds + 0.1, 0.001),
    slammedIn("#hook-after", lastCharacterSeconds + 0.1),
    {
      selector: "#hook-post",
      keyframes: [
        { at: lastCharacterSeconds + 0.1, transform: "translate(0, 0)" },
        { at: lastCharacterSeconds + 0.16, transform: "translate(-12px, 6px)" },
        { at: lastCharacterSeconds + 0.22, transform: "translate(10px, -5px)" },
        { at: lastCharacterSeconds + 0.3, transform: "translate(0, 0)" },
      ],
    },
  ];
}

/** The fix: the blade cuts the post, the blurred one flies in, and the camera goes in on it. */
function fixAnimations(cut: PromoCut<SceneName>, endSeconds: number): StageAnimation[] {
  const arrivesSeconds = cut.subtractSeconds + 0.6;
  return [
    ...subtractAnimations("fix-stroke", cut.subtractSeconds, ["#fix-before"]),
    flownIn("#fix-after", arrivesSeconds, "translate(30px, -120px) scale(1.08) rotate(-3deg)"),
    // The caption slams down in the frame the new post lands.
    slammedIn("#fix-caption", arrivesSeconds + 0.35),
    poppedIn("#fix-sub", arrivesSeconds + 1.3),
    cameraMovedIn("#fix-camera", arrivesSeconds + 2, endSeconds, { x: 50, y: 50 }, 1.06),
  ];
}

/** The feed: the forum with its spoilers blurred, moving up as a reader scrolls it. */
function feedAnimations(startSeconds: number, endSeconds: number): StageAnimation[] {
  const scrollPixels =
    (lastPostBox.y + lastPostBox.height + 12 - forumPlace.crop.y - forumPlace.crop.height) *
    forumPlace.scale;
  return [
    shownOnCut("#feed-caption", startSeconds),
    {
      selector: "#feed-forum-picture",
      keyframes: [
        { at: startSeconds + 1, transform: "translateY(0)", easing: easings.glide },
        { at: endSeconds - 0.4, transform: `translateY(${-scrollPixels}px)` },
      ],
    },
  ];
}

/** The pointer's moves in the trailer: to Add, to the first trending title, to the blurred post. */
interface PointerMoves {
  readonly stops: Parameters<typeof pointerPath>[1][number][];
  readonly presses: number[];
}

/** Brings the pointer in towards a point, by a time, from below it. */
function movePointerTo(
  moves: PointerMoves,
  point: { x: number; y: number },
  arrivesSeconds: number,
): void {
  const from = { x: point.x + 170, y: point.y + 190 };
  moves.stops.push(
    { at: arrivesSeconds - 0.9, ...from, shown: false },
    { at: arrivesSeconds - 0.8, ...from, shown: true },
    { at: arrivesSeconds, ...point, shown: true },
  );
}

/** Takes the pointer off the stage at a cut, from where it is. */
function hidePointer(moves: PointerMoves, atSeconds: number): void {
  const lastStop = moves.stops.at(-1);
  if (lastStop === undefined) return;
  moves.stops.push({ ...lastStop, at: atSeconds - 0.001 });
  moves.stops.push({ ...lastStop, at: atSeconds, shown: false });
}

/** The middle of a box on a page, on the stage. */
function middleOnStage(box: PixelBox, place: ShotPlace) {
  return onStage({ x: box.x + box.width / 2, y: box.y + box.height / 2 }, place);
}

/** Blocking a show: typed, then added at a press of Add. */
function blockAnimations(moves: PointerMoves, start: number, end: number): StageAnimation[] {
  const pressSeconds = start + 1.9;
  movePointerTo(moves, middleOnStage(addButtonBox, popupPlace), pressSeconds - 0.2);
  moves.presses.push(pressSeconds);
  hidePointer(moves, end);
  return [
    shownOnCut("#block-caption", start),
    shownOnCut("#block-typed", start + 0.7),
    shownOnCut("#block-added", pressSeconds + 0.1),
    poppedIn("#block-sub", pressSeconds + 0.1),
  ];
}

/** The trending list, and a press of the first title's button. */
function trendingAnimations(moves: PointerMoves, start: number, end: number): StageAnimation[] {
  const pressSeconds = start + 1.7;
  movePointerTo(moves, middleOnStage(trendingButtonBox, trendingPlace), pressSeconds - 0.2);
  moves.presses.push(pressSeconds);
  hidePointer(moves, end);
  return [shownOnCut("#trending-caption", start)];
}

/** Hover to see why, then a press of Show, and the post is back. */
function controlAnimations(moves: PointerMoves, start: number, end: number): StageAnimation[] {
  const hoverSeconds = start + 1.1;
  const pressSeconds = start + 3.4;
  movePointerTo(moves, onStage(hoverPoint, controlPlace), hoverSeconds);
  const restPoint = onStage(hoverPoint, controlPlace);
  moves.stops.push(
    { at: pressSeconds - 0.9, ...restPoint, shown: true },
    { at: pressSeconds - 0.2, ...onStage(showPoint, controlPlace), shown: true },
  );
  moves.presses.push(pressSeconds);
  hidePointer(moves, pressSeconds + 0.6);
  return [
    shownBetween("#control-hover", start - 1, pressSeconds - 0.9, 0.001),
    shownBetween("#control-show", pressSeconds - 0.9, end + 1, 0.001),
    shownBetween("#control-hovered", hoverSeconds, pressSeconds + 0.3, 0.12),
    shownBetween("#control-shown", pressSeconds + 0.1, end + 1, 0.2),
  ];
}

/** Every animation of a cut. */
function animationsOf(cut: PromoCut<SceneName>): StageAnimation[] {
  const { hook, fix, feed, block, trending, control, close } = cut.sceneSeconds;
  const pointerMoves: PointerMoves = {
    stops: [{ at: 0, x: 1300, y: 760, shown: false }],
    presses: [],
  };
  const animations: StageAnimation[] = [cornerIconShown(close?.[0] ?? cut.totalSeconds)];
  for (const [sceneName, span] of Object.entries(cut.sceneSeconds)) {
    animations.push(sceneShown(`#${sceneName}`, span[0], span[1], cut.totalSeconds));
  }
  if (hook !== undefined) animations.push(...hookAnimations(hook[1]));
  if (fix !== undefined) animations.push(...fixAnimations(cut, fix[1]));
  if (feed !== undefined) animations.push(...feedAnimations(...feed));
  if (block !== undefined) animations.push(...blockAnimations(pointerMoves, ...block));
  if (trending !== undefined) animations.push(...trendingAnimations(pointerMoves, ...trending));
  if (control !== undefined) animations.push(...controlAnimations(pointerMoves, ...control));
  if (close !== undefined) animations.push(...endCardAnimations(close[0], brand.detail !== null));
  animations.push(pointerPath("#pointer", pointerMoves.stops));
  if (pointerMoves.presses.length > 0) {
    animations.push(pointerPresses("#pointer-press", pointerMoves.presses));
  }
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
      outputPath: join(repositoryRoot, "store", cut.fileName),
      ...(cut.upright ? { stage: uprightStageSize } : {}),
      ...(stillsDirectory === undefined ? { musicWav: promoMusicWav(musicPlanOf(cut)) } : {}),
    };
    if (stillsDirectory !== undefined) {
      await saveStills(cut, filming, stillsDirectory);
      return;
    }
    await film(filming);
    console.log(`make_promo_trailer: store/${cut.fileName}`);
  }),
);
