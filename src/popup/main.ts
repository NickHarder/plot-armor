/**
 * The popup: resolves what the person types to a pack and adds it to the block list; shows each
 * blocked pack's badge, its terms only after a confirmation (they can spoil), a strict-mode switch
 * and a Remove button; offers the trending titles that have a pack, one tap each (UC-02); adds the
 * person's own terms; asks "I watched it — was I spoiled?" for each blocked title and shows the
 * protected-watch count (the person's own view of NS-01); shows the week's counts and the
 * "Not a spoiler" rules, which it can delete. A blocked title can end on a chosen day or when it is
 * marked watched (UC7, src/storage/block-expiry.ts). Packs are shared as files: a blocked pack or the
 * person's own terms are exported, and a friend's file is checked and imported (UC9,
 * src/packs/pack-files.ts). A title with first appearances can be marked watched up to an episode, so
 * the names met by then are no longer blurred (src/storage/episode-scope.ts). A team's scores can be
 * hidden until the game is marked watched (src/matcher/scores.ts). Everything stays in chrome.storage.local, and every
 * text is written with textContent (trust boundary TB-06).
 */

import { siteAdapters } from "../adapters/site-adapter.ts";
import { isDailyPayload } from "../download/daily-bundle.ts";
import { scorePackOf } from "../packs/active-term-set.ts";
import { availablePacksFrom } from "../packs/available-packs.ts";
import { bundledPacks } from "../packs/bundled-packs.ts";
import {
  lintPack,
  type PackWordLists,
  parseCommonWordList,
  parseSlurHashList,
} from "../packs/linters.ts";
import type { Pack } from "../packs/pack.ts";
import {
  checkPackFile,
  importedPackLimit,
  largestPackFileBytes,
  packFileText,
  personalPackData,
} from "../packs/pack-files.ts";
import { type PackResolution, resolvePackEntry } from "../packs/resolve.ts";
import { PackValidationError, validatePack } from "../packs/validate.ts";
import { isAllowRuleList } from "../storage/allow-rules.ts";
import {
  type BlockExpiry,
  type BlockExpiryMap,
  isBlockExpiryMap,
  untilEndOfLocalDay,
} from "../storage/block-expiry.ts";
import {
  episodeText,
  isWatchedThroughMap,
  parseEpisode,
  termsNotYetMet,
  type WatchedThroughMap,
} from "../storage/episode-scope.ts";
import {
  allowRulesStorageKey,
  blockExpiryStorageKey,
  blockListFrom,
  blockListStorageKey,
  checkInsStorageKey,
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
import { syncEnabledStorageKey } from "../storage/sync.ts";
import { isWeeklyCounts } from "../storage/weekly-counts.ts";
import { packDetailsView } from "./pack-details.ts";
import {
  falseBlurReportAddress,
  missedSpoilerReportAddress,
  packRequestAddress,
} from "./report-links.ts";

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
const scoreTeamInput = requiredElement<HTMLInputElement>("score-team");
const addScoreTeamButton = requiredElement<HTMLButtonElement>("add-score-team");
const scoreTeamsList = requiredElement<HTMLUListElement>("score-teams");
const personalTermsList = requiredElement<HTMLUListElement>("personal-terms");
const protectedWatchesOutput = requiredElement<HTMLParagraphElement>("protected-watches");
const weeklyPanelOutput = requiredElement<HTMLParagraphElement>("weekly-panel");
const trendingList = requiredElement<HTMLUListElement>("trending");
const trendingAsOfOutput = requiredElement<HTMLParagraphElement>("trending-as-of");
const allowRuleCountOutput = requiredElement<HTMLSpanElement>("allow-rule-count");
const deleteAllowRulesButton = requiredElement<HTMLButtonElement>("delete-allow-rules");
const sitesOnlyCheckbox = requiredElement<HTMLInputElement>("sites-only");
const syncEnabledCheckbox = requiredElement<HTMLInputElement>("sync-enabled");
const adapterSitesOutput = requiredElement<HTMLSpanElement>("adapter-sites");
const personalPackTitleInput = requiredElement<HTMLInputElement>("personal-pack-title");
const exportPersonalTermsButton = requiredElement<HTMLButtonElement>("export-personal-terms");
const importPackInput = requiredElement<HTMLInputElement>("import-pack");
const importResultOutput = requiredElement<HTMLParagraphElement>("import-result");
const requestPackLink = requiredElement<HTMLAnchorElement>("request-pack");
const reportMissedLink = requiredElement<HTMLAnchorElement>("report-missed");
const reportFalseBlurLink = requiredElement<HTMLAnchorElement>("report-false-blur");
const extensionVersion = chrome.runtime.getManifest().version;

/** The names people know the adapter sites by. */
const adapterSiteNames: Readonly<Record<string, string>> = { youtube: "YouTube", reddit: "Reddit" };

let currentResolution: PackResolution | undefined; // what the entry resolves to right now
let availablePacks: readonly Pack[] = bundledPacks; // bundled, downloaded and kept packs
const confirmingPackIds = new Set<string>(); // packs whose reveal warning is showing
const revealedPackIds = new Set<string>(); // packs whose terms the person chose to see
const choosingDayPackIds = new Set<string>(); // packs whose "until a date" waits for its day
let wordListsLoading: Promise<PackWordLists> | undefined; // read once, when a file is first checked

/** Returns the linters' word lists, shipped beside the popup (scripts/build_extension.ts). */
function loadWordLists(): Promise<PackWordLists> {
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

/** Hands the person a file to save, from text the popup made. */
function downloadPackFile(fileName: string, fileText: string): void {
  const fileAddress = URL.createObjectURL(new Blob([fileText], { type: "application/json" }));
  const downloadLink = document.createElement("a");
  downloadLink.href = fileAddress;
  downloadLink.download = fileName;
  downloadLink.click();
  setTimeout(() => URL.revokeObjectURL(fileAddress), 60_000);
}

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
  // A title with no pack can be asked for: the request holds only what the person typed (PV-04).
  requestPackLink.hidden = currentResolution !== undefined || !hasEntry;
  requestPackLink.href = packRequestAddress(packEntryInput.value, extensionVersion);
}

/** Returns the stored ends of blocks, or none when nothing readable is stored. */
function blockExpiriesFrom(storedItems: Record<string, unknown>): BlockExpiryMap {
  const storedExpiries: unknown = storedItems[blockExpiryStorageKey];
  return isBlockExpiryMap(storedExpiries) ? storedExpiries : {};
}

/** Sets or clears (undefined) when a pack's block ends. */
async function setBlockExpiry(packId: string, expiry: BlockExpiry | undefined): Promise<void> {
  const storedItems = await chrome.storage.local.get(blockExpiryStorageKey);
  const { [packId]: _replacedExpiry, ...otherExpiries } = blockExpiriesFrom(storedItems);
  await chrome.storage.local.set({
    [blockExpiryStorageKey]:
      expiry === undefined ? otherExpiries : { ...otherExpiries, [packId]: expiry },
  });
}

/** Records one check-in answer for a pack; a block until watched ends with it. */
async function recordCheckIn(packId: string, spoiled: boolean): Promise<void> {
  const storedItems = await chrome.storage.local.get([checkInsStorageKey, blockExpiryStorageKey]);
  const storedCheckIns: unknown = storedItems[checkInsStorageKey];
  const currentCheckIns = isCheckInList(storedCheckIns) ? storedCheckIns : [];
  const newCheckIn: CheckIn = { packId, spoiled, answeredAt: new Date().toISOString() };
  await chrome.storage.local.set({ [checkInsStorageKey]: [...currentCheckIns, newCheckIn] });
  if (blockExpiriesFrom(storedItems)[packId]?.kind === "until-watched") await removePack(packId);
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

/** Removes a pack from the block list, from strict mode and from the ends of blocks. */
async function removePack(packId: string): Promise<void> {
  const storedItems = await chrome.storage.local.get([
    blockListStorageKey,
    strictPacksStorageKey,
    blockExpiryStorageKey,
    importedPacksStorageKey,
    watchedThroughStorageKey,
  ]);
  const { [packId]: _removedWatched, ...otherWatched } = watchedThroughFrom(storedItems);
  const { [packId]: _removedExpiry, ...otherExpiries } = blockExpiriesFrom(storedItems);
  const storedImportedPacks: unknown = storedItems[importedPacksStorageKey];
  choosingDayPackIds.delete(packId);
  await chrome.storage.local.set({
    [importedPacksStorageKey]: (Array.isArray(storedImportedPacks)
      ? storedImportedPacks
      : []
    ).filter((packData: unknown) => (packData as { id?: unknown } | null)?.id !== packId),
    [blockListStorageKey]: blockListFrom(storedItems).filter((blockedId) => blockedId !== packId),
    [strictPacksStorageKey]: stringListFrom(storedItems, strictPacksStorageKey).filter(
      (strictId) => strictId !== packId,
    ),
    [blockExpiryStorageKey]: otherExpiries,
    [watchedThroughStorageKey]: otherWatched,
  });
}

/** Returns the stored last watched episodes, or none when nothing readable is stored. */
function watchedThroughFrom(storedItems: Record<string, unknown>): WatchedThroughMap {
  const storedWatched: unknown = storedItems[watchedThroughStorageKey];
  return isWatchedThroughMap(storedWatched) ? storedWatched : {};
}

let pendingWatchedWrite: Promise<void> = Promise.resolve(); // the tail of the episode writes

/**
 * Sets or clears (undefined) the last episode of a title the person has watched. Each write reads
 * the map and writes it back, so writes run one after another: two changes in quick succession
 * would otherwise both read the old map, and the slower would undo the faster.
 */
function setWatchedThrough(packId: string, episode: string | undefined): Promise<void> {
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

/** Returns a number input for a season or an episode, counted from 1. */
function episodeNumberInput(
  inputId: string,
  label: string,
  value: number | undefined,
): HTMLInputElement {
  const numberInput = document.createElement("input");
  numberInput.type = "number";
  numberInput.id = inputId;
  numberInput.min = "1";
  numberInput.step = "1";
  numberInput.className = "episode-number";
  numberInput.setAttribute("aria-label", label);
  if (value !== undefined) numberInput.value = String(value);
  return numberInput;
}

/** Returns the "watched up to" choice of a title whose pack places its names by episode. */
function watchedThroughBlock(pack: Pack, watchedEpisode: string | undefined): HTMLDivElement {
  const watchedBlock = document.createElement("div");
  watchedBlock.className = "watched-through";
  const watchedPosition = parseEpisode(watchedEpisode ?? "");
  const seasonInput = episodeNumberInput(
    `watched-season-${pack.id}`,
    "Season watched up to",
    watchedPosition?.season,
  );
  const episodeInput = episodeNumberInput(
    `watched-episode-${pack.id}`,
    "Episode watched up to",
    watchedPosition?.episode,
  );
  /**
   * Stores both numbers as one episode once both are set, and clears it once both are empty; one
   * box filled while the other is still empty (the person is typing) changes nothing.
   */
  const storeWatchedThrough = (): void => {
    const position = parseEpisode(`S${seasonInput.value}E${episodeInput.value}`);
    if (seasonInput.value === "" && episodeInput.value === "") {
      void setWatchedThrough(pack.id, undefined);
    } else if (position !== undefined) {
      void setWatchedThrough(pack.id, episodeText(position));
    }
  };
  seasonInput.addEventListener("change", storeWatchedThrough);
  episodeInput.addEventListener("change", storeWatchedThrough);
  const watchedLabel = document.createElement("span");
  watchedLabel.textContent = "Watched up to season ";
  const episodeLabel = document.createElement("span");
  episodeLabel.textContent = " episode ";
  const watchedNote = document.createElement("p");
  watchedNote.className = "note";
  watchedNote.id = `watched-text-${pack.id}`;
  const metCount =
    pack.strong.length +
    pack.weak.length -
    termsNotYetMet(pack.strong, pack.firstAppearance, watchedPosition).length -
    termsNotYetMet(pack.weak, pack.firstAppearance, watchedPosition).length;
  watchedNote.textContent =
    watchedPosition === undefined
      ? "Set where you are, and the names you have already met stop being blurred."
      : `Watched up to ${episodeText(watchedPosition)}: ${metCount} name${metCount === 1 ? "" : "s"} you have met ${metCount === 1 ? "is" : "are"} no longer blurred; later and unplaced names still are.`;
  watchedBlock.append(watchedLabel, seasonInput, episodeLabel, episodeInput, watchedNote);
  return watchedBlock;
}

/** Returns today's date in the person's time zone, as YYYY-MM-DD. */
function todayAsLocalDay(): string {
  const today = new Date();
  const month = String(today.getMonth() + 1).padStart(2, "0");
  const day = String(today.getDate()).padStart(2, "0");
  return `${today.getFullYear()}-${month}-${day}`;
}

/** Returns how a block ends, as words: "until you remove it", "until Sun, Oct 25"... */
function expiryDescription(expiry: BlockExpiry | undefined): string {
  if (expiry === undefined) return "Blocked until you remove it.";
  if (expiry.kind === "until-watched") return "Blocked until you mark it watched.";
  const endDay = new Date(expiry.until).toLocaleDateString(undefined, {
    weekday: "short",
    month: "short",
    day: "numeric",
  });
  return `Blocked until the end of ${endDay}.`;
}

/** Returns the block's end: a choice of how it ends, the day when it is a date, and its words. */
function blockExpiryBlock(packId: string, expiry: BlockExpiry | undefined): HTMLDivElement {
  const expiryBlock = document.createElement("div");
  expiryBlock.className = "block-expiry";
  const expiryDescriptionLine = document.createElement("p");
  expiryDescriptionLine.className = "note";
  expiryDescriptionLine.id = `expiry-text-${packId}`;
  expiryDescriptionLine.textContent = expiryDescription(expiry);
  const expiryChoice = document.createElement("select");
  expiryChoice.id = `expiry-${packId}`;
  expiryChoice.setAttribute("aria-label", "When the block ends");
  for (const [optionValue, optionLabel] of [
    ["keep", "Until I remove it"],
    ["until-watched", "Until I mark it watched"],
    ["until-date", "Until a date"],
  ] as const) {
    const option = document.createElement("option");
    option.value = optionValue;
    option.textContent = optionLabel;
    expiryChoice.append(option);
  }
  const isChoosingDay = choosingDayPackIds.has(packId) || expiry?.kind === "until-date";
  expiryChoice.value = isChoosingDay ? "until-date" : (expiry?.kind ?? "keep");
  expiryChoice.addEventListener("change", () => {
    if (expiryChoice.value === "until-date") {
      choosingDayPackIds.add(packId);
      void showStoredState();
      return;
    }
    choosingDayPackIds.delete(packId);
    void setBlockExpiry(
      packId,
      expiryChoice.value === "until-watched" ? { kind: "until-watched" } : undefined,
    );
  });
  expiryBlock.append(expiryDescriptionLine, expiryChoice);
  if (isChoosingDay) {
    const dayInput = document.createElement("input");
    dayInput.type = "date";
    dayInput.id = `expiry-date-${packId}`;
    dayInput.min = todayAsLocalDay();
    dayInput.setAttribute("aria-label", "Last day of the block");
    if (expiry?.kind === "until-date") {
      const endMoment = new Date(expiry.until);
      const month = String(endMoment.getMonth() + 1).padStart(2, "0");
      const day = String(endMoment.getDate()).padStart(2, "0");
      dayInput.value = `${endMoment.getFullYear()}-${month}-${day}`;
    }
    dayInput.addEventListener("change", () => {
      if (dayInput.value.length === 0) return;
      choosingDayPackIds.delete(packId);
      void setBlockExpiry(packId, {
        kind: "until-date",
        until: untilEndOfLocalDay(dayInput.value),
      });
    });
    expiryBlock.append(dayInput);
  }
  return expiryBlock;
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

/** Returns a blocked title's list item: badge, strict switch, its end, terms, Remove, check-in. */
function blockedPackItem(
  packId: string,
  strictPackIds: readonly string[],
  expiries: BlockExpiryMap,
  watchedThrough: WatchedThroughMap,
): HTMLLIElement {
  const listItem = document.createElement("li");
  const pack = availablePacks.find((candidate) => candidate.id === packId);
  const titleLine = document.createElement("span");
  titleLine.className = "pack-title";
  titleLine.textContent = `${pack?.title ?? packId} `;
  listItem.append(titleLine);
  if (pack !== undefined) {
    const badge = document.createElement("span");
    badge.className = `badge badge-${pack.imported === true ? "imported" : pack.quality}`;
    badge.id = `badge-${packId}`;
    badge.textContent = packDetailsView(pack, false).badgeLabel;
    listItem.append(badge);
  }
  listItem.append(
    actionButton(`remove-${packId}`, "Remove", () => {
      void removePack(packId);
    }),
  );
  if (pack !== undefined) {
    listItem.append(
      " ",
      actionButton(`export-${packId}`, "Export", () => {
        downloadPackFile(`${pack.id}.json`, packFileText(pack));
      }),
    );
  }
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
  listItem.append(strictLabel, blockExpiryBlock(packId, expiries[packId]));
  if (pack !== undefined && Object.keys(pack.firstAppearance).length > 0) {
    listItem.append(watchedThroughBlock(pack, watchedThrough[packId]));
  }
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

let latestRenderNumber = 0; // counts renders, so only the newest read is drawn
let drawnBlockedListSignature = ""; // what the blocked list was last drawn from

/**
 * Shows everything the popup reads from storage. Several changes can land at once and their reads
 * finish in any order, so a read that a newer one has overtaken draws nothing.
 */
async function showStoredState(): Promise<void> {
  latestRenderNumber += 1;
  const renderNumber = latestRenderNumber;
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
    blockExpiryStorageKey,
    importedPacksStorageKey,
    watchedThroughStorageKey,
    scoreTeamsStorageKey,
    syncEnabledStorageKey,
  ]);
  if (renderNumber !== latestRenderNumber) return;
  sitesOnlyCheckbox.checked = storedItems[sitesOnlyStorageKey] === true;
  syncEnabledCheckbox.checked = storedItems[syncEnabledStorageKey] === true;
  availablePacks = availablePacksFrom(
    storedItems[trendingStorageKey],
    storedItems[keptPacksStorageKey],
    storedItems[importedPacksStorageKey],
  );
  showResolution();
  showTrending(storedItems[trendingStorageKey]);
  const strictPackIds = stringListFrom(storedItems, strictPacksStorageKey);
  const blockExpiries = blockExpiriesFrom(storedItems);
  const watchedThrough = watchedThroughFrom(storedItems);
  reportMissedLink.href = missedSpoilerReportAddress(
    blockListFrom(storedItems).map(
      (packId) => availablePacks.find((pack) => pack.id === packId)?.title ?? packId,
    ),
    extensionVersion,
  );
  // The list is redrawn only when something it shows has changed: redrawing it on every storage
  // change (a page counting a blur, the worker's rebuilt term set) wiped what the person was
  // typing in it, and closed a terms list they had opened (UI-10).
  const blockedPackIds = blockListFrom(storedItems);
  const blockedListSignature = JSON.stringify([
    blockedPackIds,
    strictPackIds,
    blockExpiries,
    watchedThrough,
    blockedPackIds.map((packId) => availablePacks.find((pack) => pack.id === packId) ?? packId),
    [...confirmingPackIds],
    [...revealedPackIds],
    [...choosingDayPackIds],
  ]);
  if (blockedListSignature !== drawnBlockedListSignature) {
    drawnBlockedListSignature = blockedListSignature;
    blockedPacksList.replaceChildren(
      ...blockedPackIds.map((packId) =>
        blockedPackItem(packId, strictPackIds, blockExpiries, watchedThrough),
      ),
    );
  }
  scoreTeamsList.replaceChildren(
    ...stringListFrom(storedItems, scoreTeamsStorageKey).map((team) => {
      const listItem = document.createElement("li");
      listItem.textContent = `${team} `;
      listItem.append(
        actionButton(
          `score-watched-${scorePackOf(team).packId.replace(/^scores-/, "")}`,
          "I watched the game",
          () => {
            void removeScoreTeam(team);
          },
        ),
      );
      return listItem;
    }),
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

/** Hides a team's scores, once. */
async function addScoreTeam(): Promise<void> {
  const team = scoreTeamInput.value.trim();
  if (team.length === 0 || team.length > 80 || /[<>]/.test(team)) return;
  const storedItems = await chrome.storage.local.get(scoreTeamsStorageKey);
  const scoreTeams = stringListFrom(storedItems, scoreTeamsStorageKey);
  if (!scoreTeams.some((hiddenTeam) => hiddenTeam.toLowerCase() === team.toLowerCase())) {
    await chrome.storage.local.set({ [scoreTeamsStorageKey]: [...scoreTeams, team] });
  }
  scoreTeamInput.value = "";
}

/** Shows a team's scores again: the person watched the game. */
async function removeScoreTeam(team: string): Promise<void> {
  const storedItems = await chrome.storage.local.get(scoreTeamsStorageKey);
  await chrome.storage.local.set({
    [scoreTeamsStorageKey]: stringListFrom(storedItems, scoreTeamsStorageKey).filter(
      (hiddenTeam) => hiddenTeam !== team,
    ),
  });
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

/** Exports the person's own terms as a pack under the typed title, once it would pass the import. */
async function exportPersonalTerms(): Promise<void> {
  const storedItems = await chrome.storage.local.get(personalTermsStorageKey);
  const personalTerms = stringListFrom(storedItems, personalTermsStorageKey);
  if (personalTerms.length === 0) {
    importResultOutput.textContent = "Add some of your own terms first.";
    return;
  }
  let pack: Pack; // the exported pack; assigned inside the try, since validation can throw
  try {
    pack = validatePack(personalPackData(personalPackTitleInput.value, personalTerms));
  } catch (error) {
    importResultOutput.textContent =
      error instanceof PackValidationError && error.message.startsWith("id")
        ? "Give the pack a title with letters or digits."
        : "Not exported: a term or the title is too long or holds markup.";
    return;
  }
  if (availablePacks.some((knownPack) => knownPack.id === pack.id)) {
    importResultOutput.textContent = `"${pack.title}" is a pack you can already block; choose another title.`;
    return;
  }
  const lintProblems = lintPack(pack, await loadWordLists());
  if (lintProblems.length > 0) {
    importResultOutput.textContent = `Not exported, a friend's import would refuse it: ${lintProblems.slice(0, 3).join("; ")}`;
    return;
  }
  downloadPackFile(`${pack.id}.json`, packFileText(pack));
  importResultOutput.textContent = `Exported ${pack.title} · ${pack.strong.length} terms.`;
}

/** Checks the chosen file and, when it passes, keeps the pack and blocks it. */
async function importPackFile(): Promise<void> {
  const chosenFile = importPackInput.files?.[0];
  importPackInput.value = "";
  if (chosenFile === undefined) return;
  if (chosenFile.size > largestPackFileBytes) {
    importResultOutput.textContent =
      "Not imported: the file is larger than a pack can be (256 KB).";
    return;
  }
  const check = checkPackFile(await chosenFile.text(), await loadWordLists(), availablePacks);
  if (check.outcome === "refused") {
    importResultOutput.textContent = `Not imported: ${check.problems.slice(0, 3).join("; ")}`;
    return;
  }
  if (check.outcome === "already-available") {
    const knownPack = availablePacks.find((candidate) => candidate.id === check.packId);
    await addPackToBlockList(check.packId);
    importResultOutput.textContent = `You already have ${knownPack?.title ?? check.packId}; your copy is now blocked.`;
    return;
  }
  const storedItems = await chrome.storage.local.get([
    blockListStorageKey,
    importedPacksStorageKey,
  ]);
  const storedImportedPacks: unknown = storedItems[importedPacksStorageKey];
  const otherImportedPacks = (Array.isArray(storedImportedPacks) ? storedImportedPacks : []).filter(
    (packData: unknown) => (packData as { id?: unknown } | null)?.id !== check.pack.id,
  );
  const blockedPackIds = blockListFrom(storedItems);
  // One write, so the service worker reads the pack and the block list together.
  await chrome.storage.local.set({
    [importedPacksStorageKey]: [...otherImportedPacks, check.packData].slice(-importedPackLimit),
    [blockListStorageKey]: blockedPackIds.includes(check.pack.id)
      ? blockedPackIds
      : [...blockedPackIds, check.pack.id],
  });
  importResultOutput.textContent = `Imported ${check.pack.title} · ${check.pack.strong.length + check.pack.weak.length} terms; it is now blocked.`;
}

adapterSitesOutput.textContent = siteAdapters
  .map((adapter) => adapterSiteNames[adapter.siteName] ?? adapter.siteName)
  .join(" and ");
syncEnabledCheckbox.addEventListener("change", () => {
  void chrome.storage.local.set({ [syncEnabledStorageKey]: syncEnabledCheckbox.checked });
});
sitesOnlyCheckbox.addEventListener("change", () => {
  void chrome.storage.local.set({ [sitesOnlyStorageKey]: sitesOnlyCheckbox.checked });
});
reportFalseBlurLink.href = falseBlurReportAddress(extensionVersion);
packEntryInput.addEventListener("input", showResolution);
addPackButton.addEventListener("click", () => {
  void addResolvedPack();
});
addScoreTeamButton.addEventListener("click", () => {
  void addScoreTeam();
});
addPersonalTermButton.addEventListener("click", () => {
  void addPersonalTerm();
});
exportPersonalTermsButton.addEventListener("click", () => {
  void exportPersonalTerms();
});
importPackInput.addEventListener("change", () => {
  void importPackFile();
});
deleteAllowRulesButton.addEventListener("click", () => {
  void chrome.storage.local.remove(allowRulesStorageKey);
});
chrome.storage.onChanged.addListener((_changes, areaName) => {
  if (areaName === "local") void showStoredState();
});
void showStoredState();
