/**
 * Reads what the content script left on a page: the elements carrying any of its classes, and the
 * labelled blocks that ended blurred.
 */
import type { Page } from "@playwright/test";

/** Waits until the page has loaded, nothing is pending, and a moment has passed for late scans. */
export async function waitForSettledPage(page: Page): Promise<void> {
  await page.waitForFunction(
    () => document.readyState === "complete" && document.querySelector(".sg-pending") === null,
  );
  await page.waitForTimeout(300);
}

/** Returns how many elements carry a class the content script writes. */
export async function countMarkedElements(page: Page): Promise<number> {
  return page.evaluate(
    () =>
      document.querySelectorAll(".sg-pending, .sg-clear, .sg-blur, .sg-revealed, .sg-off").length,
  );
}

/** Returns the labels of the page's labelled blocks that are blurred. */
export async function blurredLabels(page: Page): Promise<string[]> {
  return page.evaluate(() =>
    [...document.querySelectorAll("[data-eval-label]")]
      .filter((element) => element.closest(".sg-blur") !== null)
      .map((element) => element.getAttribute("data-eval-label") ?? ""),
  );
}
