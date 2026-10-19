/**
 * The service worker: merges the blocked packs and the person's own terms into one active term
 * set whenever either changes, stores "Not a spoiler" rules and the week's counts that content
 * scripts send (each message checked, trust boundary TB-02), and marks a tab's toolbar icon when
 * its content script failed open. Its one network request is the daily download, on a timer
 * (src/worker/download.ts).
 */
import { mergeActivePacks } from "../packs/active-term-set.ts";
import { bundledPacks } from "../packs/bundled-packs.ts";
import { type AllowRule, allowRuleLimit, isAllowRuleList } from "../storage/allow-rules.ts";
import {
  activeTermSetStorageKey,
  allowRulesStorageKey,
  blockListFrom,
  blockListStorageKey,
  personalTermsStorageKey,
  stringListFrom,
  weeklyCountsStorageKey,
} from "../storage/keys.ts";
import { addToWeeklyCounts, emptyWeeklyCounts, isWeeklyCounts } from "../storage/weekly-counts.ts";
import { dailyDownloadAlarmName, runDailyDownload } from "./download.ts";
import {
  type AddAllowRuleMessage,
  type CountMessage,
  isAddAllowRuleMessage,
  isCountMessage,
  isProtectionFailedMessage,
} from "./messages.ts";

/** Reads the block list and the personal terms, and writes the merged active term set. */
async function refreshActiveTermSet(): Promise<void> {
  const storedItems = await chrome.storage.local.get([
    blockListStorageKey,
    personalTermsStorageKey,
  ]);
  const activeTermSet = mergeActivePacks(
    bundledPacks,
    blockListFrom(storedItems),
    stringListFrom(storedItems, personalTermsStorageKey),
  );
  await chrome.storage.local.set({ [activeTermSetStorageKey]: activeTermSet });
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
    console.warn("Spoiler Guard could not store a change", error);
  });
}

/** Schedules the daily download: soon after install or start, then once a day. */
function scheduleDailyDownload(): void {
  void chrome.alarms.create(dailyDownloadAlarmName, {
    delayInMinutes: 1,
    periodInMinutes: 24 * 60,
  });
}

chrome.runtime.onInstalled.addListener(() => {
  void refreshActiveTermSet();
  scheduleDailyDownload();
});

chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === dailyDownloadAlarmName) queueWrite(runDailyDownload);
});

chrome.runtime.onStartup.addListener(() => {
  void refreshActiveTermSet();
  scheduleDailyDownload();
});

chrome.storage.onChanged.addListener((changes, areaName) => {
  if (
    areaName === "local" &&
    (blockListStorageKey in changes || personalTermsStorageKey in changes)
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
      title: "Spoiler Guard could not protect this page",
    });
  } else if (isAddAllowRuleMessage(message)) {
    queueWrite(() => storeAllowRule(message));
  } else if (isCountMessage(message)) {
    queueWrite(() => storeCount(message));
  }
});
