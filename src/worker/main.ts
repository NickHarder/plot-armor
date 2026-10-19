/**
 * The service worker: merges the blocked packs into one active term set whenever the block list
 * changes, and marks a tab's toolbar icon when its content script failed open. It makes no network
 * request (the daily download arrives in Phase 6).
 */
import { mergeActivePacks } from "../packs/active-term-set.ts";
import { bundledPacks } from "../packs/bundled-packs.ts";
import { activeTermSetStorageKey, blockListFrom, blockListStorageKey } from "../storage/keys.ts";
import { isProtectionFailedMessage } from "./messages.ts";

/** Reads the block list and writes the merged active term set. */
async function refreshActiveTermSet(): Promise<void> {
  const storedItems = await chrome.storage.local.get(blockListStorageKey);
  const blockedPackIds = blockListFrom(storedItems);
  const activeTermSet = mergeActivePacks(bundledPacks, blockedPackIds);
  await chrome.storage.local.set({ [activeTermSetStorageKey]: activeTermSet });
}

chrome.runtime.onInstalled.addListener(() => {
  void refreshActiveTermSet();
});

chrome.runtime.onStartup.addListener(() => {
  void refreshActiveTermSet();
});

chrome.storage.onChanged.addListener((changes, areaName) => {
  if (areaName === "local" && blockListStorageKey in changes) {
    void refreshActiveTermSet();
  }
});

chrome.runtime.onMessage.addListener((message: unknown, sender) => {
  const senderTabId = sender.tab?.id;
  if (sender.id !== chrome.runtime.id || senderTabId === undefined) return;
  if (!isProtectionFailedMessage(message)) return;
  void chrome.action.setBadgeText({ tabId: senderTabId, text: "!" });
  void chrome.action.setTitle({
    tabId: senderTabId,
    title: "Spoiler Guard could not protect this page",
  });
});
