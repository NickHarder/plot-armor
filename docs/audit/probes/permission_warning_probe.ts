/**
 * Audit probe, not product code: the install warnings Chromium shows for the manifests the plan
 * weighs, asked of Chromium itself through `chrome.management.getPermissionWarningsByManifest`.
 *
 * It loads a throwaway extension in Playwright's Chromium and, from its service worker, asks for the
 * warnings of four candidate manifests: content scripts on every site, content scripts on the four
 * adapter sites only, every site as an optional host permission, and every site plus `storage` and
 * `unlimitedStorage`. It prints one JSON report. Run from the repository's root:
 *
 *     NODE_PATH=$(npm root -g) node docs/audit/probes/permission_warning_probe.ts
 *
 * Finding CMP-02 cites its output.
 */
import { createRequire } from "node:module";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

/** The few Playwright calls this probe makes, typed here because the package is global, not a dependency. */
interface ProbeWorker {
  evaluate<Result>(workerFunction: string): Promise<Result>;
}
interface ProbeContext {
  serviceWorkers(): ProbeWorker[];
  waitForEvent(event: string): Promise<ProbeWorker>;
  close(): Promise<void>;
}
interface PlaywrightModule {
  chromium: {
    launchPersistentContext(userDataDir: string, options: Record<string, unknown>): Promise<ProbeContext>;
  };
}

const requireFromProbe = createRequire(import.meta.url);
const playwright: PlaywrightModule = requireFromProbe("playwright"); // global install, found through NODE_PATH

const extensionDirectory: string = mkdtempSync(join(tmpdir(), "audit-warning-extension-"));
const profileDirectory: string = mkdtempSync(join(tmpdir(), "audit-warning-profile-"));
writeFileSync(
  join(extensionDirectory, "manifest.json"),
  JSON.stringify({ manifest_version: 3, name: "audit warning probe", version: "0.0.1", permissions: ["management"], background: { service_worker: "worker.js" } }),
);
writeFileSync(join(extensionDirectory, "worker.js"), "self.addEventListener('install', () => {});\n");

const adapterSiteMatches: string[] = ["https://www.youtube.com/*", "https://www.reddit.com/*", "https://x.com/*", "https://www.google.com/*"];
const baseManifest = { manifest_version: 3, name: "candidate", version: "1.0.0" };
const candidateManifests: Record<string, Record<string, unknown>> = {
  contentScriptsOnEverySite: { ...baseManifest, permissions: ["storage"], content_scripts: [{ matches: ["<all_urls>"], js: ["content.js"], run_at: "document_start" }] },
  contentScriptsOnFourSites: { ...baseManifest, permissions: ["storage"], content_scripts: [{ matches: adapterSiteMatches, js: ["content.js"], run_at: "document_start" }] },
  everySiteAsOptional: { ...baseManifest, permissions: ["storage"], optional_host_permissions: ["<all_urls>"] },
  everySiteWithUnlimitedStorage: { ...baseManifest, permissions: ["storage", "unlimitedStorage"], content_scripts: [{ matches: ["<all_urls>"], js: ["content.js"], run_at: "document_start" }] },
};

const browserContext: ProbeContext = await playwright.chromium.launchPersistentContext(profileDirectory, {
  headless: true,
  channel: "chromium", // the headless shell does not load extensions; the full build does
  args: [`--disable-extensions-except=${extensionDirectory}`, `--load-extension=${extensionDirectory}`],
});
const existingWorkers: ProbeWorker[] = browserContext.serviceWorkers();
const extensionWorker: ProbeWorker = existingWorkers.length > 0 ? existingWorkers[0] : await browserContext.waitForEvent("serviceworker");
const warningsByCandidate: Record<string, string[]> = {};
for (const [candidateName, candidateManifest] of Object.entries(candidateManifests)) {
  warningsByCandidate[candidateName] = await extensionWorker.evaluate<string[]>(
    `chrome.management.getPermissionWarningsByManifest(${JSON.stringify(JSON.stringify(candidateManifest))})`,
  );
}
console.log(JSON.stringify({ warningsByCandidate }, null, 2));
await browserContext.close();
