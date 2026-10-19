/**
 * RL-06: the Firefox build in the person's Firefox (129 or later), outside the gate until Firefox is
 * on every machine that runs it. Builds the add-on, installs it over WebDriver BiDi, adds a pack in
 * its popup, and reads the Game of Thrones golden page as GP-01 does in Chrome.
 *
 *     FIREFOX_BINARY=/path/to/firefox npm run check:firefox
 */
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync } from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "@playwright/test";
import { loadEvalCase, stringField, stringListField } from "../support/eval-cases.ts";
import { type FirefoxSession, launchFirefox } from "../support/firefox-bidi.ts";

const repositoryRoot = join(import.meta.dirname, "..", "..");
const firefoxCase = loadEvalCase("RL-06");
const geckoId = "spoiler-guard@shield-guard";
const addonUuid = "6f1c2a52-3c1e-4e0f-9a43-5d6b7e8f9a10";

/** Evaluates an expression in a browsing context and returns its value, awaiting a promise. */
async function evaluateIn(
  firefox: FirefoxSession,
  contextId: string,
  expression: string,
): Promise<unknown> {
  const evaluation = (await firefox.send("script.evaluate", {
    expression,
    target: { context: contextId },
    awaitPromise: true,
    resultOwnership: "none",
    serializationOptions: { maxObjectDepth: 4 },
  })) as { type: string; result?: { value?: unknown }; exceptionDetails?: { text?: string } };
  if (evaluation.type === "exception") {
    throw new Error(`the page threw: ${evaluation.exceptionDetails?.text ?? "?"}`);
  }
  return evaluation.result?.value;
}

/** Evaluates an expression until it is true, or fails after the timeout. */
async function waitUntilTrue(
  firefox: FirefoxSession,
  contextId: string,
  expression: string,
  timeoutMilliseconds = 10_000,
): Promise<void> {
  const deadline = Date.now() + timeoutMilliseconds;
  while (Date.now() < deadline) {
    if ((await evaluateIn(firefox, contextId, expression)) === true) return;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error(`never true: ${expression}`);
}

test(`${firefoxCase.id}: ${firefoxCase.statement}`, async () => {
  const firefoxBinary = process.env.FIREFOX_BINARY;
  if (firefoxBinary === undefined || firefoxBinary.length === 0) {
    throw new Error("set FIREFOX_BINARY to a Firefox 129 or later");
  }
  const firefoxBuild = join(mkdtempSync(join(tmpdir(), "spoiler-guard-firefox-build-")), "dist");
  const buildResult = spawnSync(
    process.execPath,
    [
      join(repositoryRoot, "scripts/build_extension.ts"),
      "--browser",
      "firefox",
      "--out",
      firefoxBuild,
    ],
    { stdio: "inherit" },
  );
  expect(buildResult.status).toBe(0);

  const pageHtml = readFileSync(
    join(repositoryRoot, stringField(firefoxCase.input, "page")),
    "utf8",
  );
  const pageServer = createServer((_request, response) => {
    response.writeHead(200, { "content-type": "text/html; charset=utf-8" });
    response.end(pageHtml);
  });
  await new Promise<void>((resolve) => pageServer.listen(0, "127.0.0.1", resolve));
  const pagePort = (pageServer.address() as AddressInfo).port;

  const firefox = await launchFirefox(firefoxBinary, { [geckoId]: addonUuid });
  try {
    const installed = (await firefox.send("webExtension.install", {
      extensionData: { type: "path", path: firefoxBuild },
    })) as { extension?: string };
    expect(installed.extension).toBe(geckoId);
    const tree = (await firefox.send("browsingContext.getTree", {})) as {
      contexts: { context: string }[];
    };
    const contextId = tree.contexts[0]?.context ?? "";

    await firefox.send("browsingContext.navigate", {
      context: contextId,
      url: `moz-extension://${addonUuid}/popup.html`,
      wait: "complete",
    });
    const popupEntry = stringField(firefoxCase.input, "popup_entry");
    await evaluateIn(
      firefox,
      contextId,
      `(() => { const entry = document.getElementById("pack-entry"); entry.value = ${JSON.stringify(popupEntry)}; entry.dispatchEvent(new Event("input")); document.getElementById("add-pack").click(); })()`,
    );
    await waitUntilTrue(
      firefox,
      contextId,
      `chrome.storage.local.get("sg.activeTermSet").then((stored) => JSON.stringify(stored).includes('"game-of-thrones"'))`,
    );

    await firefox.send("browsingContext.navigate", {
      context: contextId,
      url: `http://127.0.0.1:${pagePort}/got-forum-thread.html`,
      wait: "complete",
    });
    await waitUntilTrue(
      firefox,
      contextId,
      `document.querySelector(".sg-pending") === null && document.querySelector(".sg-blur") !== null`,
    );
    await new Promise((resolve) => setTimeout(resolve, 300));
    const blurredLabels = (await evaluateIn(
      firefox,
      contextId,
      `JSON.stringify([...document.querySelectorAll("[data-eval-label]")].filter((element) => element.closest(".sg-blur") !== null).map((element) => element.getAttribute("data-eval-label")))`,
    )) as string;
    const blurred = JSON.parse(blurredLabels) as string[];
    for (const label of stringListField(firefoxCase.expect, "blurred_labels")) {
      expect(blurred, label).toContain(label);
    }
    for (const label of stringListField(firefoxCase.expect, "visible_labels")) {
      expect(blurred, label).not.toContain(label);
    }
  } finally {
    await firefox.close();
    pageServer.close();
  }
});
