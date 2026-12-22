/**
 * The service worker: merges the blocked packs (bundled or generated) and the person's own terms
 * into one active term set whenever any of them changes, stores "Not a spoiler" rules and the week's counts that content
 * scripts send (each message checked, trust boundary TB-02), registers the content script where the
 * person's sites-only choice says (DV-03), and marks a tab's toolbar icon when
 * its content script failed open. Its one network request is the daily download, on a timer
 * (src/worker/download.ts).
 */
import { withWordCodes } from "../matcher/matcher.ts";
import { mergeActivePacks } from "../packs/active-term-set.ts";
import { availablePacksFrom, packDataToKeep } from "../packs/available-packs.ts";
import { type AllowRule, allowRuleLimit, isAllowRuleList } from "../storage/allow-rules.ts";
import { isBlockExpiryMap, nextExpiryTime, unexpiredBlockList } from "../storage/block-expiry.ts";
import { isWatchedThroughMap } from "../storage/episode-scope.ts";
import {
  activeTermSetStorageKey,
  allowRulesStorageKey,
  blockExpiryStorageKey,
  blockListFrom,
  blockListStorageKey,
  importedPacksStorageKey,
  keptPacksStorageKey,
  personalTermsStorageKey,
  scoreTeamsStorageKey,
  sitesOnlyStorageKey,
  strictPacksStorageKey,
  stringListFrom,
  trendingStorageKey,
  watchedThroughStorageKey,
  weeklyCountsStorageKey,
} from "../storage/keys.ts";
import { pausedEverywhereStorageKey } from "../storage/pause.ts";
import {
  changedSyncedValues,
  mergeForFirstSync,
  syncEnabledStorageKey,
  syncedStorageKeys,
} from "../storage/sync.ts";
import { addToWeeklyCounts, emptyWeeklyCounts, isWeeklyCounts } from "../storage/weekly-counts.ts";
import { isActiveTermsRequest, isCompanionSender, readActiveTermsAnswer } from "./companion.ts";
import { protectOpenTabs, registerContentScript } from "./content-scripts.ts";
import { dailyDownloadAlarmName, runDailyDownload } from "./download.ts";
import {
  type AddAllowRuleMessage,
  type CountMessage,
  isAddAllowRuleMessage,
  isCountMessage,
  isProtectionFailedMessage,
} from "./messages.ts";

/**
 * Reads the block list, the personal terms, the strict list and the available packs (imported
 * ones included), keeps a copy
 * of each blocked generated pack, and writes the merged active term set.
 */
async function refreshActiveTermSet(): Promise<void> {
  const storedItems = await chrome.storage.local.get([
    blockListStorageKey,
    personalTermsStorageKey,
    strictPacksStorageKey,
    trendingStorageKey,
    keptPacksStorageKey,
    importedPacksStorageKey,
    blockExpiryStorageKey,
    watchedThroughStorageKey,
    scoreTeamsStorageKey,
  ]);
  const storedExpiries: unknown = storedItems[blockExpiryStorageKey];
  const expiries = isBlockExpiryMap(storedExpiries) ? storedExpiries : {};
  const now = new Date();
  const listedPackIds = blockListFrom(storedItems);
  const blockedPackIds = unexpiredBlockList(listedPackIds, expiries, now);
  if (blockedPackIds.length < listedPackIds.length) {
    // A block whose end has passed leaves the block list, its end and strict mode with it.
    const endedPackIds = listedPackIds.filter((packId) => !blockedPackIds.includes(packId));
    await chrome.storage.local.set({
      [blockListStorageKey]: blockedPackIds,
      [blockExpiryStorageKey]: Object.fromEntries(
        Object.entries(expiries).filter(([packId]) => !endedPackIds.includes(packId)),
      ),
      [strictPacksStorageKey]: stringListFrom(storedItems, strictPacksStorageKey).filter(
        (packId) => !endedPackIds.includes(packId),
      ),
    });
  }
  const nextEnd = nextExpiryTime(blockedPackIds, expiries, now);
  if (nextEnd === undefined) {
    await chrome.alarms.clear(blockExpiryAlarmName);
  } else {
    await chrome.alarms.create(blockExpiryAlarmName, { when: nextEnd });
  }
  const storedTrending: unknown = storedItems[trendingStorageKey];
  const storedKeptPacks: unknown = storedItems[keptPacksStorageKey];
  const storedWatchedThrough: unknown = storedItems[watchedThroughStorageKey];
  const activeTermSet = mergeActivePacks(
    availablePacksFrom(storedTrending, storedKeptPacks, storedItems[importedPacksStorageKey]),
    blockedPackIds,
    stringListFrom(storedItems, personalTermsStorageKey),
    stringListFrom(storedItems, strictPacksStorageKey),
    isWatchedThroughMap(storedWatchedThrough) ? storedWatchedThrough : {},
    stringListFrom(storedItems, scoreTeamsStorageKey),
  );
  await chrome.storage.local.set({
    [activeTermSetStorageKey]: withWordCodes(activeTermSet),
    [keptPacksStorageKey]: packDataToKeep(blockedPackIds, storedTrending, storedKeptPacks),
  });
}

/** Stores a "Not a spoiler" rule once, keeping at most the newest allowRuleLimit rules. */
async function storeAllowRule(message: AddAllowRuleMessage): Promise<void> {
  const storedItems = await chrome.storage.local.get(allowRulesStorageKey);
  const storedRules: unknown = storedItems[allowRulesStorageKey];
  const currentRules = isAllowRuleList(storedRules) ? storedRules : [];
  const isAlreadyStored = currentRules.some(
    (rule) =>
      rule.packId === message.packId &&
      rule.term === message.term &&
      rule.fingerprint === message.fingerprint,
  );
  if (isAlreadyStored) return;
  const newRule: AllowRule = {
    packId: message.packId,
    term: message.term,
    fingerprint: message.fingerprint,
    createdAt: new Date().toISOString(),
  };
  await chrome.storage.local.set({
    [allowRulesStorageKey]: [...currentRules, newRule].slice(-allowRuleLimit),
  });
}

/** Adds a counted event to the person's week. */
async function storeCount(message: CountMessage): Promise<void> {
  const storedItems = await chrome.storage.local.get(weeklyCountsStorageKey);
  const storedCounts: unknown = storedItems[weeklyCountsStorageKey];
  const currentCounts = isWeeklyCounts(storedCounts) ? storedCounts : emptyWeeklyCounts;
  const updatedCounts = addToWeeklyCounts(
    currentCounts,
    message.countedEvent,
    message.amount,
    new Date(),
  );
  await chrome.storage.local.set({ [weeklyCountsStorageKey]: updatedCounts });
}

// Writes are queued one after another, so two messages never read and write the same key at once.
let pendingWrite: Promise<void> = Promise.resolve(); // the tail of the write queue

/** Runs a storage write after every write queued before it. */
function queueWrite(write: () => Promise<void>): void {
  pendingWrite = pendingWrite.then(write).catch((error: unknown) => {
    console.warn("Plot Armor could not store a change", error);
  });
}

/** Returns this device's and the sync storage's synced values, and whether sync is on. */
async function readBothSides(): Promise<{
  isSyncOn: boolean;
  deviceItems: Record<string, unknown>;
  syncedItems: Record<string, unknown>;
}> {
  const deviceItems = await chrome.storage.local.get([...syncedStorageKeys, syncEnabledStorageKey]);
  const syncedItems = await chrome.storage.sync.get([...syncedStorageKeys]);
  return { isSyncOn: deviceItems[syncEnabledStorageKey] === true, deviceItems, syncedItems };
}

/** Once sync is turned on, both sides take the merge of their choices; none is lost (UI-11). */
async function startSync(): Promise<void> {
  const { isSyncOn, deviceItems, syncedItems } = await readBothSides();
  if (!isSyncOn) return;
  const mergedItems = mergeForFirstSync(deviceItems, syncedItems);
  await chrome.storage.local.set(changedSyncedValues(mergedItems, deviceItems));
  await chrome.storage.sync.set(changedSyncedValues(mergedItems, syncedItems));
}

/** Copies this device's changed choices to the sync storage, while sync is on. */
async function pushToSync(): Promise<void> {
  const { isSyncOn, deviceItems, syncedItems } = await readBothSides();
  if (!isSyncOn) return;
  const changedItems = changedSyncedValues(deviceItems, syncedItems);
  if (Object.keys(changedItems).length > 0) await chrome.storage.sync.set(changedItems);
}

/** Copies choices another computer synced to this device, while sync is on. */
async function pullFromSync(): Promise<void> {
  const { isSyncOn, deviceItems, syncedItems } = await readBothSides();
  if (!isSyncOn) return;
  const changedItems = changedSyncedValues(syncedItems, deviceItems);
  if (Object.keys(changedItems).length > 0) await chrome.storage.local.set(changedItems);
}

/** The alarm that ends the next expiring block. */
const blockExpiryAlarmName = "block-expiry";

/** Registers the content script where the person's sites-only choice says. */
async function refreshContentScript(): Promise<void> {
  const storedItems = await chrome.storage.local.get(sitesOnlyStorageKey);
  await registerContentScript(storedItems[sitesOnlyStorageKey] === true);
}

/** Shows "off" on the toolbar button while Plot Armor is paused everywhere, and nothing otherwise. */
async function refreshPauseBadge(): Promise<void> {
  const storedItems = await chrome.storage.local.get(pausedEverywhereStorageKey);
  const isPausedEverywhere = storedItems[pausedEverywhereStorageKey] === true;
  await chrome.action.setBadgeText({ text: isPausedEverywhere ? "off" : "" });
  await chrome.action.setTitle({
    title: isPausedEverywhere ? "Plot Armor is paused" : "Plot Armor",
  });
}

/** Schedules the daily download: soon after install or start, then once a day. */
function scheduleDailyDownload(): void {
  void chrome.alarms.create(dailyDownloadAlarmName, {
    delayInMinutes: 1,
    periodInMinutes: 24 * 60,
  });
}

chrome.runtime.onInstalled.addListener((installDetails) => {
  queueWrite(refreshContentScript);
  void refreshPauseBadge();
  void refreshActiveTermSet();
  scheduleDailyDownload();
  // A fresh install opens the first-run page once (UI-09); an update or a reload does not.
  if (installDetails.reason === "install") {
    queueWrite(protectOpenTabs);
    void chrome.tabs.create({ url: chrome.runtime.getURL("welcome.html") });
  }
});

chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === dailyDownloadAlarmName) queueWrite(runDailyDownload);
  if (alarm.name === blockExpiryAlarmName) void refreshActiveTermSet();
});

chrome.runtime.onStartup.addListener(() => {
  queueWrite(refreshContentScript);
  void refreshPauseBadge();
  void refreshActiveTermSet();
  scheduleDailyDownload();
});

chrome.storage.onChanged.addListener((changes, areaName) => {
  // Sync (UI-11): each copy runs in the write queue and copies only values that differ, so a
  // copy arriving back from the other side changes nothing and stops there.
  if (areaName === "sync") queueWrite(pullFromSync);
  if (areaName === "local" && changes[syncEnabledStorageKey]?.newValue === true) {
    queueWrite(startSync);
  } else if (areaName === "local" && syncedStorageKeys.some((syncedKey) => syncedKey in changes)) {
    queueWrite(pushToSync);
  }
  if (areaName === "local" && sitesOnlyStorageKey in changes) queueWrite(refreshContentScript);
  if (areaName === "local" && pausedEverywhereStorageKey in changes) void refreshPauseBadge();
  if (
    areaName === "local" &&
    [
      blockListStorageKey,
      personalTermsStorageKey,
      strictPacksStorageKey,
      trendingStorageKey,
      blockExpiryStorageKey,
      importedPacksStorageKey,
      watchedThroughStorageKey,
      scoreTeamsStorageKey,
    ].some((changedKey) => changedKey in changes)
  ) {
    void refreshActiveTermSet();
  }
});

chrome.runtime.onMessage.addListener((message: unknown, sender) => {
  const senderTabId = sender.tab?.id;
  if (sender.id !== chrome.runtime.id || senderTabId === undefined) return;
  if (isProtectionFailedMessage(message)) {
    void chrome.action.setBadgeText({ tabId: senderTabId, text: "!" });
    void chrome.action.setTitle({
      tabId: senderTabId,
      title: "Plot Armor could not protect this page",
    });
  } else if (isAddAllowRuleMessage(message)) {
    queueWrite(() => storeAllowRule(message));
  } else if (isCountMessage(message)) {
    queueWrite(() => storeCount(message));
  }
});

declare const COMPANION_EXTENSION_IDS: readonly string[];

// The image add-on asks for the active terms; any other extension gets no answer (TB-09).
chrome.runtime.onMessageExternal.addListener((message: unknown, sender, sendResponse) => {
  if (!isCompanionSender(sender.id, COMPANION_EXTENSION_IDS) || !isActiveTermsRequest(message)) {
    return false;
  }
  void readActiveTermsAnswer().then(sendResponse);
  return true; // the answer is sent once storage has been read
});
