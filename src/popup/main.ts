/**
 * The popup: resolves what the person types to a pack and adds it to the block list; shows each
 * blocked pack's badge, its terms only after a confirmation (they can spoil), a strict-mode switch
 * and a Remove button; offers the trending titles that have a pack, one tap each (UC-02); adds the
 * person's own terms; asks "I watched it — was I spoiled?" for each blocked title and shows the
 * protected-watch count (the person's own view of NS-01); shows the week's counts and the
 * "Not a spoiler" rules, which it can delete. Everything stays in chrome.storage.local, and every
 * text is written with textContent (trust boundary TB-06).
 */

import { siteAdapters } from "../adapters/site-adapter.ts";
import { isDailyPayload } from "../download/daily-bundle.ts";
import { availablePacksFrom } from "../packs/available-packs.ts";
import { bundledPacks } from "../packs/bundled-packs.ts";
import type { Pack } from "../packs/pack.ts";
import { type PackResolution, resolvePackEntry } from "../packs/resolve.ts";
import { isAllowRuleList } from "../storage/allow-rules.ts";
import {
  allowRulesStorageKey,
  blockListFrom,
  blockListStorageKey,
  checkInsStorageKey,
  keptPacksStorageKey,
  personalTermsStorageKey,
  sitesOnlyStorageKey,
  strictPacksStorageKey,
  stringListFrom,
  trendingStorageKey,
  weeklyCountsStorageKey,
} from "../storage/keys.ts";
import { isWeeklyCounts } from "../storage/weekly-counts.ts";
import { packDetailsView } from "./pack-details.ts";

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
const sitesOnlyCheckbox = requiredElement<HTMLInputElement>("sites-only");
const adapterSitesOutput = requiredElement<HTMLSpanElement>("adapter-sites");

/** The names people know the adapter sites by. */
const adapterSiteNames: Readonly<Record<string, string>> = { youtube: "YouTube", reddit: "Reddit" };

let currentResolution: PackResolution | undefined; // what the entry resolves to right now
let availablePacks: readonly Pack[] = bundledPacks; // bundled, downloaded and kept packs
const confirmingPackIds = new Set<string>(); // packs whose reveal warning is showing
const revealedPackIds = new Set<string>(); // packs whose terms the person chose to see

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
  currentResolution = resolvePackEntry(packEntryInput.value, availablePacks);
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

/** Returns a button with an id, a label and a click action. */
function actionButton(buttonId: string, label: string, onClick: () => void): HTMLButtonElement {
  const button = document.createElement("button");
  button.type = "button";
  button.id = buttonId;
  button.textContent = label;
  button.addEventListener("click", onClick);
  return button;
}

/** Removes a pack from the block list and from strict mode. */
async function removePack(packId: string): Promise<void> {
  const storedItems = await chrome.storage.local.get([blockListStorageKey, strictPacksStorageKey]);
  await chrome.storage.local.set({
    [blockListStorageKey]: blockListFrom(storedItems).filter((blockedId) => blockedId !== packId),
    [strictPacksStorageKey]: stringListFrom(storedItems, strictPacksStorageKey).filter(
      (strictId) => strictId !== packId,
    ),
  });
}

/** Turns strict mode on or off for a pack. */
async function setStrictMode(packId: string, isStrict: boolean): Promise<void> {
  const storedItems = await chrome.storage.local.get(strictPacksStorageKey);
  const strictPackIds = stringListFrom(storedItems, strictPacksStorageKey).filter(
    (strictId) => strictId !== packId,
  );
  await chrome.storage.local.set({
    [strictPacksStorageKey]: isStrict ? [...strictPackIds, packId] : strictPackIds,
  });
}

/** Returns the pack's details: the terms button, its warning, or the revealed list. */
function packTermsBlock(pack: Pack): HTMLDivElement {
  const termsBlock = document.createElement("div");
  termsBlock.className = "pack-terms";
  const view = packDetailsView(pack, revealedPackIds.has(pack.id));
  if (revealedPackIds.has(pack.id)) {
    for (const group of view.groups) {
      const heading = document.createElement("h3");
      heading.textContent = group.heading;
      const termList = document.createElement("ul");
      termList.className = "term-list";
      termList.replaceChildren(
        ...group.terms.map((term) => {
          const termItem = document.createElement("li");
          termItem.textContent = term;
          return termItem;
        }),
      );
      termsBlock.append(heading, termList);
    }
    termsBlock.append(
      actionButton(`hide-terms-${pack.id}`, "Hide terms", () => {
        revealedPackIds.delete(pack.id);
        void showStoredState();
      }),
    );
  } else if (confirmingPackIds.has(pack.id)) {
    const warning = document.createElement("p");
    warning.className = "note";
    warning.textContent =
      "This list can spoil: it names characters, some from late in the story. Show it?";
    termsBlock.append(
      warning,
      actionButton(`confirm-terms-${pack.id}`, "Show anyway", () => {
        confirmingPackIds.delete(pack.id);
        revealedPackIds.add(pack.id);
        void showStoredState();
      }),
      actionButton(`cancel-terms-${pack.id}`, "Cancel", () => {
        confirmingPackIds.delete(pack.id);
        void showStoredState();
      }),
    );
  } else {
    termsBlock.append(
      actionButton(`show-terms-${pack.id}`, `Terms (${view.termCount})`, () => {
        confirmingPackIds.add(pack.id);
        void showStoredState();
      }),
    );
  }
  return termsBlock;
}

/** Returns a blocked title's list item: badge, strict switch, terms, Remove and the check-in. */
function blockedPackItem(packId: string, strictPackIds: readonly string[]): HTMLLIElement {
  const listItem = document.createElement("li");
  const pack = availablePacks.find((candidate) => candidate.id === packId);
  const titleLine = document.createElement("span");
  titleLine.className = "pack-title";
  titleLine.textContent = `${pack?.title ?? packId} `;
  listItem.append(titleLine);
  if (pack !== undefined) {
    const badge = document.createElement("span");
    badge.className = `badge badge-${pack.quality}`;
    badge.id = `badge-${packId}`;
    badge.textContent = packDetailsView(pack, false).badgeLabel;
    listItem.append(badge);
  }
  listItem.append(
    actionButton(`remove-${packId}`, "Remove", () => {
      void removePack(packId);
    }),
  );
  const strictLabel = document.createElement("label");
  strictLabel.className = "strict";
  const strictCheckbox = document.createElement("input");
  strictCheckbox.type = "checkbox";
  strictCheckbox.id = `strict-${packId}`;
  strictCheckbox.checked = strictPackIds.includes(packId);
  strictCheckbox.addEventListener("change", () => {
    void setStrictMode(packId, strictCheckbox.checked);
  });
  strictLabel.append(strictCheckbox, " Strict: blur whole pages about it");
  listItem.append(strictLabel);
  if (pack !== undefined) {
    listItem.append(packTermsBlock(pack));
    if (pack.credit !== undefined) {
      const credit = document.createElement("p");
      credit.className = "note";
      credit.textContent = `Built from ${pack.credit}.`;
      listItem.append(credit);
    }
  }
  const checkInLine = document.createElement("span");
  checkInLine.className = "check-in";
  checkInLine.textContent = "I watched it. Was I spoiled? ";
  for (const [answerLabel, spoiled] of [
    ["No", false],
    ["Yes", true],
  ] as const) {
    checkInLine.append(
      actionButton(`check-in-${spoiled ? "yes" : "no"}-${packId}`, answerLabel, () => {
        void recordCheckIn(packId, spoiled);
      }),
    );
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
      suggestion.pack !== null && availablePacks.some((pack) => pack.id === suggestion.pack),
  );
  trendingList.replaceChildren(
    ...offeredSuggestions.map((suggestion) => {
      const listItem = document.createElement("li");
      const offeredPack = availablePacks.find((pack) => pack.id === suggestion.pack);
      const badgeLabel = offeredPack?.quality === "auto" ? ", auto pack" : "";
      listItem.textContent = `${suggestion.title} (${suggestion.genre === "tv" ? "TV" : "film"}${badgeLabel}) `;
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
    keptPacksStorageKey,
    strictPacksStorageKey,
    sitesOnlyStorageKey,
  ]);
  sitesOnlyCheckbox.checked = storedItems[sitesOnlyStorageKey] === true;
  availablePacks = availablePacksFrom(
    storedItems[trendingStorageKey],
    storedItems[keptPacksStorageKey],
  );
  showResolution();
  showTrending(storedItems[trendingStorageKey]);
  const strictPackIds = stringListFrom(storedItems, strictPacksStorageKey);
  blockedPacksList.replaceChildren(
    ...blockListFrom(storedItems).map((packId) => blockedPackItem(packId, strictPackIds)),
  );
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

adapterSitesOutput.textContent = siteAdapters
  .map((adapter) => adapterSiteNames[adapter.siteName] ?? adapter.siteName)
  .join(" and ");
sitesOnlyCheckbox.addEventListener("change", () => {
  void chrome.storage.local.set({ [sitesOnlyStorageKey]: sitesOnlyCheckbox.checked });
});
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
