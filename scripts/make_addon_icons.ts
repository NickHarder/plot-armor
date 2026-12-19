/**
 * Draws Plot Armor Images' icons (src/addon/icons/, the sizes its manifest asks for): Plot Armor's
 * own icon, a little smaller, with an amber photo badge in the bottom-right corner, so it reads as
 * Plot Armor plus pictures (the owner's pick, option B, 2026-12-19). Same template as
 * scripts/make_store_images.ts: a rounded ink square
 * filling 96 of 128 pixels, 16 clear on every side.
 *
 *     node scripts/make_addon_icons.ts
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { chromium } from "@playwright/test";

const repositoryRoot = join(import.meta.dirname, "..");
const iconDirectory = join(repositoryRoot, "src/addon/icons");
const iconSizes = [16, 32, 48, 128] as const;
const ink = "#1d2a44";
const amber = "#e6a54a";

const browser = await chromium.launch({ channel: "chromium" });
const page = await browser.newPage();
mkdirSync(iconDirectory, { recursive: true });
for (const size of iconSizes) {
  const dataUrl = await page.evaluate(
    ({ iconSize, inkColor, amberColor }) => {
      const canvas = document.createElement("canvas");
      canvas.width = iconSize;
      canvas.height = iconSize;
      const context = canvas.getContext("2d");
      if (context === null) throw new Error("no 2D canvas");
      const unit = iconSize / 128;
      // The tile, as Plot Armor's.
      context.fillStyle = inkColor;
      context.beginPath();
      context.roundRect(16 * unit, 16 * unit, 96 * unit, 96 * unit, 22 * unit);
      context.fill();
      // Plot Armor's shield and its two lines, a little smaller and up and to the left, to make
      // room for the badge.
      context.save();
      context.translate(-5 * unit, -5 * unit);
      context.translate(64 * unit, 64 * unit);
      context.scale(0.88, 0.88);
      context.translate(-64 * unit, -64 * unit);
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
      context.fillStyle = inkColor;
      context.beginPath();
      context.roundRect(48 * unit, 51 * unit, 32 * unit, 8 * unit, 4 * unit);
      context.fill();
      context.fillStyle = amberColor;
      context.filter = `blur(${Math.max(0.5, 2.4 * unit)}px)`;
      context.beginPath();
      context.roundRect(48 * unit, 65 * unit, 32 * unit, 11 * unit, 5 * unit);
      context.fill();
      context.restore();
      // The badge: an amber photo with an ink mountain, ringed in ink so it stands off the shield.
      context.fillStyle = amberColor;
      context.strokeStyle = inkColor;
      context.lineWidth = 4 * unit;
      context.beginPath();
      context.roundRect(70 * unit, 72 * unit, 34 * unit, 30 * unit, 7 * unit);
      context.fill();
      context.stroke();
      context.fillStyle = inkColor;
      context.beginPath();
      context.moveTo(75 * unit, 96 * unit);
      context.lineTo(84 * unit, 83 * unit);
      context.lineTo(90 * unit, 90 * unit);
      context.lineTo(93 * unit, 86 * unit);
      context.lineTo(100 * unit, 96 * unit);
      context.closePath();
      context.fill();
      return canvas.toDataURL("image/png");
    },
    { iconSize: size, inkColor: ink, amberColor: amber },
  );
  writeFileSync(
    join(iconDirectory, `icon-${size}.png`),
    Buffer.from(dataUrl.replace(/^data:image\/png;base64,/, ""), "base64"),
  );
}
await browser.close();
