/**
 * What the popup changes about a blocked title, all in chrome.storage.local: adding and removing it,
 * with everything stored about it, its strict mode, when its block ends, the episode watched up to
 * and the check-in. A removal hands back what it removed, so it can be undone whole.
 */
import {
  type BlockExpiry,
  type BlockExpiryMap,
  isBlockExpiryMap,
} from "../storage/block-expiry.ts";
import { isWatchedThroughMap, type WatchedThroughMap } from "../storage/episode-scope.ts";
import {
  blockExpiryStorageKey,
  blockListFrom,
  blockListStorageKey,
  checkInsStorageKey,
  importedPacksStorageKey,
  strictPacksStorageKey,
  stringListFrom,
  watchedThroughStorageKey,
} from "../storage/keys.ts";
import { type CheckIn, isCheckInList } from "./shared.ts";

/** Everything stored about one blocked title, as it was when it was removed. */
export interface RemovedTitle {
  readonly packId: string;
  /** Its place in the block list, so an undo puts it back where it was. */
  readonly listPosition: number;
  readonly isStrict: boolean;
  readonly expiry: BlockExpiry | undefined;
  readonly watchedEpisode: string | undefined;
  /** The pack itself when it came from a file, which its removal deletes. */
  readonly importedPackData: unknown;
}

/** Returns the stored ends of blocks, or none when nothing readable is stored. */
export function blockExpiriesFrom(storedItems: Readonly<Record<string, unknown>>): BlockExpiryMap {
  const storedExpiries: unknown = storedItems[blockExpiryStorageKey];
  return isBlockExpiryMap(storedExpiries) ? storedExpiries : {};
}

/** Returns the stored last watched episodes, or none when nothing readable is stored. */
export function watchedThroughFrom(
  storedItems: Readonly<Record<string, unknown>>,
): WatchedThroughMap {
  const storedWatched: unknown = storedItems[watchedThroughStorageKey];
  return isWatchedThroughMap(storedWatched) ? storedWatched : {};
}

/** Returns the stored imported packs as raw data, or none when nothing readable is stored. */
function importedPackDataFrom(storedItems: Readonly<Record<string, unknown>>): unknown[] {
  const storedPacks: unknown = storedItems[importedPacksStorageKey];
  return Array.isArray(storedPacks) ? storedPacks : [];
}

/** Returns the id a raw imported pack carries. */
function packIdOf(packData: unknown): unknown {
  return (packData as { id?: unknown } | null)?.id;
}

/** The keys that hold something about a blocked title. */
const titleStorageKeys = [
  blockListStorageKey,
  strictPacksStorageKey,
  blockExpiryStorageKey,
  importedPacksStorageKey,
  watchedThroughStorageKey,
];

/** Sets or clears (undefined) when a pack's block ends. */
export async function setBlockExpiry(
  packId: string,
  expiry: BlockExpiry | undefined,
): Promise<void> {
  const storedItems = await chrome.storage.local.get(blockExpiryStorageKey);
  const { [packId]: _replacedExpiry, ...otherExpiries } = blockExpiriesFrom(storedItems);
  await chrome.storage.local.set({
    [blockExpiryStorageKey]:
      expiry === undefined ? otherExpiries : { ...otherExpiries, [packId]: expiry },
  });
}

/** Turns strict mode on or off for a pack. */
export async function setStrictMode(packId: string, isStrict: boolean): Promise<void> {
  const storedItems = await chrome.storage.local.get(strictPacksStorageKey);
  const strictPackIds = stringListFrom(storedItems, strictPacksStorageKey).filter(
    (strictId) => strictId !== packId,
  );
  await chrome.storage.local.set({
    [strictPacksStorageKey]: isStrict ? [...strictPackIds, packId] : strictPackIds,
  });
}

let pendingWatchedWrite: Promise<void> = Promise.resolve(); // the tail of the episode writes

/**
 * Sets or clears (undefined) the last episode of a title the person has watched. Each write reads
 * the map and writes it back, so writes run one after another: two changes in quick succession
 * would otherwise both read the old map, and the slower would undo the faster.
 */
export function setWatchedThrough(packId: string, episode: string | undefined): Promise<void> {
  pendingWatchedWrite = pendingWatchedWrite.then(async () => {
    const storedItems = await chrome.storage.local.get(watchedThroughStorageKey);
    const { [packId]: _replacedEpisode, ...otherWatched } = watchedThroughFrom(storedItems);
    await chrome.storage.local.set({
      [watchedThroughStorageKey]:
        episode === undefined ? otherWatched : { ...otherWatched, [packId]: episode },
    });
  });
  return pendingWatchedWrite;
}

/** Removes a title and everything stored about it, and returns what it removed. */
export async function removeTitle(packId: string): Promise<RemovedTitle> {
  const storedItems = await chrome.storage.local.get(titleStorageKeys);
  const blockedPackIds = blockListFrom(storedItems);
  const strictPackIds = stringListFrom(storedItems, strictPacksStorageKey);
  const importedPacks = importedPackDataFrom(storedItems);
  const { [packId]: watchedEpisode, ...otherWatched } = watchedThroughFrom(storedItems);
  const { [packId]: expiry, ...otherExpiries } = blockExpiriesFrom(storedItems);
  await chrome.storage.local.set({
    [importedPacksStorageKey]: importedPacks.filter((packData) => packIdOf(packData) !== packId),
    [blockListStorageKey]: blockedPackIds.filter((blockedId) => blockedId !== packId),
    [strictPacksStorageKey]: strictPackIds.filter((strictId) => strictId !== packId),
    [blockExpiryStorageKey]: otherExpiries,
    [watchedThroughStorageKey]: otherWatched,
  });
  return {
    packId,
    listPosition: blockedPackIds.indexOf(packId),
    isStrict: strictPackIds.includes(packId),
    expiry,
    watchedEpisode,
    importedPackData: importedPacks.find((packData) => packIdOf(packData) === packId),
  };
}

/** Undoes a removal: the title is back in its place with everything it had. */
export async function restoreTitle(removedTitle: RemovedTitle): Promise<void> {
  const { packId, listPosition, isStrict, expiry, watchedEpisode, importedPackData } = removedTitle;
  const storedItems = await chrome.storage.local.get(titleStorageKeys);
  const otherPackIds = blockListFrom(storedItems).filter((blockedId) => blockedId !== packId);
  const strictPackIds = stringListFrom(storedItems, strictPacksStorageKey).filter(
    (strictId) => strictId !== packId,
  );
  const otherImportedPacks = importedPackDataFrom(storedItems).filter(
    (packData) => packIdOf(packData) !== packId,
  );
  // One write, so the service worker reads the pack and the block list together.
  await chrome.storage.local.set({
    [importedPacksStorageKey]:
      importedPackData === undefined
        ? otherImportedPacks
        : [...otherImportedPacks, importedPackData],
    [blockListStorageKey]: otherPackIds.toSpliced(Math.max(listPosition, 0), 0, packId),
    [strictPacksStorageKey]: isStrict ? [...strictPackIds, packId] : strictPackIds,
    [blockExpiryStorageKey]: {
      ...blockExpiriesFrom(storedItems),
      ...(expiry === undefined ? {} : { [packId]: expiry }),
    },
    [watchedThroughStorageKey]: {
      ...watchedThroughFrom(storedItems),
      ...(watchedEpisode === undefined ? {} : { [packId]: watchedEpisode }),
    },
  });
}

/** Records one check-in answer for a title, and returns whether its block ends with it. */
export async function recordCheckIn(packId: string, spoiled: boolean): Promise<boolean> {
  const storedItems = await chrome.storage.local.get([checkInsStorageKey, blockExpiryStorageKey]);
  const storedCheckIns: unknown = storedItems[checkInsStorageKey];
  const currentCheckIns = isCheckInList(storedCheckIns) ? storedCheckIns : [];
  const newCheckIn: CheckIn = { packId, spoiled, answeredAt: new Date().toISOString() };
  await chrome.storage.local.set({ [checkInsStorageKey]: [...currentCheckIns, newCheckIn] });
  return blockExpiriesFrom(storedItems)[packId]?.kind === "until-watched";
}
