/**
 * The keys of chrome.storage.local and the reads that check what they hold. Keys carry the neutral
 * `sg.` prefix, not the product's name, which is a placeholder (docs/PLAN.md).
 */

/** The ids of the packs the person blocks, in the order they were added. */
export const blockListStorageKey = "sg.blockList";
/** The merged terms of the blocked packs, written by the service worker. */
export const activeTermSetStorageKey = "sg.activeTermSet";
/** The person's own terms, added in the popup; local edits win over the shared packs' linters. */
export const personalTermsStorageKey = "sg.personalTerms";
/** "Not a spoiler" rules (src/storage/allow-rules.ts), written by the service worker only. */
export const allowRulesStorageKey = "sg.allowRules";
/** The person's "I watched it — was I spoiled?" answers. */
export const checkInsStorageKey = "sg.checkIns";
/** The last good daily file's payload (src/download/daily-bundle.ts). */
export const trendingStorageKey = "sg.trending";
/** The person's own week (src/storage/weekly-counts.ts). */
export const weeklyCountsStorageKey = "sg.weeklyCounts";
/** Copies of the generated packs the person blocked, kept after they leave the daily file. */
export const keptPacksStorageKey = "sg.keptPacks";
/** The packs the person imported from files, as raw data, checked again when read (src/packs/pack-files.ts). */
export const importedPacksStorageKey = "sg.importedPacks";
/** Each blocked title's last watched episode (src/storage/episode-scope.ts). */
export const watchedThroughStorageKey = "sg.watchedThrough";
/** The teams whose scores the person hides until the game is marked watched (src/matcher/scores.ts). */
export const scoreTeamsStorageKey = "sg.scoreTeams";
/** When each blocked title's block ends (src/storage/block-expiry.ts). */
export const blockExpiryStorageKey = "sg.blockExpiry";
/** Sites-only mode: the content script runs on the adapter sites only (DV-03). */
export const sitesOnlyStorageKey = "sg.sitesOnly";
/** The ids of the blocked packs in strict mode, which blurs whole pages about them. */
export const strictPacksStorageKey = "sg.strictPacks";

/** Returns a stored list of strings, or an empty list when it is missing or malformed. */
export function stringListFrom(
  storedItems: Readonly<Record<string, unknown>>,
  storageKey: string,
): string[] {
  const storedList = storedItems[storageKey];
  return Array.isArray(storedList) && storedList.every((item) => typeof item === "string")
    ? storedList
    : [];
}

/** Returns the block list from a storage read, or an empty list when it is missing or malformed. */
export function blockListFrom(storedItems: Readonly<Record<string, unknown>>): string[] {
  const storedBlockList = storedItems[blockListStorageKey];
  return Array.isArray(storedBlockList) && storedBlockList.every((item) => typeof item === "string")
    ? storedBlockList
    : [];
}
