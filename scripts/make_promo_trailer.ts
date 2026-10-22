/**
 * Draws the promo trailer (store/promo-trailer.mp4, 38 seconds, 1920x1080, with music), for
 * YouTube and social posts. It opens on a spoiler being typed into an invented post; the real
 * extension blurs it as the character's name completes, on a hit in the music, three seconds in.
 * Then one scene a feature, each cut on a beat of the music (scripts/promo_music.ts): blocking a
 * show, a forum before and after, hover and reveal, the watched-up-to episode, hidden scores, the
 * other features, the privacy promise and the end card.
 *
 * Every shot of the extension is a screenshot of the built extension in Playwright's Chromium, on
 * invented pages (store/demo-post.html, store/demo-page.html, store/demo-scores.html), so no site's
 * content appears and nothing is drawn to look like the extension. The scenes are one page whose
 * animations are paused and set frame by frame, so the trailer is the same on every run:
 *
 *     npm run build && node scripts/make_promo_trailer.ts [--shots <directory>]
 *
 * --shots also saves the screenshots, to check them.
 */
import { execFileSync, spawn } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium, type Page } from "@playwright/test";
import { hookText, promoTimeline, renderPromoMusic, wavFile } from "./promo_music.ts";

const repositoryRoot = join(import.meta.dirname, "..");
const extensionDirectory = join(repositoryRoot, "dist");
const trailerPath = join(repositoryRoot, "store/promo-trailer.mp4");
const shotsArgument = process.argv.indexOf("--shots");
const shotsDirectory = shotsArgument >= 0 ? process.argv[shotsArgument + 1] : undefined;
const framesPerSecond = 30;
const ink = "#1d2a44";
const paper = "#f5f1e8";
const amber = "#e6a54a";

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
      `--disable-extensions-except=${extensionDirectory}`,
      `--load-extension=${extensionDirectory}`,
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
await popupPage.fill("#score-team", "Riverside FC");
await popupPage.click("#add-score-team");
await popupPage.waitForTimeout(300);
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

// The watched-up-to episode, on the blocked show's card.
await popupPage.fill("#watched-season-house-of-the-dragon", "2");
await popupPage.fill("#watched-episode-house-of-the-dragon", "4");
await popupPage.press("#watched-episode-house-of-the-dragon", "Tab");
await popupPage.waitForTimeout(400);
await popupPage.mouse.move(350, 750);
await popupPage.evaluate(() => window.scrollTo(0, 0));
const dragonCardSelector = "#blocked-packs > li:has(#remove-house-of-the-dragon)";
const dragonCardBox = await boxOf(popupPage, dragonCardSelector);
const watchedBox = await boxOf(popupPage, ".watched-through");
const watchedShot = kept(
  "watched",
  await popupPage.screenshot({
    clip: {
      x: dragonCardBox.x - 8,
      y: dragonCardBox.y - 8,
      width: dragonCardBox.width + 16,
      height: dragonCardBox.height + 16,
    },
  }),
);
await context.close();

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
const popupScale = 600 / popupCropHeight;
const popupPlace = { left: 1280 - 90 - 360 * popupScale, top: 60, scale: popupScale };
const forumPlace = { left: 190, top: 150, scale: 0.9 };
const watchedPlace = { left: 1280 - 90 - (dragonCardBox.width + 16) * 1.5, top: 120, scale: 1.5 };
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
const watchedRing = {
  ...onStage(
    { x: watchedBox.x - dragonCardBox.x + 8 - 6, y: watchedBox.y - dragonCardBox.y + 8 - 4 },
    watchedPlace,
  ),
  width: (watchedBox.width + 12) * watchedPlace.scale,
  height: (watchedBox.height + 8) * watchedPlace.scale,
};
const scoresRing = {
  ...onStage({ x: blurredResultBox.x - 10, y: blurredResultBox.y - 8 }, scoresPlace),
  width: (blurredResultBox.width + 20) * scoresPlace.scale,
  height: (blurredResultBox.height + 16) * scoresPlace.scale,
};
const featureChips = [
  "Trending shows, every day",
  "Strict mode for whole pages",
  "Block until a date",
  "Your own words",
  "Pick your shows in one tap",
  "Share packs with friends",
  "Sync across your computers",
  "Works on every site",
];
const privacyLines = [
  "No account.",
  "No AI.",
  "No tracking.",
  "Nothing you browse leaves your browser.",
];
// The shield of the icon (scripts/make_store_images.ts), drawn as a vector so it is sharp at any size.
const shieldSvg = `<svg viewBox="0 0 16 16" xmlns="http://www.w3.org/2000/svg">
  <defs><filter id="soft" x="-30%" y="-60%" width="160%" height="220%"><feGaussianBlur stdDeviation="0.55"/></filter></defs>
  <path d="M8 .5 14.5 2.6V7.8C14.5 11.6 11.8 14.2 8 15.5 4.2 14.2 1.5 11.6 1.5 7.8V2.6Z" fill="${ink}"/>
  <rect x="4.5" y="4.6" width="7" height="1.7" rx=".8" fill="${paper}"/>
  <rect x="4.5" y="8.2" width="7" height="2.4" rx="1" fill="${amber}" filter="url(#soft)"/>
</svg>`;
const cursorSvg = `<svg viewBox="0 0 20 28" width="30" height="42" xmlns="http://www.w3.org/2000/svg">
  <path d="M2 2v21l5.5-5.2 3.6 8.2 3.6-1.6-3.6-8.1H18Z" fill="#fff" stroke="#111" stroke-width="1.6" stroke-linejoin="round"/>
</svg>`;
const shotImage = (shot: Buffer, className: string, shotPlace: { scale: number }) =>
  `<img class="${className}" src="${shotSource(shot)}" style="width:${(shotWidth(shot) / 2) * shotPlace.scale}px" alt="">`;
/** Returns a PNG's width in pixels, from its header. */
function shotWidth(shot: Buffer): number {
  return shot.readUInt32BE(16);
}

const drawingBrowser = await chromium.launch({ channel: "chromium" });
const drawingPage = await drawingBrowser.newPage({
  viewport: { width: 1280, height: 720 },
  deviceScaleFactor: 1.5,
});
await drawingPage.setContent(`<!doctype html><html><head><style>
  * { box-sizing: border-box; }
  body { margin: 0; width: 1280px; height: 720px; overflow: hidden; background: ${paper}; color: ${ink};
    font-family: "Inter Display", "Inter", system-ui, sans-serif; }
  .scene { position: absolute; inset: 0; opacity: 0; overflow: hidden; }
  .dark { background: ${ink}; color: ${paper}; }
  .light { background: ${paper}; }
  .at { position: absolute; }
  .stack { position: absolute; }
  .stack > img { position: absolute; left: 0; top: 0; opacity: 0; }
  .title { font-size: 58px; font-weight: 800; letter-spacing: -0.02em; line-height: 1.08; }
  .sub { font-size: 27px; font-weight: 500; line-height: 1.35; color: #4a5266; }
  .dark .sub { color: #c9c4b8; }
  .centered { left: 0; right: 0; text-align: center; }
  .window { border-radius: 14px; overflow: hidden; box-shadow: 0 24px 60px rgba(16, 24, 40, .28); }
  .label { position: absolute; top: 16px; right: 16px; padding: 7px 16px; border-radius: 999px;
    font: 700 19px "Inter", system-ui, sans-serif; color: #fff; }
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
  .pop { opacity: 0; }
</style></head><body>
  <div class="scene dark" id="hook">
    <div class="at centered sub pop" id="hook-line" style="top:84px;font-size:30px">The morning after the finale…</div>
    <div class="stack" id="hook-card" style="left:${hookPlace.left}px;top:${hookPlace.top}px">
      ${hookShots.map((shot) => shotImage(shot, "hook-shot", hookPlace)).join("")}
      <div class="at pop" id="hook-shield" style="left:${980 * hookPlace.scale - 120}px;top:-34px;width:120px;height:120px">${shieldSvg}</div>
    </div>
    <div class="at centered title pop" id="hook-close" style="top:560px;font-size:76px;color:${amber}">That was close.</div>
    <div class="at" id="hook-flash" style="inset:0;background:#fff;opacity:0"></div>
  </div>
  <div class="scene light" id="logo">
    <div class="at pop" id="logo-shield" style="left:560px;top:150px;width:160px;height:160px">${shieldSvg}</div>
    <div class="at centered title pop" id="logo-name" style="top:340px;font-size:96px">Plot Armor</div>
    <div class="at centered sub pop" id="logo-promise" style="top:470px;font-size:34px">Spoilers blur before you read them.</div>
  </div>
  <div class="scene light" id="block">
    <div class="at" style="left:90px;top:250px;width:600px">
      <div class="title pop" id="block-title">Type a show.</div>
      <div class="sub pop" id="block-sub" style="margin-top:18px">Its characters, places and twists are covered.</div>
    </div>
    <div class="stack window" id="block-popup" style="left:${popupPlace.left}px;top:${popupPlace.top}px;width:${360 * popupScale}px;height:${popupCropHeight * popupScale}px">
      ${[popupShots[0], popupShots[typedTitle.length], popupShots.at(-1)].map((shot) => (shot === undefined ? "" : shotImage(shot, "popup-shot", popupPlace))).join("")}
    </div>
  </div>
  <div class="scene light" id="forum">
    <div class="at centered title" style="top:52px">Blurred before you read it.</div>
    <div class="stack window" style="left:${forumPlace.left}px;top:${forumPlace.top}px;width:900px;height:540px">
      <img src="${shotSource(forumBeforeShot)}" style="width:900px;opacity:1" alt="">
      <img id="forum-after" src="${shotSource(forumAfterShot)}" style="width:900px;opacity:1;clip-path:inset(0 100% 0 0)" alt="">
      <div class="at" id="forum-sweep" style="top:0;left:0;width:6px;height:540px;background:${amber};box-shadow:0 0 24px ${amber};opacity:0"></div>
      <span class="label pop" id="forum-before-label" style="background:#b4413c">Without Plot Armor</span>
      <span class="label pop" id="forum-after-label" style="background:${ink}">With Plot Armor</span>
    </div>
  </div>
  <div class="scene light" id="reveal">
    <div class="at centered title" style="top:52px">Hover to see why. Click to reveal.</div>
    <div class="stack window" style="left:${forumPlace.left}px;top:${forumPlace.top}px;width:900px;height:540px">
      ${shotImage(forumHoverShot, "reveal-shot", forumPlace)}${shotImage(forumRevealedShot, "reveal-shot", forumPlace)}
    </div>
  </div>
  <div class="scene light" id="watched">
    <div class="at" style="left:90px;top:230px;width:560px">
      <div class="title pop" id="watched-title">Mid-season? Set your episode.</div>
      <div class="sub pop" id="watched-sub" style="margin-top:18px">The names you have already met stop being blurred.</div>
    </div>
    <img class="at window pop" id="watched-card" src="${shotSource(watchedShot)}" style="left:${watchedPlace.left}px;top:${watchedPlace.top}px;width:${(shotWidth(watchedShot) / 2) * watchedPlace.scale}px" alt="">
    <div class="ring" id="watched-ring" style="left:${watchedRing.x}px;top:${watchedRing.y}px;width:${watchedRing.width}px;height:${watchedRing.height}px"></div>
  </div>
  <div class="scene light" id="scores">
    <div class="at centered title" style="top:44px">Hide scores until you've watched.</div>
    <div class="at centered sub" style="top:118px">Fixtures and news stay readable.</div>
    <img class="at window pop" id="scores-page" src="${shotSource(scoresShot)}" style="left:${scoresPlace.left}px;top:${scoresPlace.top}px;width:${1000 * scoresPlace.scale}px" alt="">
    <div class="ring" id="scores-ring" style="left:${scoresRing.x}px;top:${scoresRing.y}px;width:${scoresRing.width}px;height:${scoresRing.height}px"></div>
  </div>
  <div class="scene dark" id="features">
    <div class="at centered sub" style="top:70px;font-size:30px;color:${amber};font-weight:700">And more</div>
    ${featureChips.map((chip, chipIndex) => `<div class="chip" id="chip-${chipIndex}" style="left:${chipIndex % 2 === 0 ? 100 : 660}px;top:${150 + Math.floor(chipIndex / 2) * 112}px"><b>✓</b>${chip}</div>`).join("")}
  </div>
  <div class="scene dark" id="privacy">
    ${privacyLines.map((line, lineIndex) => `<div class="privacy" id="privacy-${lineIndex}" style="top:${150 + lineIndex * 112}px${lineIndex === privacyLines.length - 1 ? `;color:${amber};font-size:54px` : ""}">${line}</div>`).join("")}
  </div>
  <div class="scene light" id="end">
    <div class="at pop" id="end-shield" style="left:565px;top:110px;width:150px;height:150px">${shieldSvg}</div>
    <div class="at centered title pop" id="end-name" style="top:290px;font-size:92px">Plot Armor</div>
    <div class="at centered pop" id="end-store" style="top:430px">
      <span style="display:inline-block;background:${ink};color:${paper};border-radius:999px;padding:16px 34px;font-size:32px;font-weight:700">Free on the Chrome Web Store</span>
    </div>
  </div>
  <div class="cursor" id="cursor"><div id="cursor-press">${cursorSvg}</div></div>
</body></html>`);
await drawingPage.waitForLoadState("load");
await drawingPage.evaluate(
  ({ timeline, points }) => {
    const totalSeconds = timeline.totalSeconds;
    type Frame = { at: number } & Record<string, string | number>;
    /** Animates an element through frames at absolute times, holding the first and the last. */
    const animate = (selector: string, frames: readonly Frame[]): void => {
      const element = document.querySelector(selector);
      if (element === null) throw new Error(`make_promo_trailer: no ${selector} on the stage`);
      const keyframes: Keyframe[] = frames.map(({ at, ...properties }) => ({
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
    /** Moves the cursor along points at times, pressing it where a frame says. */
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
    const { blurSeconds, dropSeconds, featuresSeconds, privacySeconds, endCardSeconds } = timeline;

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
    pop("#hook-shield", blurSeconds + 0.05, "scale(.2) rotate(-20deg)");
    slam("#hook-close", blurSeconds + 0.2);

    // The name, on the drop.
    scene("#logo", dropSeconds, 6);
    pop("#logo-shield", dropSeconds, "scale(.3)");
    slam("#logo-name", dropSeconds + 0.08);
    pop("#logo-promise", dropSeconds + 0.5);

    // Blocking a show: the title typed, the cursor to Add, the click.
    scene("#block", 6, 10);
    pop("#block-title", 6.05);
    pop("#block-sub", 6.3);
    pop("#block-popup", 6, "translateX(60px)");
    sequence("#block-popup > img", [6, 6.7, 8.1]);
    const addPoint = points.addButton;
    cursorPath([
      { at: 6, x: addPoint.x + 160, y: addPoint.y + 200, shown: false },
      { at: 7.0, x: addPoint.x + 160, y: addPoint.y + 200, shown: false },
      { at: 7.1, x: addPoint.x + 160, y: addPoint.y + 200, shown: true },
      { at: 7.8, x: addPoint.x - 4, y: addPoint.y - 4, shown: true },
      { at: 9.999, x: addPoint.x - 4, y: addPoint.y - 4, shown: true },
      { at: 10, x: points.hovered.x, y: points.hovered.y, shown: false },
      // Hover and reveal: the cursor over the blurred post, then to "Show".
      { at: 14, x: points.hovered.x, y: points.hovered.y, shown: true },
      { at: 14.9, x: points.hovered.x, y: points.hovered.y, shown: true },
      { at: 15.5, x: points.show.x - 4, y: points.show.y - 4, shown: true },
      { at: 17.999, x: points.show.x - 4, y: points.show.y - 4, shown: true },
      { at: 18, x: points.show.x - 4, y: points.show.y - 4, shown: false },
    ]);
    animate("#cursor-press", [...press(8.05), ...press(15.85)]);

    // The forum before and after, the armor sweeping across it.
    scene("#forum", 10, 14);
    animate("#forum-before-label", [
      { at: 10.1, opacity: 0, transform: "translateY(28px) scale(.96)", easing: overshoot },
      { at: 10.38, opacity: 1, transform: "none" },
      { at: 11.1, opacity: 1, transform: "none" },
      { at: 11.2, opacity: 0, transform: "none" },
    ]);
    animate("#forum-after", [
      { at: 11.0, clipPath: "inset(0 100% 0 0)", easing: "cubic-bezier(.65,0,.35,1)" },
      { at: 11.7, clipPath: "inset(0 0% 0 0)" },
    ]);
    animate("#forum-sweep", [
      { at: 10.999, opacity: 0, transform: "translateX(0px)" },
      { at: 11.0, opacity: 1, transform: "translateX(0px)", easing: "cubic-bezier(.65,0,.35,1)" },
      { at: 11.7, opacity: 1, transform: "translateX(894px)" },
      { at: 11.9, opacity: 0, transform: "translateX(894px)" },
    ]);
    pop("#forum-after-label", 11.75);

    // Hover and reveal.
    scene("#reveal", 14, 18);
    sequence("#reveal .reveal-shot", [14, 15.9]);

    // The watched-up-to episode.
    scene("#watched", 18, 22);
    pop("#watched-title", 18.05);
    pop("#watched-sub", 18.3);
    pop("#watched-card", 18, "translateX(60px)");
    pop("#watched-ring", 18.9, "scale(1.15)");

    // Hidden scores.
    scene("#scores", 22, featuresSeconds);
    pop("#scores-page", 22.05);
    pop("#scores-ring", 22.9, "scale(1.15)");

    // The other features, one a beat.
    scene("#features", featuresSeconds, privacySeconds);
    document.querySelectorAll(".chip").forEach((_chip, chipIndex) => {
      pop(`#chip-${chipIndex}`, featuresSeconds + chipIndex * timeline.beatSeconds, "scale(.6)");
    });

    // The privacy promise, a line a second.
    scene("#privacy", privacySeconds, endCardSeconds);
    document.querySelectorAll(".privacy").forEach((_line, lineIndex) => {
      slam(`#privacy-${lineIndex}`, privacySeconds + lineIndex);
    });

    // The end card.
    scene("#end", endCardSeconds, totalSeconds);
    pop("#end-shield", endCardSeconds, "scale(.3)");
    slam("#end-name", endCardSeconds + 0.08);
    pop("#end-store", endCardSeconds + 0.5);

    for (const animation of document.getAnimations()) animation.pause();
  },
  {
    timeline: promoTimeline,
    points: { addButton: addButtonPoint, hovered: hoveredPoint, show: showPoint },
  },
);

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
    (frameIndex * 1000) / framesPerSecond,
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
