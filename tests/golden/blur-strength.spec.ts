/**
 * GP-29 and GP-30: a blur strong enough for what is behind it, on every layout, and blocks that
 * hold a text field or a quote beside the spoiler.
 */
import { expect, type Locator, type Page, test } from "@playwright/test";
import { loadEvalCase, numberField } from "../support/eval-cases.ts";
import {
  addPacksThroughPopup,
  type ExtensionSession,
  launchExtensionSession,
} from "../support/extension-session.ts";

const strengthCase = loadEvalCase("GP-29");
const partsCase = loadEvalCase("GP-30");
const pageAddress = "https://looks.plot-armor.test/";
const picture =
  "<svg xmlns='http://www.w3.org/2000/svg' width='800' height='600'><rect width='800' height='600'/></svg>";

let session: ExtensionSession;

/** Opens a page that holds this HTML. */
async function openPage(html: string): Promise<Page> {
  const page = await session.context.newPage();
  await page.route(`${pageAddress}**`, (route) => {
    const isPicture = route.request().url().endsWith(".svg");
    return route.fulfill({
      status: 200,
      contentType: isPicture ? "image/svg+xml" : "text/html; charset=utf-8",
      body: isPicture ? picture : `<!doctype html><title>Looks</title><body>${html}</body>`,
    });
  });
  await page.goto(pageAddress);
  return page;
}

/** Returns the radius an element is blurred by, in pixels, and 0 when nothing shows of a blur. */
function blurRadiusOf(locator: Locator): Promise<number> {
  return locator.evaluate((element) => {
    const { display, filter } = getComputedStyle(element);
    if (display === "contents") return 0;
    return Number(/blur\(([\d.]+)px\)/.exec(filter)?.[1] ?? 0);
  });
}

test.beforeAll(async () => {
  session = await launchExtensionSession();
  await addPacksThroughPopup(session, [
    {
      popupEntry: "GoT",
      expectedTitle: "Game of Thrones",
      expectedPackId: "game-of-thrones",
    },
  ]);
});

test.afterAll(async () => {
  await session.context.close();
});

test(`${strengthCase.id}: ${strengthCase.statement}`, async () => {
  const page = await openPage(`
    <style>
      #forced p { filter: none !important; }
      .slow { transition: all 60s; }
    </style>
    <ul><li id="headline" style="font-size: 10px">
      <div style="font-size: 44px">The Red Wedding</div></li></ul>
    <figure id="picture" style="font-size: 10px; width: 400px">
      <img src="/scene.svg" style="width: 400px; height: 300px">
      <figcaption>The Red Wedding</figcaption></figure>
    <p id="paragraph" style="color: teal">The Red Wedding</p>
    <p id="boxless" style="display: contents">The Red Wedding</p>
    <div id="forced"><p>The Red Wedding</p></div>
    <p id="inline" style="filter: none !important">The Red Wedding</p>
    <p id="slow" class="slow">The Red Wedding</p>`);
  await expect(page.locator(".sg-blur")).toHaveCount(7);
  const perFontSize = numberField(strengthCase.expect, "least_radius_per_font_size");
  const perPictureSide = numberField(strengthCase.expect, "least_radius_per_picture_side");
  await expect
    .poll(() => blurRadiusOf(page.locator("#headline")))
    .toBeGreaterThan(44 * perFontSize);
  await expect
    .poll(() => blurRadiusOf(page.locator("#picture")))
    .toBeGreaterThan(300 * perPictureSide);
  for (const block of ["#paragraph", "#boxless", "#forced p", "#inline", "#slow"]) {
    await expect
      .poll(() => blurRadiusOf(page.locator(block)), block)
      .toBeGreaterThan(16 * perFontSize);
  }
  // A paragraph's blur comes from the stylesheet alone: nothing is written on it.
  await expect(page.locator("#paragraph")).toHaveAttribute("style", "color: teal");

  for (const block of ["#headline", "#boxless", "#inline"]) await page.locator(block).click();
  await expect(page.locator("#headline")).toHaveAttribute("style", "font-size: 10px;");
  await expect(page.locator("#boxless")).toHaveAttribute("style", "display: contents;");
  await expect(page.locator("#inline")).toHaveAttribute("style", "filter: none !important;");
  await page.close();
});

test(`${partsCase.id}: ${partsCase.statement}`, async () => {
  const page = await openPage(`
    <article id="comment">
      <h3>The Red Wedding</h3>
      <div id="words">Still not over the Red Wedding.</div>
      <span id="innocent">Lovely weather.</span>
      <form><textarea id="reply"></textarea></form>
    </article>
    <div id="post">Long ago. ${"Some words of my own. ".repeat(100)}<br>
      <blockquote>What did you think?</blockquote>Then came the Red Wedding.</div>
    <div id="layout">Red Wedding <section>${"Other parts of the page. ".repeat(100)}</section></div>`);
  await expect(page.locator("#comment .sg-blur")).toHaveCount(
    numberField(partsCase.expect, "blurred_comment_parts"),
  );
  await expect(page.locator("#post")).toHaveClass(/sg-blur/);
  await expect(page.locator("#layout")).not.toHaveClass(/sg-blur/);
  await page.locator("#reply").fill("the Red Wedding was");
  await expect(page.locator("#comment")).not.toHaveClass(/sg-blur/);
  await expect(page.locator("#comment form")).not.toHaveClass(/sg-blur/);

  // The part is read again when it changes, and clears when it names nothing any more.
  await page.locator("#words").evaluate((words) => {
    words.textContent = "Lovely weather too.";
  });
  await expect(page.locator("#words")).not.toHaveClass(/sg-blur/);
  await page.close();
});
