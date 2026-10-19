/**
 * GP-09, the allow-list (the brief's safety guardrail): banks, email and document editors are never
 * marked, even when a page there names a blocked term; the same page on an ordinary host blurs.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "@playwright/test";
import { loadEvalCase, numberField, stringField, stringListField } from "../support/eval-cases.ts";
import { addPacksThroughPopup, launchExtensionSession } from "../support/extension-session.ts";
import { blurredLabels, countMarkedElements, waitForSettledPage } from "../support/page-marks.ts";

const repositoryRoot = join(import.meta.dirname, "..", "..");
const allowListCase = loadEvalCase("GP-09");

test(`${allowListCase.id}: ${allowListCase.statement}`, async () => {
  const session = await launchExtensionSession();
  const pageHtml = readFileSync(
    join(repositoryRoot, stringField(allowListCase.input, "page")),
    "utf8",
  );
  const allowListedAddresses = stringListField(allowListCase.input, "allow_listed_addresses");
  const ordinaryAddress = stringField(allowListCase.input, "ordinary_address");
  for (const address of [...allowListedAddresses, ordinaryAddress]) {
    await session.context.route(`${new URL(address).origin}/**`, (route) =>
      route.fulfill({ status: 200, contentType: "text/html; charset=utf-8", body: pageHtml }),
    );
  }
  await addPacksThroughPopup(session, [
    { popupEntry: "GoT", expectedTitle: "Game of Thrones", expectedPackId: "game-of-thrones" },
  ]);
  for (const address of allowListedAddresses) {
    const page = await session.context.newPage();
    await page.goto(address);
    await waitForSettledPage(page);
    expect(await countMarkedElements(page), address).toBe(
      numberField(allowListCase.expect, "allow_listed_marked_elements"),
    );
    await page.close();
  }
  const ordinaryPage = await session.context.newPage();
  await ordinaryPage.goto(ordinaryAddress);
  await waitForSettledPage(ordinaryPage);
  const ordinaryBlurred = await blurredLabels(ordinaryPage);
  await session.context.close();
  expect(ordinaryBlurred.sort()).toEqual(
    [...stringListField(allowListCase.expect, "ordinary_blurred_labels")].sort(),
  );
});
