/**
 * The popup: resolves what the person types to a pack, shows its title and term count, and adds
 * it to the block list. It writes text with textContent only (trust boundary TB-06).
 */
import { bundledPacks } from "../packs/bundled-packs.ts";
import { type PackResolution, resolvePackEntry } from "../packs/resolve.ts";
import { blockListFrom, blockListStorageKey } from "../storage/keys.ts";

/** Returns the element with this id, or throws: the popup's markup is fixed, so absence is a bug. */
function requiredElement<ElementType extends HTMLElement>(elementId: string): ElementType {
  const element = document.getElementById(elementId);
  if (element === null) throw new Error(`the popup has no #${elementId}`);
  return element as ElementType;
}

const packEntryInput = requiredElement<HTMLInputElement>("pack-entry");
const packResolutionOutput = requiredElement<HTMLParagraphElement>("pack-resolution");
const addPackButton = requiredElement<HTMLButtonElement>("add-pack");
const blockedPacksList = requiredElement<HTMLUListElement>("blocked-packs");

let currentResolution: PackResolution | undefined; // what the entry resolves to right now

/** Shows what the current entry resolves to, and enables Add only for a real pack. */
function showResolution(): void {
  currentResolution = resolvePackEntry(packEntryInput.value, bundledPacks);
  const hasEntry = packEntryInput.value.trim().length > 0;
  packResolutionOutput.textContent =
    currentResolution === undefined
      ? hasEntry
        ? "No pack for that yet."
        : ""
      : `${currentResolution.title} · ${currentResolution.termCount} terms`;
  addPackButton.disabled = currentResolution === undefined;
}

/** Lists the blocked packs by title. */
async function showBlockedPacks(): Promise<void> {
  const storedItems = await chrome.storage.local.get(blockListStorageKey);
  const blockedTitles = blockListFrom(storedItems).map(
    (packId) => bundledPacks.find((pack) => pack.id === packId)?.title ?? packId,
  );
  const listItems = blockedTitles.map((blockedTitle) => {
    const listItem = document.createElement("li");
    listItem.textContent = blockedTitle;
    return listItem;
  });
  blockedPacksList.replaceChildren(...listItems);
}

/** Adds the resolved pack to the block list, once. */
async function addResolvedPack(): Promise<void> {
  const resolutionToAdd = currentResolution;
  if (resolutionToAdd === undefined) return;
  const storedItems = await chrome.storage.local.get(blockListStorageKey);
  const blockedPackIds = blockListFrom(storedItems);
  if (blockedPackIds.includes(resolutionToAdd.packId)) return;
  await chrome.storage.local.set({
    [blockListStorageKey]: [...blockedPackIds, resolutionToAdd.packId],
  });
}

packEntryInput.addEventListener("input", showResolution);
addPackButton.addEventListener("click", () => {
  void addResolvedPack();
});
chrome.storage.onChanged.addListener((changes, areaName) => {
  if (areaName === "local" && blockListStorageKey in changes) void showBlockedPacks();
});
void showBlockedPacks();
