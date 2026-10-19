/**
 * UI-02: the popup lookup, the hover reason and "Not a spoiler" each answer in under 100 ms,
 * measured inside the page that shows the answer, from the person's action to the change on screen.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "@playwright/test";
import { loadEvalCase, numberField, stringListField } from "../support/eval-cases.ts";
import { addPacksThroughPopup, launchExtensionSession } from "../support/extension-session.ts";
import { hoverCardTag, hoverLabel, pressHoverCardButton } from "../support/hover-card.ts";

const repositoryRoot = join(import.meta.dirname, "..", "..");
const fixtureOrigin = "https://forum.spoiler-guard.test";
const latencyCase = loadEvalCase("UI-02");

/** Installed in each page: records when the person acts and when the page shows the answer. */
function installLatencyRecorder(): void {
  const timings = { pointerOverAt: 0, cardShownAt: 0, clickAt: 0, unblurredAt: 0 };
  (window as unknown as { evalTimings: typeof timings }).evalTimings = timings;
  window.addEventListener(
    "pointerover",
    () => {
      if (timings.pointerOverAt === 0) timings.pointerOverAt = performance.now();
    },
    true,
  );
  window.addEventListener(
    "pointerdown",
    () => {
      timings.clickAt = performance.now();
    },
    true,
  );
  new MutationObserver((mutationRecords) => {
    for (const mutationRecord of mutationRecords) {
      for (const addedNode of mutationRecord.addedNodes) {
        if (
          addedNode instanceof Element &&
          addedNode.tagName === "SG-HOVER-CARD" &&
          timings.cardShownAt === 0
        ) {
          timings.cardShownAt = performance.now();
        }
      }
      const target = mutationRecord.target;
      if (
        mutationRecord.type === "attributes" &&
        target instanceof Element &&
        target.getAttribute("data-eval-label") === "daenerys-comment" &&
        !target.classList.contains("sg-blur") &&
        timings.clickAt > 0 &&
        timings.unblurredAt === 0
      ) {
        timings.unblurredAt = performance.now();
      }
    }
  }).observe(document, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ["class"],
  });
}

test(`${latencyCase.id}: ${latencyCase.statement}`, async () => {
  const actions = stringListField(latencyCase.input, "actions");
  expect(actions).toEqual([
    "popup-lookup:GoT",
    "hover:red-wedding-post",
    "not-a-spoiler:daenerys-comment",
  ]);
  const budgetMilliseconds = numberField(latencyCase.expect, "max_milliseconds_per_action");
  const session = await launchExtensionSession();
  const goldenPageHtml = readFileSync(
    join(repositoryRoot, "evals/pages/got-forum-thread.html"),
    "utf8",
  );
  await session.context.route(`${fixtureOrigin}/**`, (route) =>
    route.fulfill({ status: 200, contentType: "text/html; charset=utf-8", body: goldenPageHtml }),
  );

  const popupPage = await session.context.newPage();
  await popupPage.goto(`chrome-extension://${session.extensionId}/popup.html`);
  const lookupMilliseconds = await popupPage.evaluate(() => {
    const entryInput = document.getElementById("pack-entry") as HTMLInputElement;
    const lookupStart = performance.now();
    entryInput.value = "GoT";
    entryInput.dispatchEvent(new Event("input"));
    const resolved = (document.getElementById("pack-resolution")?.textContent ?? "").includes(
      "Game of Thrones",
    );
    return resolved ? performance.now() - lookupStart : Number.POSITIVE_INFINITY;
  });
  await popupPage.close();
  await addPacksThroughPopup(session, [
    { popupEntry: "GoT", expectedTitle: "Game of Thrones", expectedPackId: "game-of-thrones" },
  ]);

  await session.context.addInitScript(installLatencyRecorder);
  const goldenPage = await session.context.newPage();
  await goldenPage.goto(`${fixtureOrigin}/got-forum-thread.html`);
  await goldenPage.waitForFunction(
    () => document.querySelector(".sg-pending") === null && document.readyState === "complete",
  );
  await hoverLabel(goldenPage, "red-wedding-post");
  await goldenPage.mouse.move(1, 1);
  await expect(goldenPage.locator(hoverCardTag)).toHaveCount(0);
  await hoverLabel(goldenPage, "daenerys-comment");
  await pressHoverCardButton(goldenPage, "not-a-spoiler");
  await goldenPage.waitForFunction(
    () =>
      (window as unknown as { evalTimings: { unblurredAt: number } }).evalTimings.unblurredAt > 0,
  );
  const timings = await goldenPage.evaluate(
    () => (window as unknown as { evalTimings: Record<string, number> }).evalTimings,
  );
  await session.context.close();

  const hoverMilliseconds = (timings.cardShownAt ?? 0) - (timings.pointerOverAt ?? 0);
  const notASpoilerMilliseconds = (timings.unblurredAt ?? 0) - (timings.clickAt ?? 0);
  console.log(
    `latency: lookup ${lookupMilliseconds.toFixed(2)} ms, hover ${hoverMilliseconds.toFixed(2)} ms, not a spoiler ${notASpoilerMilliseconds.toFixed(2)} ms`,
  );
  expect(timings.pointerOverAt).toBeGreaterThan(0);
  expect(timings.clickAt).toBeGreaterThan(0);
  for (const measuredMilliseconds of [
    lookupMilliseconds,
    hoverMilliseconds,
    notASpoilerMilliseconds,
  ]) {
    expect(measuredMilliseconds).toBeGreaterThanOrEqual(0);
    expect(measuredMilliseconds).toBeLessThan(budgetMilliseconds);
  }
});
