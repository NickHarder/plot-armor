/**
 * Draws the promo trailer (store/promo-trailer.mp4, 40 seconds, 1920x1080, with music), for the
 * listing's YouTube link, and its 15-second cuts: store/promo-video.mp4 (1280x720, for X and
 * LinkedIn) and store/promo-short.mp4 (1080x1920, for Shorts, Reels and TikTok). It opens on a
 * spoiler being typed into an invented post; the real extension blurs it as the character's name
 * completes, on a hit in the music, three seconds in ("Nice try, finale_fan."). Then the name and
 * the promise ("Stay online. Stay unspoiled."), and one scene a feature, each cut on a beat of the
 * music (scripts/promo_music.ts): blocking a show, a forum before and after (the family's subtract
 * stroke wiping the spoilers away), hover and reveal, the trending list, hidden scores, one card of
 * the other features, the privacy promise and the family's end card. The icon sits in the corner
 * from the first frame, as in every video of the family.
 *
 * Every shot of the extension is a screenshot of the extension, built from this repository, in
 * Playwright's Chromium, on invented pages (store/demo-post.html, store/demo-page.html,
 * store/demo-scores.html), so no site's content appears and nothing is drawn to look like the
 * extension. The build carries the test signing key (tests/fixtures/), as the golden pages' build
 * does, so the trending list can show this week's real titles from a daily file signed here; the code is the
 * release's. The scenes are one page whose animations are paused and set frame by frame, so every
 * run shows the same moment in each frame and the same music; the encoded bytes can differ by a few
 * pixels' rounding from run to run, never visibly:
 *
 *     node scripts/make_promo_trailer.ts [--shots <directory>]
 *
 * --shots also saves the screenshots, to check them.
 */
import { execFileSync, spawn } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium, type Page } from "@playwright/test";
import { signDailyPayload } from "../pipeline/sign.ts";
import { dailyBundleAddress } from "../src/download/daily-bundle.ts";
import { entranceNearMisses, type StageAnimation } from "./family_stage.ts";
import {
  hookText,
  promoTimeline,
  renderPromoMusic,
  shortCutSpans,
  wavFile,
} from "./promo_music.ts";
import {
  familyCallToAction,
  familyClosingLine,
  familyColors,
  familyEndorser,
  familyFontFaceCss,
  familyLine,
} from "./store_frames.ts";

// Lets context.route answer the service worker's daily download, as playwright.config.ts does.
process.env.PW_EXPERIMENTAL_SERVICE_WORKER_NETWORK_EVENTS = "1";
const repositoryRoot = join(import.meta.dirname, "..");
const trailerPath = join(repositoryRoot, "store/promo-trailer.mp4");
const shortCutPath = join(repositoryRoot, "store/promo-video.mp4");
const uprightShortPath = join(repositoryRoot, "store/promo-short.mp4");
/** The promise, the single thing the videos say: the end card's tagline. */
const tagline = "Stay online. Stay unspoiled.";
const shotsArgument = process.argv.indexOf("--shots");
const shotsDirectory = shotsArgument >= 0 ? process.argv[shotsArgument + 1] : undefined;
const framesPerSecond = 30;
const ink = "#1d2a44";
const paper = "#f5f1e8";
const amber = "#e6a54a";

/**
 * The trending list the trailer shows: the top four titles with packs on the extension's own daily
 * list of 2026-12-16 (plot-armor-site/daily.json), by title only, with three names from each
 * real pack. No poster, still or logo of any of them appears.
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

/** Keeps a screenshot, and saves it when --shots asks to. */
function kept(name: string, shot: Buffer): Buffer {
  if (shotsDirectory !== undefined) {
    mkdirSync(shotsDirectory, { recursive: true });
    writeFileSync(join(shotsDirectory, `${name}.png`), shot);
  }
  return shot;
}

/** Waits until the extension has scanned the page: no part is pending, and a moment has passed. */
async function settled(page: Page): Promise<void> {
  await page.waitForFunction(() => document.querySelector(".sg-pending") === null);
  await page.waitForTimeout(150);
}

/** Returns an element's box, in CSS pixels, or fails. */
async function boxOf(page: Page, selector: string) {
  const box = await page.locator(selector).first().boundingBox();
  if (box === null) throw new Error(`make_promo_trailer: ${selector} is not on the page`);
  return box;
}

// The extension, built from this repository with the test signing key, and the real trending
// list, signed with the test private key the golden pages use.
const trailerBuildDirectory = mkdtempSync(join(tmpdir(), "plot-armor-trailer-build-"));
execFileSync(
  process.execPath,
  [
    join(repositoryRoot, "scripts/build_extension.ts"),
    "--out",
    trailerBuildDirectory,
    "--signing-public-key",
    "tests/fixtures/test-signing-public-key.json",
  ],
  { stdio: "ignore" },
);
const { purpose: _purpose, ...testPrivateKey } = JSON.parse(
  readFileSync(join(repositoryRoot, "tests/fixtures/test-signing-private-key.json"), "utf8"),
) as JsonWebKey & { purpose?: string };
const trendingDailyFile = await signDailyPayload(
  {
    format_version: 2,
    sequence: 20261022,
    for_date: "2026-10-22",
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

// The forum without the extension, for the "before".
const plainBrowser = await chromium.launch({ channel: "chromium" });
const plainPage = await plainBrowser.newPage({
  viewport: { width: 1000, height: 600 },
  deviceScaleFactor: 2,
});
await plainPage.setContent(readFileSync(join(repositoryRoot, "store/demo-page.html"), "utf8"));
const forumBeforeShot = kept("forum-before", await plainPage.screenshot());
await plainBrowser.close();

const context = await chromium.launchPersistentContext(
  mkdtempSync(join(tmpdir(), "plot-armor-trailer-")),
  {
    channel: "chromium",
    deviceScaleFactor: 2,
    args: [
      `--disable-extensions-except=${trailerBuildDirectory}`,
      `--load-extension=${trailerBuildDirectory}`,
    ],
  },
);
const serviceWorker = context.serviceWorkers()[0] ?? (await context.waitForEvent("serviceworker"));
const extensionId = new URL(serviceWorker.url()).host;
for (const [address, file] of [
  ["https://social.plot-armor.test/**", "store/demo-post.html"],
  ["https://forum.plot-armor.test/**", "store/demo-page.html"],
  ["https://scores.plot-armor.test/**", "store/demo-scores.html"],
] as const) {
  const body = readFileSync(join(repositoryRoot, file), "utf8");
  await context.route(address, (route) =>
    route.fulfill({ status: 200, contentType: "text/html; charset=utf-8", body }),
  );
}

// The daily file: served from here, and downloaded once the worker's install handler has run (it
// schedules the daily alarm too, and would otherwise replace this one with its one-minute delay).
await context.route(dailyBundleAddress, (route) =>
  route.fulfill({
    status: 200,
    contentType: "application/json",
    body: trendingDailyFile,
    headers: { "access-control-allow-origin": "*" },
  }),
);
// Right after launch the worker can be evaluated before its global scope is ready (chrome.storage,
// and even setTimeout, still undefined), so each check is one short evaluation, retried from here.
let isWorkerInstalled = false;
for (let attempt = 0; attempt < 100 && !isWorkerInstalled; attempt += 1) {
  isWorkerInstalled = await serviceWorker
    .evaluate(async () => {
      const storageArea = globalThis.chrome?.storage?.local;
      return (
        storageArea !== undefined &&
        "sg.activeTermSet" in (await storageArea.get("sg.activeTermSet"))
      );
    })
    .catch(() => false);
  if (!isWorkerInstalled) await new Promise((resolve) => setTimeout(resolve, 50));
}
if (!isWorkerInstalled) {
  throw new Error("make_promo_trailer: the extension's service worker never finished installing");
}
await serviceWorker.evaluate(() =>
  chrome.alarms.create("daily-download", { when: Date.now() + 50 }),
);

// Blocking a show: "HotD" typed a letter at a time, then Add.
const popupPage = await context.newPage();
await popupPage.setViewportSize({ width: 360, height: 760 });
await popupPage.goto(`chrome-extension://${extensionId}/popup.html`);
const typedTitle = "HotD";
const popupShots: Buffer[] = [];
for (let letterCount = 0; letterCount <= typedTitle.length; letterCount += 1) {
  await popupPage.fill("#pack-entry", typedTitle.slice(0, letterCount));
  await popupPage.waitForTimeout(300);
  popupShots.push(kept(`popup-typed-${letterCount}`, await popupPage.screenshot()));
}
const addButtonBox = await boxOf(popupPage, "#add-pack");
await popupPage.click("#add-pack");
await popupPage.waitForSelector("#remove-house-of-the-dragon");
await popupPage.mouse.move(350, 750);
await popupPage.waitForTimeout(300);
popupShots.push(kept("popup-added", await popupPage.screenshot()));
const blockedCardBox = await boxOf(popupPage, "#blocked-packs > li");
const popupCropHeight = Math.ceil(blockedCardBox.y + blockedCardBox.height + 14);

// The hook: the post typed a character at a time, blurred by the extension as the name completes.
const postPage = await context.newPage();
await postPage.setViewportSize({ width: 1040, height: 420 });
await postPage.goto("https://social.plot-armor.test/finale_fan");
const postBox = await boxOf(postPage, ".post");
const postClip = {
  x: postBox.x - 20,
  y: postBox.y - 20,
  width: postBox.width + 40,
  height: postBox.height + 48,
};
const hookShots: Buffer[] = [];
for (let characterCount = 0; characterCount <= hookText.length; characterCount += 1) {
  await postPage.evaluate(
    (text) => {
      const postText = document.querySelector("#post-text");
      if (postText !== null) postText.textContent = text;
    },
    hookText.slice(0, characterCount),
  );
  if (characterCount === hookText.length) await postPage.waitForSelector(".sg-blur");
  await settled(postPage);
  const isBlurred = await postPage.evaluate(() => document.querySelector(".sg-blur") !== null);
  if (isBlurred !== (characterCount === hookText.length)) {
    throw new Error(
      `make_promo_trailer: the post ${isBlurred ? "blurred" : "did not blur"} at "${hookText.slice(0, characterCount)}"`,
    );
  }
  hookShots.push(
    kept(
      `hook-${String(characterCount).padStart(2, "0")}`,
      await postPage.screenshot({ clip: postClip, omitBackground: true }),
    ),
  );
}

// The forum with Game of Thrones blocked too: blurred, hovered, and one post revealed.
await popupPage.fill("#pack-entry", "GoT");
await popupPage.click("#add-pack");
await popupPage.waitForSelector("#remove-game-of-thrones");
// Hidden scores live on the settings page, not the popup.
const settingsPage = await context.newPage();
await settingsPage.goto(`chrome-extension://${extensionId}/settings.html`);
await settingsPage.fill("#score-team", "Riverside FC");
await settingsPage.click("#add-score-team");
await settingsPage.waitForTimeout(300);
await settingsPage.close();
const forumPage = await context.newPage();
await forumPage.setViewportSize({ width: 1000, height: 600 });
await forumPage.goto("https://forum.plot-armor.test/weekend-tv-talk");
await forumPage.waitForSelector(".sg-blur");
await settled(forumPage);
const forumAfterShot = kept("forum-after", await forumPage.screenshot());
const spoilerSelector = '[data-eval-label="spoiler-post"]';
const blurredPostSelector = `${spoilerSelector}.sg-blur, ${spoilerSelector} .sg-blur`;
const blurredPostBox = await boxOf(forumPage, blurredPostSelector);
await forumPage.hover(blurredPostSelector);
await forumPage.waitForTimeout(600);
const forumHoverShot = kept("forum-hover", await forumPage.screenshot());
// The card's "Show" button: the left half of its lower row (src/content/hover.ts).
const showButtonPoint = { x: blurredPostBox.x + 65, y: blurredPostBox.y + 28 + 17 };
await forumPage.mouse.click(showButtonPoint.x, showButtonPoint.y);
await forumPage.mouse.move(990, 590);
await forumPage.waitForTimeout(400);
const forumRevealedShot = kept("forum-revealed", await forumPage.screenshot());

// Hidden scores: the result blurs; the fixture and the news stay readable.
const scoresPage = await context.newPage();
await scoresPage.setViewportSize({ width: 1000, height: 560 });
await scoresPage.goto("https://scores.plot-armor.test/sunday");
await scoresPage.waitForSelector(".sg-blur");
await settled(scoresPage);
const scoresShot = kept("scores", await scoresPage.screenshot());
const blurredResultBox = await boxOf(scoresPage, ".sg-blur");

// The trending list: this week's real titles, offered one tap each.
const trendingButtonSelector = `#trending-add-${packIdOf(trendingShows[0].title)}`;
await popupPage.reload();
await popupPage.waitForSelector(trendingButtonSelector);
await popupPage.setViewportSize({ width: 360, height: 1400 });
await popupPage.evaluate(() => window.scrollTo(0, 0));
await popupPage.mouse.move(350, 1390);
const trendingHeadingBox = await boxOf(popupPage, "h2:has-text('Trending now')");
const trendingListBox = await boxOf(popupPage, "#trending");
const trendingTitleBox = await boxOf(popupPage, "#trending > li");
const trendingClip = {
  x: 0,
  y: trendingHeadingBox.y - 12,
  width: 360,
  height: trendingListBox.y + trendingListBox.height + 12 - (trendingHeadingBox.y - 12),
};
const trendingShot = kept("trending", await popupPage.screenshot({ clip: trendingClip }));
await context.close();
rmSync(trailerBuildDirectory, { recursive: true, force: true });

// The scenes, on a 1280x720 stage drawn at 1.5 times for 1920x1080 frames. Every position below
// is in stage pixels; a shot's own points (a button, a blurred post) are moved onto the stage by
// the place and scale the shot is shown at.
const shotSource = (shot: Buffer): string => `data:image/png;base64,${shot.toString("base64")}`;
/** Moves a point of a shot onto the stage. */
const onStage = (
  point: { x: number; y: number },
  shotPlace: { left: number; top: number; scale: number },
) => ({
  x: shotPlace.left + point.x * shotPlace.scale,
  y: shotPlace.top + point.y * shotPlace.scale,
});
const hookPlace = { left: 105, top: 150, scale: 1.08 };
// Fills 600 pixels of height, but no more than 1.6 times, so a short popup never covers the text.
const popupScale = Math.min(600 / popupCropHeight, 1.6);
const popupPlace = {
  left: 1280 - 90 - 360 * popupScale,
  top: 360 - (popupCropHeight * popupScale) / 2,
  scale: popupScale,
};
const forumPlace = { left: 190, top: 150, scale: 0.9 };
const trendingScale = 1.6;
const trendingPlace = {
  left: 1280 - 80 - 360 * trendingScale,
  top: 360 - (trendingClip.height * trendingScale) / 2 + 30,
  scale: trendingScale,
};
const scoresPlace = { left: 210, top: 190, scale: 0.86 };
const addButtonPoint = onStage(
  { x: addButtonBox.x + addButtonBox.width / 2, y: addButtonBox.y + addButtonBox.height / 2 },
  popupPlace,
);
const hoveredPoint = onStage(
  {
    x: blurredPostBox.x + blurredPostBox.width / 2,
    y: blurredPostBox.y + blurredPostBox.height / 2,
  },
  forumPlace,
);
const showPoint = onStage(showButtonPoint, forumPlace);
// The annotation's arrow ends just left of the first trending title.
const trendingArrowEnd = onStage(
  { x: trendingTitleBox.x - 4, y: trendingTitleBox.y + 12 - trendingClip.y },
  trendingPlace,
);
// It starts above the end of the aside's first line, so it never crosses the words.
const trendingArrowStart = { x: 360, y: 458 };
const scoresRing = {
  ...onStage({ x: blurredResultBox.x - 10, y: blurredResultBox.y - 8 }, scoresPlace),
  width: (blurredResultBox.width + 20) * scoresPlace.scale,
  height: (blurredResultBox.height + 16) * scoresPlace.scale,
};
const featureChips = [
  "Set the episode you're on",
  "Strict mode for whole pages",
  "Block until a date",
  "Your own words",
  "“Not a spoiler” teaches it",
  "Share packs with friends",
  "Sync across your computers",
  "Works on every site",
];
// The closing line is the end card's, so the privacy scene ends on its own line.
const privacyLines = ["No account.", "No analytics.", "No server.", "No catch."];
// The icon (scripts/make_store_images.ts draws the same on a 128-unit grid): the family's navy
// rounded square holding the white shield, its clear line and its blurred amber line, drawn as a
// vector so it is sharp at any size. The square fills 96 of the 128 units, so each box below is a
// third larger than the square it shows.
const shieldSvg = `<svg viewBox="0 0 128 128" xmlns="http://www.w3.org/2000/svg">
  <defs><filter id="soft" x="-30%" y="-60%" width="160%" height="220%"><feGaussianBlur stdDeviation="2.4"/></filter></defs>
  <rect x="16" y="16" width="96" height="96" rx="22" fill="${ink}"/>
  <path d="M64 33 91 41.5V63C91 79 80 90 64 96 48 90 37 79 37 63V41.5Z" fill="#fff"/>
  <rect x="48" y="51" width="32" height="8" rx="4" fill="${ink}"/>
  <rect x="48" y="65" width="32" height="11" rx="5" fill="${amber}" filter="url(#soft)"/>
</svg>`;
const cursorSvg = `<svg viewBox="0 0 20 28" width="30" height="42" xmlns="http://www.w3.org/2000/svg">
  <path d="M2 2v21l5.5-5.2 3.6 8.2 3.6-1.6-3.6-8.1H18Z" fill="#fff" stroke="#111" stroke-width="1.6" stroke-linejoin="round"/>
</svg>`;
/** Returns a PNG's width in pixels, from its header. */
function shotWidth(shot: Buffer): number {
  return shot.readUInt32BE(16);
}
const shotImage = (shot: Buffer, className: string, shotPlace: { scale: number }) =>
  `<img class="${className}" src="${shotSource(shot)}" style="width:${(shotWidth(shot) / 2) * shotPlace.scale}px" alt="">`;
const arrowControl = {
  x: (trendingArrowStart.x + trendingArrowEnd.x) / 2,
  y: Math.min(trendingArrowStart.y, trendingArrowEnd.y) - 40,
};

const drawingBrowser = await chromium.launch({ channel: "chromium" });
const drawingPage = await drawingBrowser.newPage({
  viewport: { width: 1280, height: 720 },
  deviceScaleFactor: 1.5,
});
await drawingPage.setContent(`<!doctype html><html><head><style>
  ${familyFontFaceCss(repositoryRoot)}
  * { box-sizing: border-box; }
  body { margin: 0; width: 1280px; height: 720px; overflow: hidden; background: ${paper}; color: ${ink};
    font-family: "Family Inter", sans-serif; }
  .scene { position: absolute; inset: 0; opacity: 0; overflow: hidden; }
  .dark { background: ${ink}; color: ${paper}; }
  .light { background: ${paper}; }
  .at { position: absolute; }
  .stack { position: absolute; }
  .stack > img { position: absolute; left: 0; top: 0; opacity: 0; }
  .title { font-size: 58px; font-weight: 800; letter-spacing: -0.02em; line-height: 1.08; }
  .sub { font-size: 27px; font-weight: 500; line-height: 1.35; color: #4a5266; }
  .dark .sub { color: #c9c4b8; }
  .aside { font-style: italic; color: ${amber}; font-weight: 650; }
  .centered { left: 0; right: 0; text-align: center; }
  .window { border-radius: 14px; overflow: hidden; box-shadow: 0 24px 60px rgba(16, 24, 40, .28); }
  .label { position: absolute; top: 16px; right: 16px; padding: 7px 16px; border-radius: 999px;
    font: 700 19px "Family Inter", sans-serif; color: #fff; }
  .ring { position: absolute; border: 4px solid ${amber}; border-radius: 12px; opacity: 0;
    box-shadow: 0 0 0 6px rgba(230, 165, 74, .25); }
  .chip { position: absolute; width: 520px; height: 84px; border-radius: 18px; background: rgba(245, 241, 232, .08);
    border: 1px solid rgba(245, 241, 232, .18); display: flex; align-items: center; gap: 18px; padding: 0 26px;
    font-size: 29px; font-weight: 650; opacity: 0; }
  .chip b { color: ${amber}; font-size: 30px; }
  .privacy { position: absolute; left: 0; right: 0; text-align: center; font-size: 62px; font-weight: 800;
    letter-spacing: -0.02em; opacity: 0; }
  .cursor { position: absolute; left: 0; top: 0; opacity: 0; }
  .cursor svg { display: block; filter: drop-shadow(0 3px 4px rgba(0,0,0,.35)); }
  .pop, .end-pop { opacity: 0; }
</style></head><body>
  <div class="scene dark" id="hook">
    <div class="at centered sub pop" id="hook-line" style="top:84px;font-size:30px">The morning after the finale…</div>
    <div class="stack" id="hook-card" style="left:${hookPlace.left}px;top:${hookPlace.top}px">
      ${hookShots.map((shot) => shotImage(shot, "hook-shot", hookPlace)).join("")}
      <div class="at pop" id="hook-shield" style="left:${980 * hookPlace.scale - 140}px;top:-54px;width:160px;height:160px">${shieldSvg}</div>
    </div>
    <div class="at centered title pop" id="hook-close" style="top:560px;font-size:76px;color:${amber}">Nice try, finale_fan.</div>
    <div class="at" id="hook-flash" style="inset:0;background:#fff;opacity:0"></div>
  </div>
  <div class="scene light" id="logo">
    <div class="at pop" id="logo-shield" style="left:533px;top:110px;width:214px;height:214px">${shieldSvg}</div>
    <div class="at centered title pop" id="logo-name" style="top:330px;font-size:96px">Plot Armor</div>
    <div class="at centered title pop" id="logo-promise" style="top:460px;font-size:52px;color:${ink}">${tagline}</div>
  </div>
  <div class="scene light" id="block">
    <div class="at" style="left:90px;top:230px;width:470px">
      <div class="title pop" id="block-title">Type a show.</div>
      <div class="sub pop" id="block-sub" style="margin-top:18px">It memorizes every name you're not allowed to know yet.</div>
    </div>
    <div class="stack window" id="block-popup" style="left:${popupPlace.left}px;top:${popupPlace.top}px;width:${360 * popupScale}px;height:${popupCropHeight * popupScale}px">
      ${[popupShots[0], popupShots[typedTitle.length], popupShots.at(-1)].map((shot) => (shot === undefined ? "" : shotImage(shot, "popup-shot", popupPlace))).join("")}
    </div>
  </div>
  <div class="scene light" id="forum">
    <div class="at centered title" style="top:52px">Your feed, minus the heartbreak.</div>
    <div class="stack window" style="left:${forumPlace.left}px;top:${forumPlace.top}px;width:900px;height:540px">
      <img id="forum-before" src="${shotSource(forumBeforeShot)}" style="width:900px;opacity:1" alt="">
      <img id="forum-before-b" src="${shotSource(forumBeforeShot)}" style="width:900px;opacity:0" alt="">
      <img id="forum-after" src="${shotSource(forumAfterShot)}" style="width:900px;opacity:0" alt="">
      <div class="at" id="forum-stroke" style="left:-40px;top:264px;width:980px;height:10px;border-radius:10px;background:linear-gradient(90deg,transparent,#fff 12%,${amber} 40%,#fff 92%,transparent);box-shadow:0 0 18px ${amber},0 0 42px ${amber};transform-origin:left center;transform:rotate(4deg) scaleX(0);opacity:0;z-index:5"></div>
      <span class="label pop" id="forum-before-label" style="background:#b4413c">Without Plot Armor: ruined</span>
      <span class="label pop" id="forum-after-label" style="background:${ink}">With Plot Armor: blissfully clueless</span>
    </div>
  </div>
  <div class="scene light" id="reveal">
    <div class="at centered title" style="top:40px">Hover to see why. Click to reveal.</div>
    <div class="stack window" style="left:${forumPlace.left}px;top:${forumPlace.top + 10}px;width:900px;height:540px">
      ${shotImage(forumHoverShot, "reveal-shot", forumPlace)}${shotImage(forumRevealedShot, "reveal-shot", forumPlace)}
    </div>
  </div>
  <div class="scene light" id="trending">
    <div class="at" style="left:90px;top:150px;width:520px">
      <div class="title pop" id="trending-title">What's trending,<br>one tap to block.</div>
    </div>
    <img class="at window pop" id="trending-list" src="${shotSource(trendingShot)}" style="left:${trendingPlace.left}px;top:${trendingPlace.top}px;width:${360 * trendingScale}px" alt="">
    <svg class="at" style="left:0;top:0;width:1280px;height:720px;overflow:visible" viewBox="0 0 1280 720">
      <defs><marker id="arrowhead" viewBox="0 0 10 10" refX="7" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse"><path d="M0 0 10 5 0 10Z" fill="${amber}"/></marker></defs>
      <path id="trending-arrow" d="M${trendingArrowStart.x} ${trendingArrowStart.y} Q${arrowControl.x} ${arrowControl.y} ${trendingArrowEnd.x} ${trendingArrowEnd.y}" pathLength="1" stroke-dasharray="1" stroke-dashoffset="1" fill="none" stroke="${amber}" stroke-width="5" stroke-linecap="round" marker-end="url(#arrowhead)" style="opacity:0"/>
    </svg>
    <div class="at aside pop" id="trending-aside" style="left:90px;top:470px;width:560px;font-size:31px;line-height:1.3">What everyone is watching this week.<br><span style="font-size:25px;color:#8a6a35">Block it before the internet spoils it.</span></div>
  </div>
  <div class="scene light" id="scores">
    <div class="at centered title" style="top:44px">Hide scores until you've watched.</div>
    <div class="at centered sub" style="top:118px">Fixtures and news stay readable. <span class="aside">Your group chat is on its own.</span></div>
    <img class="at window pop" id="scores-page" src="${shotSource(scoresShot)}" style="left:${scoresPlace.left}px;top:${scoresPlace.top}px;width:${1000 * scoresPlace.scale}px" alt="">
    <div class="ring" id="scores-ring" style="left:${scoresRing.x}px;top:${scoresRing.y}px;width:${scoresRing.width}px;height:${scoresRing.height}px"></div>
  </div>
  <div class="scene dark" id="features">
    <div class="at centered title" style="top:52px;font-size:48px">And more, built in.</div>
    ${featureChips.map((chip, chipIndex) => `<div class="chip" id="chip-${chipIndex}" style="left:${chipIndex % 2 === 0 ? 100 : 660}px;top:${150 + Math.floor(chipIndex / 2) * 112}px"><b>✓</b>${chip}</div>`).join("")}
  </div>
  <div class="scene dark" id="privacy">
    ${privacyLines.map((line, lineIndex) => `<div class="privacy" id="privacy-${lineIndex}" style="top:${110 + lineIndex * 104}px${lineIndex === privacyLines.length - 1 ? `;color:${amber};font-size:54px` : ""}">${line}</div>`).join("")}
  </div>
  <div class="scene light" id="end" style="display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center">
    <div class="end-pop" id="end-shield" style="width:186px;height:186px;margin:-23px 0 -23px">${shieldSvg}</div>
    <div class="end-pop" id="end-name" style="font-size:84px;font-weight:800;letter-spacing:-0.03em;line-height:1.05">Plot Armor</div>
    <div class="end-pop" id="end-tagline" style="margin-top:18px;font-size:40px;font-weight:700;letter-spacing:-0.01em;line-height:1.15">${tagline}</div>
    <div class="end-pop" id="end-line" style="margin-top:14px;font-size:28px;font-weight:700;color:${ink}">${familyClosingLine}</div>
    <div class="end-pop" id="end-cta" style="margin-top:30px"><span style="display:inline-block;background:${ink};color:#fff;border-radius:999px;padding:14px 34px;font-size:28px;font-weight:700">${familyCallToAction}</span></div>
    <div class="end-pop" id="end-family" style="margin-top:26px;font-size:19px;font-weight:600;color:${familyColors.muted}">${familyEndorser} \u00b7 ${familyLine}</div>
  </div>
  <div class="at" id="corner-icon" style="left:18px;top:14px;width:64px;height:64px;border-radius:15px;background:${paper};padding:2px;z-index:30;box-shadow:0 2px 8px rgba(0,0,0,.18)"><div style="width:80px;height:80px;margin:-10px">${shieldSvg}</div></div>
  <div class="cursor" id="cursor"><div id="cursor-press">${cursorSvg}</div></div>
</body></html>`);
await drawingPage.waitForLoadState("load");
const laidAnimations: StageAnimation[] = await drawingPage.evaluate(
  ({ timeline, points, filmFramesPerSecond }) => {
    const totalSeconds = timeline.totalSeconds;
    type Frame = { at: number } & Record<string, string | number>;
    /** Every animation laid, returned so its entrances can be checked against each other. */
    const laid: { selector: string; keyframes: Frame[] }[] = [];
    /**
     * Animates an element through frames at absolute times, holding the first and the last. Each
     * time is moved to its nearest whole frame, so every change lands on a frame.
     */
    const animate = (selector: string, frames: readonly Frame[]): void => {
      const element = document.querySelector(selector);
      if (element === null) throw new Error(`make_promo_trailer: no ${selector} on the stage`);
      const framesOnGrid = frames.map((frame) => ({
        ...frame,
        at: Math.round(frame.at * filmFramesPerSecond) / filmFramesPerSecond,
      }));
      laid.push({ selector, keyframes: framesOnGrid });
      const keyframes: Keyframe[] = framesOnGrid.map(({ at, ...properties }) => ({
        ...properties,
        offset: Math.min(1, Math.max(0, at / totalSeconds)),
      }));
      const first = keyframes[0];
      const last = keyframes.at(-1);
      if (first === undefined || last === undefined) return;
      if ((first.offset ?? 0) > 0) keyframes.unshift({ ...first, offset: 0, easing: "linear" });
      if ((last.offset ?? 1) < 1) keyframes.push({ ...last, offset: 1 });
      element.animate(keyframes, { duration: totalSeconds * 1000, fill: "both" });
    };
    const settle = "cubic-bezier(.2,.8,.2,1)";
    const overshoot = "cubic-bezier(.3,1.45,.5,1)";
    /** Shows a scene from a cut to the next, settling from a slight zoom. */
    const scene = (selector: string, start: number, end: number): void => {
      animate(selector, [
        ...(start > 0 ? [{ at: start - 0.001, opacity: 0, transform: "scale(1.05)" }] : []),
        { at: start, opacity: 1, transform: "scale(1.05)", easing: settle },
        { at: start + 0.4, opacity: 1, transform: "scale(1)" },
        ...(end < totalSeconds
          ? [
              { at: end - 0.001, opacity: 1, transform: "scale(1)" },
              { at: end, opacity: 0, transform: "scale(1)" },
            ]
          : []),
      ]);
    };
    /** Pops an element in at a time. */
    const pop = (selector: string, at: number, from = "translateY(28px) scale(.96)"): void => {
      animate(selector, [
        { at, opacity: 0, transform: from, easing: overshoot },
        { at: at + 0.28, opacity: 1, transform: "none" },
      ]);
    };
    /** Slams an element down at a time, from large to its size. */
    const slam = (selector: string, at: number): void => {
      animate(selector, [
        { at, opacity: 0, transform: "scale(1.9)", easing: "cubic-bezier(.55,0,.85,.35)" },
        { at: at + 0.14, opacity: 1, transform: "scale(1)" },
      ]);
    };
    /** Shows each element of a list from its time to the next one's. */
    const sequence = (selector: string, times: readonly number[]): void => {
      document.querySelectorAll(selector).forEach((_element, elementIndex) => {
        const start = times[elementIndex] ?? totalSeconds;
        const end = times[elementIndex + 1];
        animate(`${selector}:nth-of-type(${elementIndex + 1})`, [
          { at: start - 0.0005, opacity: 0 },
          { at: start, opacity: 1 },
          ...(end === undefined
            ? []
            : [
                { at: end - 0.0005, opacity: 1 },
                { at: end, opacity: 0 },
              ]),
        ]);
      });
    };
    /** Shows an element at once, with its scene's cut, so it never fades in behind the rest. */
    const onCut = (selector: string, at: number): void => {
      animate(selector, [
        { at: at - 0.001, opacity: 0 },
        { at, opacity: 1 },
      ]);
    };
    /** Moves the cursor along points at times. */
    const cursorPath = (
      frames: readonly { at: number; x: number; y: number; shown: boolean }[],
    ) => {
      animate(
        "#cursor",
        frames.map(({ at, x, y, shown }) => ({
          at,
          opacity: shown ? 1 : 0,
          transform: `translate(${x}px, ${y}px)`,
          easing: "cubic-bezier(.45,0,.2,1)",
        })),
      );
    };
    const press = (at: number): Frame[] => [
      { at: at - 0.06, transform: "scale(1)" },
      { at, transform: "scale(.78)" },
      { at: at + 0.12, transform: "scale(1)" },
    ];
    const {
      blurSeconds,
      dropSeconds,
      logoSeconds,
      blockSeconds,
      forumSeconds,
      revealSeconds,
      trendingSeconds,
      scoresSeconds,
      featuresSeconds,
      privacySeconds,
      endCardSeconds,
      subtractSeconds,
    } = timeline;

    // The hook: typed a character at a time, blurred on the hit, with a flash and a shake.
    scene("#hook", 0, dropSeconds);
    animate("#hook-line", [{ at: 0, opacity: 1, transform: "none" }]);
    sequence("#hook-card > img", [0, ...timeline.typedCharacterSeconds]);
    animate("#hook-card", [
      { at: blurSeconds - 0.001, transform: "translate(0, 0)" },
      { at: blurSeconds, transform: "translate(-14px, 8px)" },
      { at: blurSeconds + 0.04, transform: "translate(12px, -7px)" },
      { at: blurSeconds + 0.08, transform: "translate(-8px, 4px)" },
      { at: blurSeconds + 0.12, transform: "translate(5px, -2px)" },
      { at: blurSeconds + 0.18, transform: "translate(0, 0)" },
    ]);
    animate("#hook-flash", [
      { at: blurSeconds - 0.001, opacity: 0 },
      { at: blurSeconds, opacity: 0.6, easing: "ease-out" },
      { at: blurSeconds + 0.3, opacity: 0 },
    ]);
    pop("#hook-shield", blurSeconds, "scale(.2) rotate(-20deg)");
    slam("#hook-close", blurSeconds + 0.2);

    // The family's corner icon, from the first frame to the end card.
    animate("#corner-icon", [
      { at: 0, opacity: 1 },
      { at: endCardSeconds - 0.2, opacity: 1 },
      { at: endCardSeconds, opacity: 0 },
    ]);

    // The name and the promise, on the drop.
    scene("#logo", logoSeconds, blockSeconds);
    pop("#logo-shield", logoSeconds, "scale(.3)");
    slam("#logo-name", logoSeconds);
    slam("#logo-promise", logoSeconds + 0.9);

    // Blocking a show: the title typed, the cursor to Add, the click.
    scene("#block", blockSeconds, forumSeconds);
    onCut("#block-title", blockSeconds);
    pop("#block-sub", blockSeconds + 0.4);
    onCut("#block-popup", blockSeconds);
    const clickAddSeconds = blockSeconds + 2.6;
    sequence("#block-popup > img", [blockSeconds, blockSeconds + 0.9, clickAddSeconds + 0.05]);
    const addPoint = points.addButton;
    const clickShowSeconds = revealSeconds + 1.5;
    cursorPath([
      { at: blockSeconds, x: addPoint.x + 160, y: addPoint.y + 200, shown: false },
      { at: blockSeconds + 1.4, x: addPoint.x + 160, y: addPoint.y + 200, shown: false },
      { at: blockSeconds + 1.5, x: addPoint.x + 160, y: addPoint.y + 200, shown: true },
      { at: blockSeconds + 2.3, x: addPoint.x - 4, y: addPoint.y - 4, shown: true },
      { at: forumSeconds - 0.001, x: addPoint.x - 4, y: addPoint.y - 4, shown: true },
      { at: forumSeconds, x: points.hovered.x, y: points.hovered.y, shown: false },
      // Hover and reveal: the cursor over the blurred post, then to "Show".
      { at: revealSeconds - 0.001, x: points.hovered.x, y: points.hovered.y, shown: false },
      { at: revealSeconds, x: points.hovered.x, y: points.hovered.y, shown: true },
      { at: revealSeconds + 0.6, x: points.hovered.x, y: points.hovered.y, shown: true },
      { at: revealSeconds + 1.2, x: points.show.x - 4, y: points.show.y - 4, shown: true },
      { at: trendingSeconds - 0.001, x: points.show.x - 4, y: points.show.y - 4, shown: true },
      { at: trendingSeconds, x: points.show.x - 4, y: points.show.y - 4, shown: false },
    ]);
    animate("#cursor-press", [...press(clickAddSeconds), ...press(clickShowSeconds)]);

    // The forum before and after: the family's subtract stroke draws across it and the spoilers
    // go with it, on the sting.
    scene("#forum", forumSeconds, revealSeconds);
    animate("#forum-before-label", [
      { at: forumSeconds - 0.001, opacity: 0, transform: "none" },
      { at: forumSeconds, opacity: 1, transform: "none" },
      {
        at: subtractSeconds + 0.3,
        opacity: 1,
        transform: "none",
        easing: "cubic-bezier(.55,0,.85,.35)",
      },
      { at: subtractSeconds + 0.75, opacity: 0, transform: "translateY(60px) rotate(5deg)" },
    ]);
    // The blade cuts the spoiled forum in two along its line; the halves part and fall, and the
    // forum with its spoilers blurred flies in.
    const cutSeconds = subtractSeconds + 0.12;
    const upperCut = "polygon(0% 0%, 100% 0%, 100% 57%, 0% 43%)";
    const lowerCut = "polygon(0% 43%, 100% 57%, 100% 100%, 0% 100%)";
    animate("#forum-before", [
      {
        at: cutSeconds - 0.001,
        opacity: 1,
        clipPath: "polygon(0% 0%, 100% 0%, 100% 100%, 0% 100%)",
        transform: "none",
      },
      { at: cutSeconds, opacity: 1, clipPath: upperCut, transform: "none", easing: "ease-out" },
      {
        at: cutSeconds + 0.14,
        opacity: 1,
        clipPath: upperCut,
        transform: "translate(-26px, -12px) rotate(-3deg)",
        easing: "cubic-bezier(.5,0,.9,.5)",
      },
      {
        at: cutSeconds + 0.75,
        opacity: 0,
        clipPath: upperCut,
        transform: "translate(-80px, 260px) rotate(-9deg)",
      },
    ]);
    animate("#forum-before-b", [
      { at: cutSeconds - 0.001, opacity: 0, clipPath: lowerCut, transform: "none" },
      { at: cutSeconds, opacity: 1, clipPath: lowerCut, transform: "none", easing: "ease-out" },
      {
        at: cutSeconds + 0.12,
        opacity: 1,
        clipPath: lowerCut,
        transform: "translate(24px, 10px) rotate(2deg)",
        easing: "cubic-bezier(.5,0,.9,.5)",
      },
      {
        at: cutSeconds + 0.65,
        opacity: 0,
        clipPath: lowerCut,
        transform: "translate(90px, 320px) rotate(10deg)",
      },
    ]);
    animate("#forum-after", [
      {
        at: cutSeconds + 0.35,
        opacity: 0,
        transform: "translate(40px, -160px) scale(1.12) rotate(-3deg)",
        easing: "cubic-bezier(.25,1.35,.5,1)",
      },
      { at: cutSeconds + 0.85, opacity: 1, transform: "none" },
    ]);
    animate("#forum-stroke", [
      {
        at: subtractSeconds,
        opacity: 1,
        transform: "rotate(4deg) scaleX(0) scaleY(1)",
        easing: "cubic-bezier(.7,0,.3,1)",
      },
      { at: subtractSeconds + 0.24, opacity: 1, transform: "rotate(4deg) scaleX(1) scaleY(1)" },
      {
        at: subtractSeconds + 0.3,
        opacity: 1,
        transform: "rotate(4deg) scaleX(1) scaleY(1.6)",
        easing: "ease-in",
      },
      { at: subtractSeconds + 0.58, opacity: 0, transform: "rotate(4deg) scaleX(1) scaleY(0)" },
    ]);
    pop("#forum-after-label", cutSeconds + 0.95);

    // Hover and reveal.
    scene("#reveal", revealSeconds, trendingSeconds);
    sequence("#reveal .reveal-shot", [revealSeconds, clickShowSeconds + 0.05]);

    // The trending list, and the aside about a show no one here has heard of.
    scene("#trending", trendingSeconds, scoresSeconds);
    onCut("#trending-title", trendingSeconds);
    onCut("#trending-list", trendingSeconds);
    animate("#trending-arrow", [
      { at: trendingSeconds + 1.3, opacity: 1, strokeDashoffset: 1, easing: "ease-out" },
      { at: trendingSeconds + 1.8, opacity: 1, strokeDashoffset: 0 },
    ]);
    pop("#trending-aside", trendingSeconds + 1.2, "rotate(-3deg) scale(.8)");

    // Hidden scores.
    scene("#scores", scoresSeconds, featuresSeconds);
    onCut("#scores-page", scoresSeconds);
    pop("#scores-ring", scoresSeconds + 1.2, "scale(1.15)");

    // The other features, on one card, a chip every half beat.
    scene("#features", featuresSeconds, privacySeconds);
    document.querySelectorAll(".chip").forEach((_chip, chipIndex) => {
      pop(
        `#chip-${chipIndex}`,
        featuresSeconds + 0.2 + (chipIndex * timeline.beatSeconds) / 2,
        "scale(.6)",
      );
    });

    // The privacy promise, a line a second.
    scene("#privacy", privacySeconds, endCardSeconds);
    document.querySelectorAll(".privacy").forEach((_line, lineIndex) => {
      slam(`#privacy-${lineIndex}`, privacySeconds + lineIndex);
    });

    // The family's end card: icon, name, promise, closing line, the call to action and the family.
    scene("#end", endCardSeconds, totalSeconds);
    pop("#end-shield", endCardSeconds, "scale(.3)");
    slam("#end-name", endCardSeconds + 0.2);
    ["#end-tagline", "#end-line", "#end-cta", "#end-family"].forEach((selector, index) => {
      pop(selector, endCardSeconds + 0.25 + (index + 2) * 0.35);
    });

    for (const animation of document.getAnimations()) animation.pause();
    return laid;
  },
  {
    timeline: promoTimeline,
    points: { addButton: addButtonPoint, hovered: hoveredPoint, show: showPoint },
    filmFramesPerSecond: framesPerSecond,
  },
);
// The typed post is a flipbook, a picture a keystroke, so its pictures follow each other by design.
const nearMisses = entranceNearMisses(
  laidAnimations.filter(({ selector }) => !selector.startsWith("#hook-card > img")),
  framesPerSecond,
);
if (nearMisses.length > 0) {
  throw new Error(
    `make_promo_trailer: things arrive a few frames apart; put them on one frame or further apart:\n  ${nearMisses.join("\n  ")}`,
  );
}

// The music, then every frame piped to ffmpeg with it.
const workDirectory = mkdtempSync(join(tmpdir(), "plot-armor-trailer-audio-"));
const musicPath = join(workDirectory, "music.wav");
writeFileSync(musicPath, wavFile(renderPromoMusic()));
const encoder = spawn(
  "ffmpeg",
  [
    "-y",
    "-loglevel",
    "error",
    "-f",
    "image2pipe",
    "-framerate",
    String(framesPerSecond),
    "-c:v",
    "png",
    "-i",
    "-",
    "-i",
    musicPath,
    "-c:v",
    "libx264",
    "-preset",
    "slow",
    "-crf",
    "18",
    "-pix_fmt",
    "yuv420p",
    "-c:a",
    "aac",
    "-b:a",
    "192k",
    "-shortest",
    "-movflags",
    "+faststart",
    trailerPath,
  ],
  { stdio: ["pipe", "inherit", "inherit"] },
);
const encoded = new Promise<void>((resolve, reject) => {
  encoder.on("error", reject);
  encoder.on("close", (exitCode) =>
    exitCode === 0 ? resolve() : reject(new Error(`ffmpeg exited with ${exitCode}`)),
  );
});
const frameCount = promoTimeline.totalSeconds * framesPerSecond;
for (let frameIndex = 0; frameIndex < frameCount; frameIndex += 1) {
  await drawingPage.evaluate(
    (timeMilliseconds) => {
      for (const animation of document.getAnimations()) animation.currentTime = timeMilliseconds;
    },
    // The middle of each frame, so a change on a frame's start is never caught half-way.
    ((frameIndex + 0.5) * 1000) / framesPerSecond,
  );
  const frame = await drawingPage.screenshot();
  if (shotsDirectory !== undefined && frameIndex % framesPerSecond === 0) {
    kept(`frame-${String(frameIndex / framesPerSecond).padStart(2, "0")}s`, frame);
  }
  if (!encoder.stdin.write(frame)) {
    await new Promise<void>((resolve) => encoder.stdin.once("drain", () => resolve()));
  }
}
encoder.stdin.end();
await encoded;

// The upright short's frame: the wide cut in the middle of a 1080x1920 navy frame, the name above
// it and the promise below, so a phone held upright reads it without a word of sound.
const uprightPage = await drawingBrowser.newPage({
  viewport: { width: 1080, height: 1920 },
  deviceScaleFactor: 1,
});
await uprightPage.setContent(`<!doctype html><html><head><style>
  ${familyFontFaceCss(repositoryRoot)}
  html, body { background: transparent; }
  body { margin: 0; width: 1080px; height: 1920px; color: ${paper};
    font-family: "Family Inter", sans-serif; text-align: center; }
  .top { position: absolute; left: 0; right: 0; top: 330px; display: flex; flex-direction: column; align-items: center; }
  .top h1 { margin: 10px 0 0; font-size: 92px; font-weight: 800; letter-spacing: -0.03em; }
  .bottom { position: absolute; left: 60px; right: 60px; top: 1330px; }
  .bottom .promise { font-size: 66px; font-weight: 800; letter-spacing: -0.02em; line-height: 1.1; color: ${amber}; }
  .bottom .family { margin-top: 30px; font-size: 32px; font-weight: 600; color: #c9c4b8; }
</style></head><body>
  <div class="top"><div style="width:190px;height:190px;background:${paper};border-radius:46px;padding:0">${shieldSvg}</div><h1>Plot Armor</h1></div>
  <div class="bottom"><div class="promise">${tagline}</div><div class="family">${familyEndorser}</div></div>
</body></html>`);
await uprightPage.waitForLoadState("load");
await uprightPage.evaluate(() => document.fonts.ready.then(() => undefined));
const uprightFramePath = join(mkdtempSync(join(tmpdir(), "plot-armor-upright-")), "frame.png");
writeFileSync(uprightFramePath, await uprightPage.screenshot({ omitBackground: true }));
await drawingBrowser.close();
rmSync(workDirectory, { recursive: true, force: true });
const probe = execFileSync("ffprobe", [
  "-v",
  "error",
  "-show_entries",
  "format=duration:stream=codec_name,width,height",
  "-of",
  "compact",
  trailerPath,
]).toString();
console.log(`make_promo_trailer: store/promo-trailer.mp4\n${probe.trim()}`);

// The 15-second cut: the hook, the forum and the end card, taken from the trailer at bar lines,
// so the music joins on the beat. Wide for X and LinkedIn, upright for Shorts, Reels and TikTok.
const cutFilter = shortCutSpans
  .map(
    ([startSeconds, endSeconds], spanIndex) =>
      `[0:v]trim=${startSeconds}:${endSeconds},setpts=PTS-STARTPTS[v${spanIndex}];` +
      `[0:a]atrim=${startSeconds}:${endSeconds},asetpts=PTS-STARTPTS[a${spanIndex}]`,
  )
  .join(";");
const cutInputs = shortCutSpans
  .map((_span, spanIndex) => `[v${spanIndex}][a${spanIndex}]`)
  .join("");
const joinedFilter = `${cutFilter};${cutInputs}concat=n=${shortCutSpans.length}:v=1:a=1[cv][ca]`;
const encodingArguments = [
  "-c:v",
  "libx264",
  "-preset",
  "slow",
  "-crf",
  "18",
  "-pix_fmt",
  "yuv420p",
  "-c:a",
  "aac",
  "-b:a",
  "192k",
  "-movflags",
  "+faststart",
];
execFileSync("ffmpeg", [
  "-y",
  "-loglevel",
  "error",
  "-i",
  trailerPath,
  "-filter_complex",
  `${joinedFilter};[cv]scale=1280:720:flags=lanczos[out]`,
  "-map",
  "[out]",
  "-map",
  "[ca]",
  ...encodingArguments,
  shortCutPath,
]);
execFileSync("ffmpeg", [
  "-y",
  "-loglevel",
  "error",
  "-i",
  trailerPath,
  "-i",
  uprightFramePath,
  "-filter_complex",
  `${joinedFilter};[cv]scale=1080:608:flags=lanczos,pad=1080:1920:0:656:color=${ink}[wide];` +
    "[wide][1:v]overlay=0:0[out]",
  "-map",
  "[out]",
  "-map",
  "[ca]",
  ...encodingArguments,
  uprightShortPath,
]);
rmSync(join(uprightFramePath, ".."), { recursive: true, force: true });
console.log("make_promo_trailer: store/promo-video.mp4 and store/promo-short.mp4, 15 seconds each");
