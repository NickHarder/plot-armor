/**
 * Draws the extension's icons (src/icons/, the sizes the manifest and the store ask for) and the
 * store listing's images (store/images/: five 1280x800 screenshots and the 440x280 promo tile, in the
 * family's shared frames of scripts/store_frames.ts), in
 * Playwright's Chromium with the built extension loaded. The icon is a shield holding one clear
 * line of text and one blurred, in amber: what the extension does (the design pass before the first
 * release). The screenshots show the extension on an invented page (store/demo-page.html), so no
 * site's content appears. It also draws the 1400x560 marquee tile, and the store's promo video
 * (store/promo-video.mp4, 19 seconds, 1280x720): a timeline of scenes made from the same shots,
 * rendered frame by frame at 30 frames a second and encoded with ffmpeg. It rebuilds dist/ with the
 * new icons:
 *
 *     node scripts/make_store_images.ts
 */
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium, type Page } from "@playwright/test";
import {
  beforeAfterPictures,
  cardPicture,
  type FamilyMember,
  familyClosingLine,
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
const iconDirectory = join(repositoryRoot, "src/icons");
const imageDirectory = join(repositoryRoot, "store/images");
const extensionName = JSON.parse(readFileSync(join(repositoryRoot, "manifest.json"), "utf8"))
  .name as string;
const iconSizes = [16, 32, 48, 128] as const;
const ink = "#1d2a44";
const paper = "#f5f1e8";
const amber = "#e6a54a";

/**
 * Draws the icon at one size, to the family's template (the brand guide's "Icon template"): a
 * rounded ink square filling 96 of 128 pixels, with 16 clear on every side, holding a white shield
 * with one clear line of text and one blurred, in amber: what the extension does.
 */
async function drawIcon(page: Page, size: number): Promise<Buffer> {
  const dataUrl = await page.evaluate(
    ({ iconSize, inkColor, amberColor }) => {
      const canvas = document.createElement("canvas");
      canvas.width = iconSize;
      canvas.height = iconSize;
      const context = canvas.getContext("2d");
      if (context === null) throw new Error("no 2D canvas");
      // A 128-unit grid, scaled to the size drawn.
      const unit = iconSize / 128;
      context.fillStyle = inkColor;
      context.beginPath();
      context.roundRect(16 * unit, 16 * unit, 96 * unit, 96 * unit, 22 * unit);
      context.fill();
      // The shield, white, inside the 64-unit box at the tile's centre: flat top, straight sides,
      // a curved point at the bottom.
      context.fillStyle = "#ffffff";
      context.beginPath();
      context.moveTo(64 * unit, 33 * unit);
      context.lineTo(91 * unit, 41.5 * unit);
      context.lineTo(91 * unit, 63 * unit);
      context.bezierCurveTo(91 * unit, 79 * unit, 80 * unit, 90 * unit, 64 * unit, 96 * unit);
      context.bezierCurveTo(48 * unit, 90 * unit, 37 * unit, 79 * unit, 37 * unit, 63 * unit);
      context.lineTo(37 * unit, 41.5 * unit);
      context.closePath();
      context.fill();
      // The clear line, in ink, and the blurred line under it, in amber.
      context.fillStyle = inkColor;
      context.beginPath();
      context.roundRect(48 * unit, 51 * unit, 32 * unit, 8 * unit, 4 * unit);
      context.fill();
      context.fillStyle = amberColor;
      context.filter = `blur(${Math.max(0.5, 2.4 * unit)}px)`;
      context.beginPath();
      context.roundRect(48 * unit, 65 * unit, 32 * unit, 11 * unit, 5 * unit);
      context.fill();
      return canvas.toDataURL("image/png");
    },
    { iconSize: size, inkColor: ink, amberColor: amber },
  );
  return Buffer.from(dataUrl.replace(/^data:image\/png;base64,/, ""), "base64");
}

// The icons first, in a browser without the extension: the build needs them to load at all.
const iconBrowser = await chromium.launch({ channel: "chromium" });
const iconPage = await iconBrowser.newPage();
mkdirSync(iconDirectory, { recursive: true });
for (const size of iconSizes) {
  writeFileSync(join(iconDirectory, `icon-${size}.png`), await drawIcon(iconPage, size));
}
// The demo page as it reads without the extension, for the video's "before".
const plainPage = await iconBrowser.newPage({ viewport: { width: 1000, height: 600 } });
await plainPage.setContent(readFileSync(join(repositoryRoot, "store/demo-page.html"), "utf8"));
const unblurredShot = await plainPage.screenshot();
// The same page narrower, for the before-and-after pair, where two sit side by side.
const narrowPageSize = { width: 600, height: 470 };
await plainPage.setViewportSize(narrowPageSize);
const unblurredNarrowShot = await plainPage.screenshot();
await iconBrowser.close();
execFileSync("node", [join(repositoryRoot, "scripts/build_extension.ts")], { stdio: "ignore" });

const extensionDirectory = join(repositoryRoot, "dist");
const context = await chromium.launchPersistentContext(
  mkdtempSync(join(tmpdir(), "plot-armor-images-")),
  {
    channel: "chromium",
    args: [
      `--disable-extensions-except=${extensionDirectory}`,
      `--load-extension=${extensionDirectory}`,
    ],
  },
);
const drawingPage = await context.newPage();
mkdirSync(imageDirectory, { recursive: true });

const serviceWorker = context.serviceWorkers()[0] ?? (await context.waitForEvent("serviceworker"));
const extensionId = new URL(serviceWorker.url()).host;
const forumHtml = readFileSync(join(repositoryRoot, "store/demo-page.html"), "utf8");
await context.route("https://forum.plot-armor.test/**", (route) =>
  route.fulfill({ status: 200, contentType: "text/html; charset=utf-8", body: forumHtml }),
);

const popupPage = await context.newPage();
// The popup is drawn at twice its size (a 720-pixel window, zoomed 2x, so it lays out as its
// usual 360 pixels) and cropped to the lookup and the block, so it reads clearly in a 1280x800
// frame instead of as a long, tiny strip.
await popupPage.setViewportSize({ width: 720, height: 1280 });
await popupPage.goto(`chrome-extension://${extensionId}/popup.html`);
await popupPage.fill("#pack-entry", "GoT");
await popupPage.click("#add-pack");
await popupPage.waitForFunction(async () =>
  JSON.stringify(await chrome.storage.local.get("sg.activeTermSet")).includes("game-of-thrones"),
);
await popupPage.fill("#pack-entry", "GoT");
await popupPage.evaluate(() => {
  document.documentElement.style.zoom = "2";
  (document.activeElement as HTMLElement | null)?.blur();
});
// The crop ends where the next section's heading begins.
const nextHeadingBox = await popupPage.locator("h2", { hasText: "Trending now" }).boundingBox();
const popupShot = await popupPage.screenshot({
  clip: { x: 0, y: 0, width: 720, height: Math.floor((nextHeadingBox?.y ?? 900) - 8) },
});

// The first-run page, which a fresh install opens: the welcome a new user sees.
const welcomeAddress = `chrome-extension://${extensionId}/welcome.html`;
const welcomePage =
  context.pages().find((page) => page.url() === welcomeAddress) ?? (await context.newPage());
if (welcomePage.url() !== welcomeAddress) await welcomePage.goto(welcomeAddress);
await welcomePage.setViewportSize({ width: 760, height: 560 });
await welcomePage.waitForSelector("#welcome-block-game-of-thrones");
await welcomePage.waitForTimeout(300);
const welcomeShot = await welcomePage.screenshot();

const forumPage = await context.newPage();
await forumPage.setViewportSize({ width: 1000, height: 600 });
await forumPage.goto("https://forum.plot-armor.test/weekend-tv-talk");
await forumPage.waitForFunction(() => document.querySelector(".sg-blur") !== null);
await forumPage.waitForTimeout(300);
const blurredShot = await forumPage.screenshot();
await forumPage.hover('[data-eval-label="spoiler-post"]');
await forumPage.waitForTimeout(600);
const hoverShot = await forumPage.screenshot();
await forumPage.mouse.move(0, 0);
await forumPage.setViewportSize(narrowPageSize);
await forumPage.waitForTimeout(600);
const blurredNarrowShot = await forumPage.screenshot();

// The store images, in the family's shared frames (scripts/store_frames.ts, the same file in
// Plainlink and No Sale) and in the brand guide's order: the effect, before and after, the popup,
// control, privacy; then the small tile and the marquee, name and icon only.
const shotAddress = (shot: Buffer): string => `data:image/png;base64,${shot.toString("base64")}`;
const largeIconPage = await context.newPage();
const largeIcon = await drawIcon(largeIconPage, 256);
await largeIconPage.close();
const plotArmor: FamilyMember = {
  name: extensionName,
  deepAccent: ink,
  iconDataUrl: shotAddress(largeIcon),
};
const fontFaceCss = familyFontFaceCss(repositoryRoot);
const framingBrowser = await chromium.launch({ channel: "chromium" });
const framingPage = await framingBrowser.newPage({ deviceScaleFactor: 1 });
/** Draws one frame at its size and writes it into store/images/. */
async function writeFrame(
  fileName: string,
  size: { readonly width: number; readonly height: number },
  pageHtml: string,
): Promise<void> {
  await framingPage.setViewportSize(size);
  await framingPage.setContent(pageHtml);
  await framingPage.evaluate(() => document.fonts.ready);
  writeFileSync(join(imageDirectory, fileName), await framingPage.screenshot());
}
await writeFrame(
  "screenshot-1-effect.png",
  screenshotSizeInPixels,
  screenshotPage(
    fontFaceCss,
    "Blur spoilers before you read them.",
    null,
    cardPicture(shotAddress(blurredShot), 1120, pictureAreaHeightInPixels.headlineOnly),
  ),
);
await writeFrame(
  "screenshot-2-before-after.png",
  screenshotSizeInPixels,
  screenshotPage(
    fontFaceCss,
    "Read the thread without the twist.",
    "Names, places and events from the shows you block blur on any page.",
    beforeAfterPictures(
      plotArmor,
      shotAddress(unblurredNarrowShot),
      shotAddress(blurredNarrowShot),
      pictureAreaHeightInPixels.withSubline,
    ),
  ),
);
await writeFrame(
  "screenshot-3-popup.png",
  screenshotSizeInPixels,
  screenshotPage(
    fontFaceCss,
    "Type a show. Spoilers blur.",
    null,
    cardPicture(shotAddress(popupShot), 640, pictureAreaHeightInPixels.headlineOnly),
  ),
);
await writeFrame(
  "screenshot-4-control.png",
  screenshotSizeInPixels,
  screenshotPage(
    fontFaceCss,
    "Hover to see why. Click to reveal.",
    "Mark it “Not a spoiler” and it stays visible from then on.",
    cardPicture(shotAddress(hoverShot), 1120, pictureAreaHeightInPixels.withSubline),
  ),
);
await writeFrame(
  "screenshot-5-privacy.png",
  screenshotSizeInPixels,
  screenshotPage(
    fontFaceCss,
    familyClosingLine,
    "No account, no tracking, no AI.",
    cardPicture(shotAddress(welcomeShot), 1000, pictureAreaHeightInPixels.withSubline),
  ),
);
await writeFrame(
  "promo-tile-440x280.png",
  smallTileSizeInPixels,
  smallTilePage(fontFaceCss, plotArmor),
);
await writeFrame(
  "marquee-tile-1400x560.png",
  marqueeTileSizeInPixels,
  marqueeTilePage(fontFaceCss, plotArmor, cardPicture(shotAddress(blurredShot), 700, 420)),
);
await framingBrowser.close();
const tileIcon = readFileSync(join(iconDirectory, "icon-128.png")).toString("base64");

// The promo video: six scenes on one timeline, every animation paused and set frame by frame, so
// the video is the same on every run and as sharp as a screenshot.
const videoSeconds = 19;
const framesPerSecond = 30;
const shotSource = (shot: Buffer): string => `data:image/png;base64,${shot.toString("base64")}`;
await drawingPage.setViewportSize({ width: 1280, height: 720 });
await drawingPage.setContent(`<!doctype html><html><head><style>
  ${fontFaceCss}
  body { margin: 0; width: 1280px; height: 720px; background: ${paper}; color: ${ink}; overflow: hidden;
    font-family: "Family Inter", sans-serif; }
  .scene { position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center;
    justify-content: center; gap: 26px; opacity: 0; }
  .title { font-size: 44px; font-weight: 800; text-align: center; }
  .sub { font-size: 26px; font-weight: 500; color: #4a5266; text-align: center; }
  .shot { width: 900px; border-radius: 12px; box-shadow: 0 14px 44px rgba(0,0,0,.2); }
  .stack { position: relative; width: 900px; height: 540px; }
  .stack img { position: absolute; inset: 0; }
  .label { position: absolute; top: 14px; right: 14px; padding: 6px 14px; border-radius: 999px;
    font: 700 18px "Family Inter", sans-serif; color: #fff; }
  .chips { display: flex; flex-direction: column; gap: 16px; }
  .chip { background: #fff; border: 1px solid #e4ded1; border-radius: 14px; padding: 16px 28px;
    font-size: 30px; font-weight: 650; opacity: 0; }
  .chip b { color: #d9902b; }
</style></head><body>
  <div class="scene" id="intro">
    <img src="data:image/png;base64,${tileIcon}" width="150" height="150" alt="">
    <div class="title" style="font-size:72px">${extensionName}</div>
    <div class="sub">Spoilers blur before you read them.</div>
  </div>
  <div class="scene" id="feed">
    <div class="title" style="position:relative;width:1200px;height:54px">
      <span id="feed-title-before" style="position:absolute;inset:0">You open a forum. Someone spoiled the finale.</span>
      <span id="feed-title-after" style="position:absolute;inset:0;opacity:0">Plot Armor blurred it before you read it.</span>
    </div>
    <div class="stack">
      <img class="shot" id="before" src="${shotSource(unblurredShot)}" alt="">
      <img class="shot" id="after" src="${shotSource(blurredShot)}" style="opacity:0" alt="">
      <span class="label" id="label-before" style="background:#b4413c">Without Plot Armor</span>
      <span class="label" id="label-after" style="background:#1d2a44;opacity:0">With Plot Armor</span>
    </div>
  </div>
  <div class="scene" id="why">
    <div class="title">Hover to see why. Click to reveal.</div>
    <img class="shot" src="${shotSource(hoverShot)}" alt="">
  </div>
  <div class="scene" id="block">
    <div class="title">Type “GoT”. Every name and twist is covered.</div>
    <img class="shot" src="${shotSource(popupShot)}" style="width:auto;height:520px" alt="">
  </div>
  <div class="scene" id="features">
    <div class="title">And more</div>
    <div class="chips">
      <div class="chip"><b>✓</b> Trending shows, blocked in one tap</div>
      <div class="chip"><b>✓</b> Strict mode for the episodes you have not seen</div>
      <div class="chip"><b>✓</b> Your own words, for anything a pack misses</div>
      <div class="chip"><b>✓</b> Chrome, Firefox and Firefox for Android</div>
    </div>
  </div>
  <div class="scene" id="outro">
    <img src="data:image/png;base64,${tileIcon}" width="130" height="130" alt="">
    <div class="title" style="font-size:64px">${extensionName}</div>
    <div class="sub">Free. No account. No tracking. No AI.</div>
  </div>
</body></html>`);
await drawingPage.waitForLoadState("load");
await drawingPage.evaluate((totalSeconds) => {
  const totalMilliseconds = totalSeconds * 1000;
  /** Fades an element in and out over a window of the timeline, in seconds. */
  const showDuring = (selector: string, startSeconds: number, endSeconds: number): void => {
    const element = document.querySelector(selector);
    if (element === null) return;
    const fade = 0.35 / totalSeconds;
    const start = startSeconds / totalSeconds;
    const end = endSeconds / totalSeconds;
    element.animate(
      [
        { opacity: 0, transform: "translateY(12px)", offset: 0 },
        { opacity: 0, transform: "translateY(12px)", offset: Math.max(0, start) },
        { opacity: 1, transform: "none", offset: Math.min(1, start + fade) },
        { opacity: 1, transform: "none", offset: Math.max(start + fade, end - fade) },
        { opacity: end >= 1 ? 1 : 0, transform: "none", offset: Math.min(1, end) },
        ...(end < 1 ? [{ opacity: 0, transform: "none", offset: 1 }] : []),
      ],
      { duration: totalMilliseconds, fill: "both" },
    );
  };
  showDuring("#intro", 0, 3.2);
  showDuring("#feed", 3.0, 8.0);
  showDuring("#feed-title-before", 3.0, 5.6);
  showDuring("#label-before", 3.0, 5.6);
  showDuring("#after", 5.4, 8.0);
  showDuring("#label-after", 5.4, 8.0);
  showDuring("#feed-title-after", 5.4, 8.0);
  showDuring("#why", 7.8, 11.2);
  showDuring("#block", 11.0, 14.4);
  showDuring("#features", 14.2, 16.9);
  document.querySelectorAll(".chip").forEach((_chip, chipIndex) => {
    showDuring(`.chip:nth-child(${chipIndex + 1})`, 14.5 + chipIndex * 0.4, 16.9);
  });
  showDuring("#outro", 16.7, totalSeconds);
  for (const animation of document.getAnimations()) animation.pause();
}, videoSeconds);
const frameDirectory = mkdtempSync(join(tmpdir(), "plot-armor-video-"));
const frameCount = videoSeconds * framesPerSecond;
for (let frameIndex = 0; frameIndex < frameCount; frameIndex += 1) {
  await drawingPage.evaluate(
    (timeMilliseconds) => {
      for (const animation of document.getAnimations()) animation.currentTime = timeMilliseconds;
    },
    (frameIndex * 1000) / framesPerSecond,
  );
  writeFileSync(
    join(frameDirectory, `frame-${String(frameIndex).padStart(4, "0")}.png`),
    await drawingPage.screenshot(),
  );
}
await context.close();
execFileSync(
  "ffmpeg",
  [
    "-y",
    "-loglevel",
    "error",
    "-framerate",
    String(framesPerSecond),
    "-i",
    join(frameDirectory, "frame-%04d.png"),
    "-c:v",
    "libx264",
    "-pix_fmt",
    "yuv420p",
    "-crf",
    "18",
    "-movflags",
    "+faststart",
    join(repositoryRoot, "store/promo-video.mp4"),
  ],
  { stdio: "inherit" },
);
rmSync(frameDirectory, { recursive: true, force: true });
console.log(
  "make_store_images: icons in src/icons/, images in store/images/, video in store/promo-video.mp4",
);
