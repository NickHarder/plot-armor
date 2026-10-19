/**
 * The popup: resolves what the person types to a pack and adds it to the block list; offers the
 * trending titles that have a pack, one tap each (UC-02); adds the
 * person's own terms; asks "I watched it — was I spoiled?" for each blocked title and shows the
 * protected-watch count (the person's own view of NS-01); shows the week's counts and the
 * "Not a spoiler" rules, which it can delete. Everything stays in chrome.storage.local, and every
 * text is written with textContent (trust boundary TB-06).
 */

import { isDailyPayload } from "../download/daily-bundle.ts";
import { bundledPacks } from "../packs/bundled-packs.ts";
import { type PackResolution, resolvePackEntry } from "../packs/resolve.ts";
import { isAllowRuleList } from "../storage/allow-rules.ts";
import {
  allowRulesStorageKey,
  blockListFrom,
  blockListStorageKey,
  checkInsStorageKey,
  personalTermsStorageKey,
  stringListFrom,
  trendingStorageKey,
  weeklyCountsStorageKey,
} from "../storage/keys.ts";
import { isWeeklyCounts } from "../storage/weekly-counts.ts";

/** One answer to "I watched it — was I spoiled?". */
interface CheckIn {
  readonly packId: string;
  readonly spoiled: boolean;
  readonly answeredAt: string;
}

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
const personalTermInput = requiredElement<HTMLInputElement>("personal-term");
const addPersonalTermButton = requiredElement<HTMLButtonElement>("add-personal-term");
const personalTermsList = requiredElement<HTMLUListElement>("personal-terms");
const protectedWatchesOutput = requiredElement<HTMLParagraphElement>("protected-watches");
const weeklyPanelOutput = requiredElement<HTMLParagraphElement>("weekly-panel");
const trendingList = requiredElement<HTMLUListElement>("trending");
const trendingAsOfOutput = requiredElement<HTMLParagraphElement>("trending-as-of");
const allowRuleCountOutput = requiredElement<HTMLSpanElement>("allow-rule-count");
const deleteAllowRulesButton = requiredElement<HTMLButtonElement>("delete-allow-rules");

let currentResolution: PackResolution | undefined; // what the entry resolves to right now

/** Returns whether a stored value is a list of check-ins. */
function isCheckInList(value: unknown): value is CheckIn[] {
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

/** Records one check-in answer for a pack. */
async function recordCheckIn(packId: string, spoiled: boolean): Promise<void> {
  const storedItems = await chrome.storage.local.get(checkInsStorageKey);
  const storedCheckIns: unknown = storedItems[checkInsStorageKey];
  const currentCheckIns = isCheckInList(storedCheckIns) ? storedCheckIns : [];
  const newCheckIn: CheckIn = { packId, spoiled, answeredAt: new Date().toISOString() };
  await chrome.storage.local.set({ [checkInsStorageKey]: [...currentCheckIns, newCheckIn] });
}

/** Returns a blocked title's list item, with its check-in question. */
function blockedPackItem(packId: string): HTMLLIElement {
  const listItem = document.createElement("li");
  listItem.textContent = bundledPacks.find((pack) => pack.id === packId)?.title ?? packId;
  const checkInLine = document.createElement("span");
  checkInLine.className = "check-in";
  checkInLine.textContent = "I watched it. Was I spoiled? ";
  for (const [answerLabel, spoiled] of [
    ["No", false],
    ["Yes", true],
  ] as const) {
    const answerButton = document.createElement("button");
    answerButton.type = "button";
    answerButton.id = `check-in-${spoiled ? "yes" : "no"}-${packId}`;
    answerButton.textContent = answerLabel;
    answerButton.addEventListener("click", () => {
      void recordCheckIn(packId, spoiled);
    });
    checkInLine.append(answerButton);
  }
  listItem.append(checkInLine);
  return listItem;
}

/** Adds a pack to the block list, once. */
async function addPackToBlockList(packId: string): Promise<void> {
  const storedItems = await chrome.storage.local.get(blockListStorageKey);
  const blockedPackIds = blockListFrom(storedItems);
  if (blockedPackIds.includes(packId)) return;
  await chrome.storage.local.set({ [blockListStorageKey]: [...blockedPackIds, packId] });
}

/** Shows the trending titles that have a pack, each with a one-tap block. */
function showTrending(storedTrending: unknown): void {
  if (!isDailyPayload(storedTrending)) {
    trendingList.replaceChildren();
    trendingAsOfOutput.textContent = "Nothing trending yet.";
    return;
  }
  const offeredSuggestions = storedTrending.trending.filter(
    (suggestion) =>
      suggestion.pack !== null && bundledPacks.some((pack) => pack.id === suggestion.pack),
  );
  trendingList.replaceChildren(
    ...offeredSuggestions.map((suggestion) => {
      const listItem = document.createElement("li");
      listItem.textContent = `${suggestion.title} (${suggestion.genre === "tv" ? "TV" : "film"}) `;
      const blockButton = document.createElement("button");
      blockButton.type = "button";
      blockButton.id = `trending-add-${suggestion.pack}`;
      blockButton.textContent = "Block";
      blockButton.addEventListener("click", () => {
        if (suggestion.pack !== null) void addPackToBlockList(suggestion.pack);
      });
      listItem.append(blockButton);
      return listItem;
    }),
  );
  trendingAsOfOutput.textContent = `Trending as of ${storedTrending.for_date}.`;
}

/** Shows everything the popup reads from storage. */
async function showStoredState(): Promise<void> {
  const storedItems = await chrome.storage.local.get([
    blockListStorageKey,
    personalTermsStorageKey,
    checkInsStorageKey,
    weeklyCountsStorageKey,
    allowRulesStorageKey,
    trendingStorageKey,
  ]);
  showTrending(storedItems[trendingStorageKey]);
  blockedPacksList.replaceChildren(...blockListFrom(storedItems).map(blockedPackItem));
  personalTermsList.replaceChildren(
    ...stringListFrom(storedItems, personalTermsStorageKey).map((personalTerm) => {
      const listItem = document.createElement("li");
      listItem.textContent = personalTerm;
      return listItem;
    }),
  );
  const storedCheckIns: unknown = storedItems[checkInsStorageKey];
  const protectedWatchCount = isCheckInList(storedCheckIns)
    ? storedCheckIns.filter((checkIn) => !checkIn.spoiled).length
    : 0;
  protectedWatchesOutput.textContent = `Protected watches: ${protectedWatchCount}`;
  const storedCounts: unknown = storedItems[weeklyCountsStorageKey];
  weeklyPanelOutput.textContent = isWeeklyCounts(storedCounts)
    ? `This week: ${storedCounts.blurred} blurred, ${storedCounts.revealed} revealed, ${storedCounts.notASpoiler} marked not a spoiler.`
    : "Nothing yet this week.";
  const storedRules: unknown = storedItems[allowRulesStorageKey];
  const ruleCount = isAllowRuleList(storedRules) ? storedRules.length : 0;
  allowRuleCountOutput.textContent = `${ruleCount} "Not a spoiler" rule${ruleCount === 1 ? "" : "s"}`;
}

/** Adds the resolved pack to the block list, once. */
async function addResolvedPack(): Promise<void> {
  const resolutionToAdd = currentResolution;
  if (resolutionToAdd === undefined) return;
  await addPackToBlockList(resolutionToAdd.packId);
}

/** Adds the typed personal term, once; it blurs alone, whatever word it is. */
async function addPersonalTerm(): Promise<void> {
  const personalTerm = personalTermInput.value.trim();
  if (personalTerm.length === 0 || personalTerm.length > 80) return;
  const storedItems = await chrome.storage.local.get(personalTermsStorageKey);
  const personalTerms = stringListFrom(storedItems, personalTermsStorageKey);
  if (!personalTerms.includes(personalTerm)) {
    await chrome.storage.local.set({ [personalTermsStorageKey]: [...personalTerms, personalTerm] });
  }
  personalTermInput.value = "";
}

packEntryInput.addEventListener("input", showResolution);
addPackButton.addEventListener("click", () => {
  void addResolvedPack();
});
addPersonalTermButton.addEventListener("click", () => {
  void addPersonalTerm();
});
deleteAllowRulesButton.addEventListener("click", () => {
  void chrome.storage.local.remove(allowRulesStorageKey);
});
chrome.storage.onChanged.addListener((_changes, areaName) => {
  if (areaName === "local") void showStoredState();
});
void showStoredState();
