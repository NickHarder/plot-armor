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
import { addPackToBlockList, requiredElement } from "./shared.ts";

const welcomePacksList = requiredElement<HTMLUListElement>("welcome-packs");
const sampleWords = requiredElement<HTMLSpanElement>("sample-words");
const sampleSpoiler = requiredElement<HTMLButtonElement>("sample-spoiler");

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
        void addPackToBlockList(pack.id);
      });
      listItem.append(titleText, blockButton);
      return listItem;
    }),
  );
}

/** Reveals the sample, as a click on a real blur does. */
function revealSample(): void {
  sampleWords.classList.remove("sample-blurred");
  sampleWords.inert = false;
  sampleSpoiler.remove();
}

sampleSpoiler.addEventListener("click", revealSample);
chrome.storage.onChanged.addListener((changes, areaName) => {
  if (areaName === "local" && (blockListStorageKey in changes || trendingStorageKey in changes)) {
    void showPacks();
  }
});
void showPacks();
