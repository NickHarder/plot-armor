/**
 * Where the content script runs (DV-03): the service worker registers it, so the person's choice
 * decides it before any page starts. Normally every site; in sites-only mode only the adapter
 * sites; never the allow-listed banks, email and editors (src/content/allow-list.ts).
 */
import { siteAdapters } from "../adapters/site-adapter.ts";
import { allowListMatchPatterns } from "../content/allow-list.ts";

/** The id of the one registered content script. */
const contentScriptId = "spoiler-guard-content";

/** The adapter sites' match patterns, for sites-only mode. */
export const adapterMatchPatterns: readonly string[] = siteAdapters.flatMap((adapter) =>
  adapter.hostnames.map((hostname) => `*://${hostname}/*`),
);

/** Registers the content script for every site, or only the adapter sites in sites-only mode. */
export async function registerContentScript(sitesOnly: boolean): Promise<void> {
  const registration = {
    id: contentScriptId,
    js: ["content.js"],
    css: ["content.css"],
    matches: sitesOnly ? [...adapterMatchPatterns] : ["<all_urls>"],
    excludeMatches: [...allowListMatchPatterns],
    runAt: "document_start" as const,
    allFrames: false,
    persistAcrossSessions: true,
  };
  const registered = await chrome.scripting.getRegisteredContentScripts({ ids: [contentScriptId] });
  if (registered.length > 0) {
    await chrome.scripting.updateContentScripts([registration]);
  } else {
    await chrome.scripting.registerContentScripts([registration]);
  }
}
