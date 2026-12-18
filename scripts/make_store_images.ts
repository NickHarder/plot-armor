/**
 * Draws the extension's icons (src/icons/, the sizes the manifest and the store ask for) and the
 * store listing's images (store/images/: five 1280x800 screenshots and the 440x280 promo tile, in the
 * family's shared frames of scripts/store_frames.ts), in
 * Playwright's Chromium with the built extension loaded. The icon is a shield holding one clear
 * line of text and one blurred, in amber: what the extension does (the design pass before the first
 * release). The screenshots show the extension on an invented page (store/demo-page.html), so no
 * site's content appears. It also draws the 1400x560 marquee tile. The promo videos, the trailer and its
 * 15-second cuts, are scripts/make_promo_trailer.ts. It rebuilds dist/ with the new icons:
 *
 *     node scripts/make_store_images.ts
 */
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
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
// The demo page as it reads without the extension, narrow, for the before-and-after pair, where two
// sit side by side.
const narrowPageSize = { width: 600, height: 470 };
const plainPage = await iconBrowser.newPage({ viewport: narrowPageSize });
await plainPage.setContent(readFileSync(join(repositoryRoot, "store/demo-page.html"), "utf8"));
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
// Plainlink, No Sale and Stand-In) and in the brand guide's order: the effect, before and after, the popup,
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
    "Read the thread without the twist.",
    null,
    cardPicture(shotAddress(blurredShot), 1120, pictureAreaHeightInPixels.headlineOnly),
  ),
);
await writeFrame(
  "screenshot-2-before-after.png",
  screenshotSizeInPixels,
  screenshotPage(
    fontFaceCss,
    "Same thread. No twist.",
    "Names, places and events from the shows you block blur before you read them.",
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
    "No account, no analytics, no server.",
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
await context.close();
console.log("make_store_images: icons in src/icons/, images in store/images/");
