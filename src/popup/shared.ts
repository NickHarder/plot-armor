/**
 * What the popup and the settings page both use: their fixed elements, buttons, the pack files they
 * hand the person, the check-ins they read, the block list they add to, and the linters' word lists.
 * Every text is written with textContent (trust boundary TB-06).
 */

import { type PackWordLists, parseCommonWordList, parseSlurHashList } from "../packs/linters.ts";
import { blockListFrom, blockListStorageKey } from "../storage/keys.ts";

/** One answer to "I watched it. Was I spoiled?". */
export interface CheckIn {
  readonly packId: string;
  readonly spoiled: boolean;
  readonly answeredAt: string;
}

/** Returns the element with this id, or throws: the page's markup is fixed, so absence is a bug. */
export function requiredElement<ElementType extends HTMLElement>(elementId: string): ElementType {
  const element = document.getElementById(elementId);
  if (element === null) throw new Error(`the page has no #${elementId}`);
  return element as ElementType;
}

/** Returns a button with an id, a label and a click action. */
export function actionButton(
  buttonId: string,
  label: string,
  onClick: () => void,
): HTMLButtonElement {
  const button = document.createElement("button");
  button.type = "button";
  button.id = buttonId;
  button.textContent = label;
  button.addEventListener("click", onClick);
  return button;
}

/** Hands the person a file to save, from text the page made. */
export function downloadPackFile(fileName: string, fileText: string): void {
  const fileAddress = URL.createObjectURL(new Blob([fileText], { type: "application/json" }));
  const downloadLink = document.createElement("a");
  downloadLink.href = fileAddress;
  downloadLink.download = fileName;
  downloadLink.click();
  setTimeout(() => URL.revokeObjectURL(fileAddress), 60_000);
}

/** Returns whether a stored value is a list of check-ins. */
export function isCheckInList(value: unknown): value is CheckIn[] {
  return (
    Array.isArray(value) &&
    value.every(
      (item: unknown) =>
        typeof item === "object" &&
        item !== null &&
        typeof (item as Record<string, unknown>).packId === "string" &&
        typeof (item as Record<string, unknown>).spoiled === "boolean",
    )
  );
}

/** Adds a pack to the block list, once. */
export async function addPackToBlockList(packId: string): Promise<void> {
  const storedItems = await chrome.storage.local.get(blockListStorageKey);
  const blockedPackIds = blockListFrom(storedItems);
  if (blockedPackIds.includes(packId)) return;
  await chrome.storage.local.set({ [blockListStorageKey]: [...blockedPackIds, packId] });
}

let wordListsLoading: Promise<PackWordLists> | undefined; // read once, when a file is first checked

/** Returns the linters' word lists, shipped beside the pages (scripts/build_extension.ts). */
export function loadWordLists(): Promise<PackWordLists> {
  wordListsLoading ??= Promise.all(
    ["common-english-words.txt", "slur-hashes.txt"].map(async (wordListFile) => {
      const response = await fetch(chrome.runtime.getURL(`word-lists/${wordListFile}`));
      return response.text();
    }),
  ).then(([commonWordsText = "", slurHashesText = ""]) => ({
    commonWords: parseCommonWordList(commonWordsText),
    slurHashes: parseSlurHashList(slurHashesText),
  }));
  return wordListsLoading;
}
