/**
 * The keys of chrome.storage.local and the reads that check what they hold. Keys carry the neutral
 * `sg.` prefix, not the product's name, which is a placeholder (docs/PLAN.md).
 */

/** The ids of the packs the person blocks, in the order they were added. */
export const blockListStorageKey = "sg.blockList";
/** The merged terms of the blocked packs, written by the service worker. */
export const activeTermSetStorageKey = "sg.activeTermSet";

/** Returns the block list from a storage read, or an empty list when it is missing or malformed. */
export function blockListFrom(storedItems: Readonly<Record<string, unknown>>): string[] {
  const storedBlockList = storedItems[blockListStorageKey];
  return Array.isArray(storedBlockList) && storedBlockList.every((item) => typeof item === "string")
    ? storedBlockList
    : [];
}
