/**
 * Draws the extension's icons (src/icons/, the sizes the manifest and the store ask for) and the
 * store listing's images (store/images/: four 1280x800 screenshots and the 440x280 promo tile), in
 * Playwright's Chromium with the built extension loaded. The icons and the tile are placeholders
 * until the owner's name and design pass; the screenshots show the extension on an invented page
 * (store/demo-page.html), so no site's content appears. It rebuilds dist/ with the new icons:
 *
 *     node scripts/make_store_images.ts
 */
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium, type Page } from "@playwright/test";

const repositoryRoot = join(import.meta.dirname, "..");
const iconDirectory = join(repositoryRoot, "src/icons");
const imageDirectory = join(repositoryRoot, "store/images");
const extensionName = JSON.parse(readFileSync(join(repositoryRoot, "manifest.json"), "utf8"))
  .name as string;
const iconSizes = [16, 32, 48, 128] as const;
const ink = "#1d2a44";
const paper = "#f5f1e8";

/** Draws the icon at one size: a dark rounded square, a line of text and a blurred line under it. */
async function drawIcon(page: Page, size: number): Promise<Buffer> {
  const dataUrl = await page.evaluate(
    ({ iconSize, inkColor, paperColor }) => {
      const canvas = document.createElement("canvas");
      canvas.width = iconSize;
      canvas.height = iconSize;
      const context = canvas.getContext("2d");
      if (context === null) throw new Error("no 2D canvas");
      const unit = iconSize / 16;
      context.fillStyle = inkColor;
      context.beginPath();
      context.roundRect(0, 0, iconSize, iconSize, 3 * unit);
      context.fill();
      context.fillStyle = paperColor;
      context.fillRect(3 * unit, 4 * unit, 10 * unit, 2 * unit);
      context.filter = `blur(${Math.max(0.6, unit)}px)`;
      context.fillRect(3 * unit, 9 * unit, 10 * unit, 3 * unit);
      return canvas.toDataURL("image/png");
    },
    { iconSize: size, inkColor: ink, paperColor: paper },
  );
  return Buffer.from(dataUrl.replace(/^data:image\/png;base64,/, ""), "base64");
}

/** Frames a screenshot with a caption on a 1280x800 image. */
async function framed(page: Page, screenshot: Buffer, caption: string): Promise<Buffer> {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.setContent(`<!doctype html><html><body style="margin:0;width:1280px;height:800px;background:${paper};font:600 34px system-ui,sans-serif;color:${ink};display:flex;flex-direction:column;align-items:center;justify-content:center;gap:28px">
    <div>${caption}</div>
    <img src="data:image/png;base64,${screenshot.toString("base64")}" style="max-width:1120px;max-height:620px;box-shadow:0 8px 30px rgba(0,0,0,.18);border-radius:8px">
  </body></html>`);
  await page.waitForLoadState("load");
  return page.screenshot();
}

// The icons first, in a browser without the extension: the build needs them to load at all.
const iconBrowser = await chromium.launch({ channel: "chromium" });
const iconPage = await iconBrowser.newPage();
mkdirSync(iconDirectory, { recursive: true });
for (const size of iconSizes) {
  writeFileSync(join(iconDirectory, `icon-${size}.png`), await drawIcon(iconPage, size));
}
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
await welcomePage.setViewportSize({ width: 900, height: 700 });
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

writeFileSync(
  join(imageDirectory, "screenshot-1-blurred.png"),
  await framed(drawingPage, blurredShot, "Spoilers blur before you read them"),
);
writeFileSync(
  join(imageDirectory, "screenshot-2-why.png"),
  await framed(drawingPage, hoverShot, "Hover to see why, click to reveal"),
);
writeFileSync(
  join(imageDirectory, "screenshot-3-block.png"),
  await framed(drawingPage, popupShot, "Type a show's name; its characters are covered"),
);
writeFileSync(
  join(imageDirectory, "screenshot-4-welcome.png"),
  await framed(drawingPage, welcomeShot, "Pick your shows in one tap"),
);
await drawingPage.setViewportSize({ width: 440, height: 280 });
await drawingPage.setContent(`<!doctype html><html><body style="margin:0;width:440px;height:280px;background:${ink};color:${paper};font:700 40px system-ui,sans-serif;display:flex;flex-direction:column;justify-content:center;padding:0 36px;box-sizing:border-box">
  <div>${extensionName}</div>
  <div style="font-weight:400;font-size:20px;margin-top:10px">Blurs spoilers for the shows you choose. Nothing leaves your browser.</div>
</body></html>`);
writeFileSync(join(imageDirectory, "promo-tile-440x280.png"), await drawingPage.screenshot());
await context.close();
console.log("make_store_images: icons in src/icons/, images in store/images/");
