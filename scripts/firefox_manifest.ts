/**
 * The Firefox manifest (RL-05): Chrome's, with the two differences Firefox needs. Firefox runs an
 * extension's background as an event page, not a service worker, so the same worker.js is listed
 * as a background script; and addons.mozilla.org needs a Gecko id, which keeps the add-on's storage
 * across updates, a declaration that no data is collected, and a minimum version: 140, the first
 * that reads that declaration (addons-linter warns below it) and the current extended-support
 * release. The same add-on runs on Firefox for Android, where people scroll most; Android reads
 * the data-collection declaration from 142, so that is its minimum. The daily file's ECDSA P-256
 * signature is verified with Web Crypto, which Firefox has long supported.
 */

/** The add-on's id on addons.mozilla.org; changing it after the first upload makes a new add-on. */
export const geckoAddonId = "plot-armor@plot-armor";

/** Returns the Firefox manifest for a Chrome manifest. */
export function firefoxManifestOf(
  chromeManifest: Record<string, unknown>,
): Record<string, unknown> {
  const { background: _serviceWorker, ...sharedKeys } = chromeManifest;
  return {
    ...sharedKeys,
    background: { scripts: ["worker.js"] },
    browser_specific_settings: {
      gecko: {
        id: geckoAddonId,
        strict_min_version: "140.0",
        data_collection_permissions: { required: ["none"] },
      },
      gecko_android: { strict_min_version: "142.0" },
    },
  };
}
