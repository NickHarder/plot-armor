/**
 * Sync across a person's computers (UI-11), off by default. When it is on, the service worker
 * mirrors the person's choices between this device's storage and the browser's own sync storage
 * (Chrome sync or Firefox Sync, like bookmarks), so no server of the project's is involved. Only
 * choices are synced: the block list, the person's own terms, strict mode, block ends, watched
 * episodes and hidden score teams. The packs, the term set, the counts and the "Not a spoiler"
 * rules stay on the device. These functions are pure; src/worker/main.ts does the storage calls.
 */
import {
  blockExpiryStorageKey,
  blockListStorageKey,
  personalTermsStorageKey,
  scoreTeamsStorageKey,
  strictPacksStorageKey,
  watchedThroughStorageKey,
} from "./keys.ts";

/** Whether the person turned sync on, kept on this device only. */
export const syncEnabledStorageKey = "sg.syncEnabled";

/** The keys whose values are lists of strings. */
const listKeys: readonly string[] = [
  blockListStorageKey,
  personalTermsStorageKey,
  strictPacksStorageKey,
  scoreTeamsStorageKey,
];
/** The keys whose values are maps from a pack id to a value. */
const mapKeys: readonly string[] = [blockExpiryStorageKey, watchedThroughStorageKey];

/** Every key that is synced, and nothing else. */
export const syncedStorageKeys: readonly string[] = [
  blockListStorageKey,
  personalTermsStorageKey,
  strictPacksStorageKey,
  blockExpiryStorageKey,
  watchedThroughStorageKey,
  scoreTeamsStorageKey,
];

/** Returns whether a value is a list of strings. */
function isStringList(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((item) => typeof item === "string");
}

/** Returns whether a value is a plain object, as a map is stored. */
function isPlainMap(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * Returns the values both sides hold once sync is turned on: each list keeps the device's own
 * items first, then the synced ones it lacks; each map takes the synced entries, the device's own
 * winning where both have one. A malformed value on either side is ignored.
 */
export function mergeForFirstSync(
  deviceItems: Readonly<Record<string, unknown>>,
  syncedItems: Readonly<Record<string, unknown>>,
): Record<string, unknown> {
  const merged: Record<string, unknown> = {};
  for (const listKey of listKeys) {
    const deviceList = isStringList(deviceItems[listKey]) ? deviceItems[listKey] : undefined;
    const syncedList = isStringList(syncedItems[listKey]) ? syncedItems[listKey] : undefined;
    if (deviceList === undefined && syncedList === undefined) continue;
    merged[listKey] = [...new Set([...(deviceList ?? []), ...(syncedList ?? [])])];
  }
  for (const mapKey of mapKeys) {
    const deviceMap = isPlainMap(deviceItems[mapKey]) ? deviceItems[mapKey] : undefined;
    const syncedMap = isPlainMap(syncedItems[mapKey]) ? syncedItems[mapKey] : undefined;
    if (deviceMap === undefined && syncedMap === undefined) continue;
    merged[mapKey] = { ...syncedMap, ...deviceMap };
  }
  return merged;
}

/** Returns the synced values of one side that differ from the other side's, to copy across. */
export function changedSyncedValues(
  sourceItems: Readonly<Record<string, unknown>>,
  targetItems: Readonly<Record<string, unknown>>,
): Record<string, unknown> {
  const changed: Record<string, unknown> = {};
  for (const syncedKey of syncedStorageKeys) {
    if (!(syncedKey in sourceItems)) continue;
    if (JSON.stringify(sourceItems[syncedKey]) !== JSON.stringify(targetItems[syncedKey])) {
      changed[syncedKey] = sourceItems[syncedKey];
    }
  }
  return changed;
}
