/**
 * Starts Chromium with the unpacked test build of the extension (dist-test/, built by
 * tests/support/build-test-extension.ts with the test signing key), logs every request, and adds
 * packs through the real popup, so each golden-page test crosses the same layers a person does.
 */
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { type BrowserContext, chromium, expect, type Page } from "@playwright/test";
import { dailyBundleAddress } from "../../src/download/daily-bundle.ts";
import { testExtensionIdOf } from "./build-test-extension.ts";

const builtExtensionDirectory = join(import.meta.dirname, "..", "..", "dist-test");
const builtImageAddonDirectory = join(import.meta.dirname, "..", "..", "dist-addon-test");

/** What a session loads beside Plot Armor. */
export interface SessionOptions {
  /** Loads the test build of Plot Armor Images, the image add-on, too. */
  readonly withImageAddon?: boolean;
  /** Device pixels per CSS pixel, for sharp shots (the promo scripts ask for 2); 1 by default. */
  readonly deviceScaleFactor?: number;
}

/** A running browser with the extension loaded. */
export interface ExtensionSession {
  readonly context: BrowserContext;
  readonly extensionId: string;
  /** Every address any page or the service worker requested, in order. */
  readonly requestedAddresses: string[];
  /** Every request, with its method and the size of its body. */
  readonly requestRecords: RequestRecord[];
}

/** One request as the session logged it. */
export interface RequestRecord {
  readonly url: string;
  readonly method: string;
  readonly bodyBytes: number;
}

/** Launches Chromium with the extension and waits for its service worker. */
export async function launchExtensionSession(
  sessionOptions: SessionOptions = {},
): Promise<ExtensionSession> {
  const userDataDirectory = mkdtempSync(join(tmpdir(), "plot-armor-golden-"));
  const loadedDirectories = sessionOptions.withImageAddon
    ? `${builtExtensionDirectory},${builtImageAddonDirectory}`
    : builtExtensionDirectory;
  const context = await chromium.launchPersistentContext(userDataDirectory, {
    channel: "chromium",
    deviceScaleFactor: sessionOptions.deviceScaleFactor ?? 1,
    args: [
      `--disable-extensions-except=${loadedDirectories}`,
      `--load-extension=${loadedDirectories}`,
    ],
  });
  const requestedAddresses: string[] = [];
  const requestRecords: RequestRecord[] = [];
  context.on("request", (request) => {
    requestedAddresses.push(request.url());
    requestRecords.push({
      url: request.url(),
      method: request.method(),
      bodyBytes: request.postDataBuffer()?.length ?? 0,
    });
  });
  // The test build's manifest key fixes Plot Armor's id; its worker is waited for by that id.
  const extensionId = testExtensionIdOf("plot-armor");
  const isPlotArmorWorker = (worker: { url(): string }): boolean =>
    new URL(worker.url()).host === extensionId;
  if (!context.serviceWorkers().some(isPlotArmorWorker)) {
    await context.waitForEvent("serviceworker", { predicate: isPlotArmorWorker });
  }
  return { context, extensionId, requestedAddresses, requestRecords };
}

/** One pack to add: what the person types, and the title and id it must resolve to. */
export interface PackToAdd {
  readonly popupEntry: string;
  readonly expectedTitle: string;
  readonly expectedPackId: string;
}

/** Returns the address of the settings page, where the popup's longer settings live. */
export function settingsAddress(session: ExtensionSession): string {
  return `chrome-extension://${session.extensionId}/settings.html`;
}

/**
 * Opens a blocked title's "Options" fold in the popup, where its strict switch, its end, the
 * episode watched up to, its terms, its export and the check-in are, as a person clicks it open.
 */
export async function openPackOptions(popupPage: Page, packId: string): Promise<void> {
  const optionsFold = popupPage.locator(`#options-${packId}`);
  if ((await optionsFold.getAttribute("open")) === null) {
    await optionsFold.locator("summary").click();
  }
}

/** Types each entry into the popup, checks what it resolved to, adds it, and waits for the merge. */
export async function addPacksThroughPopup(
  session: ExtensionSession,
  packsToAdd: readonly PackToAdd[],
): Promise<void> {
  const popupPage = await session.context.newPage();
  await popupPage.goto(`chrome-extension://${session.extensionId}/popup.html`);
  for (const packToAdd of packsToAdd) {
    await popupPage.fill("#pack-entry", packToAdd.popupEntry);
    await expect(popupPage.locator("#pack-resolution")).toContainText(packToAdd.expectedTitle);
    await expect(popupPage.locator("#pack-resolution")).toContainText(/\d+ terms/);
    await popupPage.click("#add-pack");
    await expect(popupPage.locator("#blocked-packs")).toContainText(packToAdd.expectedTitle);
  }
  const expectedPackIds = packsToAdd.map((packToAdd) => packToAdd.expectedPackId);
  await popupPage.waitForFunction(async (packIds) => {
    const stored = await chrome.storage.local.get("sg.activeTermSet");
    const storedText = JSON.stringify(stored);
    return packIds.every((packId) => storedText.includes(`"${packId}"`));
  }, expectedPackIds);
  await popupPage.close();
}

/** Serves the signed daily file, waits for the worker's install handler, and starts the download. */
export async function downloadDailyFile(
  session: ExtensionSession,
  bundleText: string,
): Promise<void> {
  await session.context.route(dailyBundleAddress, (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: bundleText,
      headers: { "access-control-allow-origin": "*" },
    }),
  );
  const serviceWorker =
    session.context.serviceWorkers()[0] ?? (await session.context.waitForEvent("serviceworker"));
  // Wait until the worker's install handler has run: it schedules the daily alarm too, and would
  // otherwise replace the one set here with its usual one-minute delay.
  // Right after launch the worker can be evaluated before its global scope is ready (chrome.storage,
  // and even setTimeout, still undefined), so each check is one short evaluation, retried from here.
  let isInstalled = false;
  for (let attempt = 0; attempt < 100 && !isInstalled; attempt += 1) {
    isInstalled = await serviceWorker
      .evaluate(async () => {
        const storageArea = globalThis.chrome?.storage?.local;
        return (
          storageArea !== undefined &&
          "sg.activeTermSet" in (await storageArea.get("sg.activeTermSet"))
        );
      })
      .catch(() => false);
    if (!isInstalled) await new Promise((resolve) => setTimeout(resolve, 50));
  }
  if (!isInstalled) throw new Error("the extension's service worker never finished installing");
  await serviceWorker.evaluate(() =>
    chrome.alarms.create("daily-download", { when: Date.now() + 50 }),
  );
}
