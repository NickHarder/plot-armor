/**
 * GP-13, images (src/content/walker.ts): an image blurs for the words around it, and stays clear
 * when they are innocent.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "@playwright/test";
import { loadEvalCase, stringField, stringListField } from "../support/eval-cases.ts";
import { addPacksThroughPopup, launchExtensionSession } from "../support/extension-session.ts";
import { blurredLabels, waitForSettledPage } from "../support/page-marks.ts";

const repositoryRoot = join(import.meta.dirname, "..", "..");
const imagesCase = loadEvalCase("GP-13");

test(`${imagesCase.id}: ${imagesCase.statement}`, async () => {
  const session = await launchExtensionSession();
  const pageHtml = readFileSync(
    join(repositoryRoot, stringField(imagesCase.input, "page")),
    "utf8",
  );
  await session.context.route("https://forum.plot-armor.test/**", (route) =>
    route.fulfill({ status: 200, contentType: "text/html; charset=utf-8", body: pageHtml }),
  );
  await addPacksThroughPopup(session, [
    { popupEntry: "GoT", expectedTitle: "Game of Thrones", expectedPackId: "game-of-thrones" },
  ]);
  const page = await session.context.newPage();
  await page.goto("https://forum.plot-armor.test/images");
  await waitForSettledPage(page);
  const blurred = await blurredLabels(page);
  await session.context.close();
  expect([...blurred].sort()).toEqual(
    [...stringListField(imagesCase.expect, "blurred_labels")].sort(),
  );
  for (const clearLabel of stringListField(imagesCase.expect, "clear_labels")) {
    expect(blurred, clearLabel).not.toContain(clearLabel);
  }
});
