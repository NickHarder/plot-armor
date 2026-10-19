/**
 * NG-01: the negative corpus. With every bundled pack active, at most 5% of the containers on the
 * innocent pages may be blurred: over-blocking is the failure people uninstall for.
 */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "@playwright/test";
import { bundledPacks } from "../../src/packs/bundled-packs.ts";
import { loadEvalCase, numberField, stringField } from "../support/eval-cases.ts";
import { addPacksThroughPopup, launchExtensionSession } from "../support/extension-session.ts";

const repositoryRoot = join(import.meta.dirname, "..", "..");
const fixtureOrigin = "https://forum.spoiler-guard.test";
const negativeCorpusCase = loadEvalCase("NG-01");

test(`${negativeCorpusCase.id}: ${negativeCorpusCase.statement}`, async () => {
  expect(stringField(negativeCorpusCase.input, "active_packs")).toBe("all-bundled-packs");
  const corpusDirectory = join(repositoryRoot, stringField(negativeCorpusCase.input, "corpus"));
  const pageFileNames = readdirSync(corpusDirectory).filter((fileName) =>
    fileName.endsWith(".html"),
  );
  const session = await launchExtensionSession();
  await session.context.route(`${fixtureOrigin}/**`, async (route) => {
    const requestedFileName = new URL(route.request().url()).pathname.slice(1);
    await route.fulfill(
      pageFileNames.includes(requestedFileName)
        ? {
            status: 200,
            contentType: "text/html; charset=utf-8",
            body: readFileSync(join(corpusDirectory, requestedFileName), "utf8"),
          }
        : { status: 404, body: "" },
    );
  });
  await addPacksThroughPopup(
    session,
    bundledPacks.map((pack) => ({
      popupEntry: pack.title,
      expectedTitle: pack.title,
      expectedPackId: pack.id,
    })),
  );
  const corpusPage = await session.context.newPage();
  const blurredTextsByPage: Record<string, string[]> = {};
  let containerTotal = 0; // summed over the corpus
  let blurredTotal = 0; // summed over the corpus
  for (const pageFileName of pageFileNames) {
    await corpusPage.goto(`${fixtureOrigin}/${pageFileName}`);
    await corpusPage.waitForFunction(
      () => document.readyState === "complete" && document.querySelector(".sg-pending") === null,
    );
    const pageCounts = await corpusPage.evaluate(() => {
      const containers = [...document.querySelectorAll("main p, main h1, main h2, main li")];
      const blurredContainers = containers.filter(
        (container) => container.closest(".sg-blur") !== null,
      );
      return {
        containerCount: containers.length,
        blurredTexts: blurredContainers.map((container) => container.textContent ?? ""),
      };
    });
    containerTotal += pageCounts.containerCount;
    blurredTotal += pageCounts.blurredTexts.length;
    if (pageCounts.blurredTexts.length > 0)
      blurredTextsByPage[pageFileName] = pageCounts.blurredTexts;
  }
  await session.context.close();
  console.log(
    `negative corpus: ${blurredTotal} of ${containerTotal} containers blurred`,
    blurredTextsByPage,
  );
  expect(containerTotal).toBeGreaterThanOrEqual(100);
  expect(blurredTotal / containerTotal).toBeLessThanOrEqual(
    numberField(negativeCorpusCase.expect, "max_blurred_container_share"),
  );
});
