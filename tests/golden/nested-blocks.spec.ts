/**
 * GP-10, the walk's owners (src/content/walker.ts): a term blurs the nearest block of the text that
 * names it, and an outer block blurs only for its own text.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "@playwright/test";
import { loadEvalCase, stringField, stringListField } from "../support/eval-cases.ts";
import { addPacksThroughPopup, launchExtensionSession } from "../support/extension-session.ts";
import { blurredLabels, waitForSettledPage } from "../support/page-marks.ts";

const repositoryRoot = join(import.meta.dirname, "..", "..");
const nestedCase = loadEvalCase("GP-10");

test(`${nestedCase.id}: ${nestedCase.statement}`, async () => {
  const session = await launchExtensionSession();
  const pageHtml = readFileSync(
    join(repositoryRoot, stringField(nestedCase.input, "page")),
    "utf8",
  );
  await session.context.route("https://forum.spoiler-guard.test/**", (route) =>
    route.fulfill({ status: 200, contentType: "text/html; charset=utf-8", body: pageHtml }),
  );
  await addPacksThroughPopup(session, [
    { popupEntry: "GoT", expectedTitle: "Game of Thrones", expectedPackId: "game-of-thrones" },
  ]);
  const page = await session.context.newPage();
  await page.goto("https://forum.spoiler-guard.test/nested");
  await waitForSettledPage(page);
  const blurred = await blurredLabels(page);
  await session.context.close();
  expect([...blurred].sort()).toEqual(
    [...stringListField(nestedCase.expect, "blurred_labels")].sort(),
  );
  for (const clearLabel of stringListField(nestedCase.expect, "clear_labels")) {
    expect(blurred, clearLabel).not.toContain(clearLabel);
  }
});
