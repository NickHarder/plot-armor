/**
 * The first-run page (UI-09), opened once by the service worker on a fresh install. A person who
 * never finds the popup blocks nothing and gets no protection, so the page offers the titles the
 * extension already holds, one tap each, and shows what a blur looks like and how it reveals. It
 * reads and writes only the extension's own storage and loads nothing from the network.
 */
import { availablePacksFrom } from "../packs/available-packs.ts";
import { countPackTerms } from "../packs/pack.ts";
import {
  blockListFrom,
  blockListStorageKey,
  importedPacksStorageKey,
  keptPacksStorageKey,
  trendingStorageKey,
} from "../storage/keys.ts";

/** Returns an element of the page by its id, or throws when the page lacks it. */
function requiredElement<ElementType extends HTMLElement>(elementId: string): ElementType {
  const element = document.getElementById(elementId);
  if (element === null) throw new Error(`the welcome page has no #${elementId}`);
  return element as ElementType;
}

const welcomePacksList = requiredElement<HTMLUListElement>("welcome-packs");
const sampleSpoiler = requiredElement<HTMLButtonElement>("sample-spoiler");

/** Adds a pack to the block list once; the service worker then builds the term set. */
async function blockPack(packId: string): Promise<void> {
  const storedItems = await chrome.storage.local.get(blockListStorageKey);
  const blockedPackIds = blockListFrom(storedItems);
  if (blockedPackIds.includes(packId)) return;
  await chrome.storage.local.set({ [blockListStorageKey]: [...blockedPackIds, packId] });
}

/** Lists every title the extension holds, each with a button that blocks it. */
async function showPacks(): Promise<void> {
  const storedItems = await chrome.storage.local.get([
    blockListStorageKey,
    trendingStorageKey,
    keptPacksStorageKey,
    importedPacksStorageKey,
  ]);
  const blockedPackIds = blockListFrom(storedItems);
  const packs = availablePacksFrom(
    storedItems[trendingStorageKey],
    storedItems[keptPacksStorageKey],
    storedItems[importedPacksStorageKey],
  );
  welcomePacksList.replaceChildren(
    ...packs.map((pack) => {
      const listItem = document.createElement("li");
      const titleText = document.createElement("span");
      titleText.textContent = `${pack.title} · ${countPackTerms(pack)} terms`;
      const blockButton = document.createElement("button");
      blockButton.type = "button";
      blockButton.id = `welcome-block-${pack.id}`;
      const isBlocked = blockedPackIds.includes(pack.id);
      blockButton.textContent = isBlocked ? "Blocked" : "Block";
      blockButton.disabled = isBlocked;
      blockButton.addEventListener("click", () => {
        void blockPack(pack.id);
      });
      listItem.append(titleText, blockButton);
      return listItem;
    }),
  );
}

/** Reveals the sample, as a click on a real blur does. */
function revealSample(): void {
  sampleSpoiler.classList.remove("sample-blurred");
  sampleSpoiler.removeAttribute("aria-label");
}

sampleSpoiler.addEventListener("click", revealSample);
chrome.storage.onChanged.addListener((changes, areaName) => {
  if (areaName === "local" && (blockListStorageKey in changes || trendingStorageKey in changes)) {
    void showPacks();
  }
});
void showPacks();
