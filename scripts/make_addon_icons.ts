/**
 * Draws Plot Armor Images' icons (src/addon/icons/, the sizes its manifest asks for): Plot Armor's
 * own tile and shield, so the two read as one family in the toolbar, but the shield holds a
 * picture instead of two lines of text: an ink mountain under an amber sun, blurred, for the
 * pictures the add-on blurs. Same template as scripts/make_store_images.ts: a rounded ink square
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
      // The tile and the white shield, exactly as Plot Armor's.
      context.fillStyle = inkColor;
      context.beginPath();
      context.roundRect(16 * unit, 16 * unit, 96 * unit, 96 * unit, 22 * unit);
      context.fill();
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
      // The picture: a blurred amber sun, then an ink mountain with two peaks over it.
      context.save();
      context.fillStyle = amberColor;
      context.filter = `blur(${Math.max(0.5, 2.4 * unit)}px)`;
      context.beginPath();
      context.arc(71 * unit, 52 * unit, 7.5 * unit, 0, Math.PI * 2);
      context.fill();
      context.restore();
      context.fillStyle = inkColor;
      context.beginPath();
      context.moveTo(44 * unit, 76 * unit);
      context.lineTo(57 * unit, 56 * unit);
      context.lineTo(65 * unit, 67 * unit);
      context.lineTo(70 * unit, 61 * unit);
      context.lineTo(84 * unit, 76 * unit);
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
