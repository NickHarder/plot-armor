/**
 * Where the content script runs (DV-03): the service worker registers it, so the person's choice
 * decides it before any page starts. Normally every site; in sites-only mode only the adapter
 * sites; never the allow-listed banks, email and editors (src/content/allow-list.ts).
 */
import { siteAdapters } from "../adapters/site-adapter.ts";
import { allowListMatchPatterns, isAllowListedAddress } from "../content/allow-list.ts";

/** The id of the one registered content script. */
const contentScriptId = "plot-armor-content";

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
    // Comment boxes and embedded posts are frames of other sites. In sites-only mode a frame's own
    // address says nothing about the page it is in, so only pages run.
    allFrames: !sitesOnly,
    // Frames a page writes itself (about:blank, srcdoc) have no address of their own to match.
    matchOriginAsFallback: !sitesOnly,
    persistAcrossSessions: true,
  };
  const registered = await chrome.scripting.getRegisteredContentScripts({ ids: [contentScriptId] });
  if (registered.length > 0) {
    await chrome.scripting.updateContentScripts([registration]);
  } else {
    await chrome.scripting.registerContentScripts([registration]);
  }
}

/**
 * Runs the content script in the tabs already open when the extension is installed: Chrome only
 * runs it in pages loaded afterwards, so the first title blocked would not blur the page the
 * person came from (GP-21). A tab that refuses, such as a browser page, is passed over.
 */
export async function protectOpenTabs(): Promise<void> {
  const openTabs = await chrome.tabs.query({ url: ["http://*/*", "https://*/*"] });
  await Promise.all(
    openTabs.map(async (openTab) => {
      if (openTab.id === undefined || isAllowListedAddress(openTab.url ?? "")) return;
      // Top frame only: allFrames: true would inject CSS into allow-listed child frames (such as
      // embedded payment iframes) on tabs that were already open before install.
      const target = { tabId: openTab.id };
      try {
        await chrome.scripting.insertCSS({ target, files: ["content.css"] });
        await chrome.scripting.executeScript({ target, files: ["content.js"] });
      } catch {
        // The tab closed, or is a page no extension may touch.
      }
    }),
  );
}
