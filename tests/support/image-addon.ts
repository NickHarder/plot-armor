/**
 * What the image add-on's golden pages share: its service worker, found by the test build's fixed
 * id, and a signed daily file of Plot Armor's site served at its published address and downloaded
 * by the add-on, with the settings a page needs stored first.
 */
import type { BrowserContext, Worker } from "@playwright/test";
import { testExtensionIdOf } from "./build-test-extension.ts";

/** The alarm the add-on downloads its daily files on (src/addon/worker.ts). */
const dailyFilesAlarmName = "picture-references-download";

/** Returns the add-on's service worker, waiting for it to start. */
export async function imageAddonWorker(context: BrowserContext): Promise<Worker> {
  const addonId = testExtensionIdOf("image-addon");
  const isAddonWorker = (worker: Worker): boolean => new URL(worker.url()).host === addonId;
  return (
    context.serviceWorkers().find(isAddonWorker) ??
    (await context.waitForEvent("serviceworker", { predicate: isAddonWorker }))
  );
}

/** One signed file to serve at its published address, and where the add-on keeps it. */
export interface ServedSignedFile {
  readonly address: string;
  readonly text: string;
  readonly storageKey: string;
}

/**
 * Stores the settings, serves the file at its published address, and starts the add-on's daily
 * download until it has stored the file or the tries run out; returns whether it was stored. The
 * add-on's install handler may replace an early alarm with its own, so the alarm is set again on
 * each try.
 */
export async function downloadThroughImageAddon(
  context: BrowserContext,
  servedFile: ServedSignedFile,
  settingsToStore: Readonly<Record<string, unknown>>,
): Promise<boolean> {
  await context.route(servedFile.address, (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: servedFile.text,
      headers: { "access-control-allow-origin": "*" },
    }),
  );
  const addonWorker = await imageAddonWorker(context);
  for (let attempt = 0; attempt < 30; attempt += 1) {
    const isStored = await addonWorker
      .evaluate(
        async ({ settings, storageKey, alarmName }) => {
          const storageArea = globalThis.chrome?.storage?.local;
          if (storageArea === undefined) return false;
          await storageArea.set(settings);
          if (storageKey in (await storageArea.get(storageKey))) return true;
          await chrome.alarms.create(alarmName, { when: Date.now() + 50 });
          return false;
        },
        {
          settings: settingsToStore,
          storageKey: servedFile.storageKey,
          alarmName: dailyFilesAlarmName,
        },
      )
      .catch(() => false);
    if (isStored) return true;
    await new Promise((resolve) => setTimeout(resolve, 300));
  }
  return false;
}
