/**
 * Probe, not product code (DV-03): can the golden tests grant an optional host permission? The
 * narrow install default of DV-03 asks for every site only as an optional permission, granted from
 * the popup; the golden pages run on test origins, so the switch needs the evals to grant it.
 *
 * It loads a throwaway extension with `optional_host_permissions: ["<all_urls>"]` and tries the
 * three routes open to Playwright: a click in the popup that calls `chrome.permissions.request`
 * (a real user gesture; Chromium then shows its native prompt), `chrome.developerPrivate`'s
 * `addHostPermission` from the chrome://extensions page, and its `hostAccess: "ON_ALL_SITES"`.
 * After each it asks the service worker whether every site is granted, and prints one JSON report.
 * Run from the repository's root:
 *
 *     node scripts/probes/optional_permission_probe.ts
 *
 * Run on 2026-10-19 in Playwright's Chromium 141: all three answered without an error, and none
 * granted the permission (the prompt waits for a click Playwright cannot make; developerPrivate
 * grants only hosts the manifest requires). DV-03 cites it.
 */
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium } from "@playwright/test";

const extensionDirectory = mkdtempSync(join(tmpdir(), "optional-permission-extension-"));
writeFileSync(
  join(extensionDirectory, "manifest.json"),
  JSON.stringify({
    manifest_version: 3,
    name: "optional permission probe",
    version: "1",
    permissions: ["storage"],
    host_permissions: ["*://*.youtube.com/*"],
    optional_host_permissions: ["<all_urls>"],
    action: { default_popup: "popup.html" },
    background: { service_worker: "worker.js" },
  }),
);
writeFileSync(join(extensionDirectory, "worker.js"), "// the probe asks this worker only\n");
writeFileSync(
  join(extensionDirectory, "popup.html"),
  '<button id="grant">grant</button><script src="popup.js"></script>',
);
writeFileSync(
  join(extensionDirectory, "popup.js"),
  `document.getElementById("grant").addEventListener("click", () => {
  chrome.permissions.request({ origins: ["<all_urls>"] }).then(
    (granted) => { document.title = "granted:" + granted; },
    (error) => { document.title = "error:" + error.message; },
  );
});`,
);

const context = await chromium.launchPersistentContext(
  mkdtempSync(join(tmpdir(), "optional-permission-profile-")),
  {
    channel: "chromium",
    args: [
      `--disable-extensions-except=${extensionDirectory}`,
      `--load-extension=${extensionDirectory}`,
    ],
  },
);
const serviceWorker =
  context.serviceWorkers()[0] ?? (await context.waitForEvent("serviceworker"));
const extensionId = new URL(serviceWorker.url()).host;
const isEverySiteGranted = (): Promise<boolean> =>
  serviceWorker.evaluate(() => chrome.permissions.contains({ origins: ["<all_urls>"] }));

const popupPage = await context.newPage();
await popupPage.goto(`chrome-extension://${extensionId}/popup.html`);
await popupPage.click("#grant");
await popupPage.waitForTimeout(3000);
const afterPopupRequest = {
  popupTitle: await popupPage.title(),
  granted: await isEverySiteGranted(),
};

const extensionsPage = await context.newPage();
await extensionsPage.goto(`chrome://extensions/?id=${extensionId}`);
await extensionsPage.waitForTimeout(1000);
const developerPrivateCall = (call: string): Promise<string> =>
  extensionsPage.evaluate(
    async ([callName, id]) => {
      const developerPrivate = (chrome as unknown as { developerPrivate: Record<string, Function> })
        .developerPrivate;
      try {
        if (callName === "addHostPermission") {
          await developerPrivate.addHostPermission?.(id, "<all_urls>");
        } else {
          await developerPrivate.updateExtensionConfiguration?.({
            extensionId: id,
            hostAccess: "ON_ALL_SITES",
          });
        }
        return "answered";
      } catch (error) {
        return `error: ${String(error)}`;
      }
    },
    [call, extensionId],
  );
const afterAddHostPermission = {
  answer: await developerPrivateCall("addHostPermission"),
  granted: await isEverySiteGranted(),
};
const afterOnAllSites = {
  answer: await developerPrivateCall("updateExtensionConfiguration"),
  granted: await isEverySiteGranted(),
};
await context.close();
console.log(
  JSON.stringify(
    {
      ranAt: new Date().toISOString(),
      chromium: context.browser()?.version() ?? "persistent context",
      afterPopupRequest,
      afterAddHostPermission,
      afterOnAllSites,
    },
    null,
    2,
  ),
);
