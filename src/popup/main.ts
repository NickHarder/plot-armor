/**
 * The popup, one short screen: turns Plot Armor off on the current site or everywhere
 * (src/storage/pause.ts) and says how the open page stands; resolves what the person types to a
 * pack and adds it to the block list, or blurs the words themselves when no pack names them; shows
 * each blocked pack with its badge and Remove, which can be undone, and, behind "Options", its strict-mode switch,
 * when its block ends (UC7, src/storage/block-expiry.ts), the episode watched up to
 * (src/storage/episode-scope.ts), its terms only after a confirmation (they can spoil), its export
 * as a file and "I watched it. Was I spoiled?"; offers the trending titles that have a pack, one tap
 * each (UC-02); and links to the report forms, the settings page (src/popup/settings.ts) and the
 * privacy page. Everything stays in chrome.storage.local, and every text is written with
 * textContent (trust boundary TB-06).
 */

import { adapterForHostname } from "../adapters/site-adapter.ts";
import { isAllowListedAddress } from "../content/allow-list.ts";
import { isDailyPayload } from "../download/daily-bundle.ts";
import { availablePacksFrom } from "../packs/available-packs.ts";
import { bundledPacks } from "../packs/bundled-packs.ts";
import type { Pack } from "../packs/pack.ts";
import { packFileText } from "../packs/pack-files.ts";
import { type PackResolution, resolvePackEntry } from "../packs/resolve.ts";
import {
  type BlockExpiry,
  type BlockExpiryMap,
  untilEndOfLocalDay,
} from "../storage/block-expiry.ts";
import {
  episodeText,
  parseEpisode,
  termsNotYetMet,
  type WatchedThroughMap,
} from "../storage/episode-scope.ts";
import {
  blockExpiryStorageKey,
  blockListFrom,
  blockListStorageKey,
  importedPacksStorageKey,
  keptPacksStorageKey,
  personalTermsStorageKey,
  sitesOnlyStorageKey,
  strictPacksStorageKey,
  stringListFrom,
  trendingStorageKey,
  watchedThroughStorageKey,
} from "../storage/keys.ts";
import {
  isPausedOn,
  pausedEverywhereStorageKey,
  pausedSitesStorageKey,
  pauseStateFrom,
  siteOfHostname,
  withSitePaused,
  withSiteResumed,
} from "../storage/pause.ts";
import { isPageStatus, type PageStatus } from "../worker/messages.ts";
import {
  blockExpiriesFrom,
  recordCheckIn,
  removeTitle,
  restoreTitle,
  setBlockExpiry,
  setStrictMode,
  setWatchedThrough,
  watchedThroughFrom,
} from "./blocked-titles.ts";
import { addOwnTerm, ownTermProblem, removeOwnTerm } from "./own-terms.ts";
import { packDetailsView } from "./pack-details.ts";
import {
  falseBlurReportAddress,
  missedSpoilerReportAddress,
  packRequestAddress,
} from "./report-links.ts";
import { actionButton, addPackToBlockList, downloadPackFile, requiredElement } from "./shared.ts";

const packEntryForm = requiredElement<HTMLFormElement>("pack-form");
const packEntryInput = requiredElement<HTMLInputElement>("pack-entry");
const packResolutionOutput = requiredElement<HTMLParagraphElement>("pack-resolution");
const addPackButton = requiredElement<HTMLButtonElement>("add-pack");
const knownTitlesList = requiredElement<HTMLDataListElement>("known-titles");
const blurWordsButton = requiredElement<HTMLButtonElement>("blur-words");
const undoText = requiredElement<HTMLSpanElement>("undo-text");
const undoButton = requiredElement<HTMLButtonElement>("undo-remove");
const nothingBlockedNote = requiredElement<HTMLParagraphElement>("nothing-blocked");
const ownTermsList = requiredElement<HTMLUListElement>("own-terms");
const blockedPacksList = requiredElement<HTMLUListElement>("blocked-packs");
const trendingList = requiredElement<HTMLUListElement>("trending");
const trendingHeading = requiredElement<HTMLHeadingElement>("trending-heading");
const trendingAsOfOutput = requiredElement<HTMLParagraphElement>("trending-as-of");
const pauseStatusOutput = requiredElement<HTMLParagraphElement>("pause-status");
const pageStatusOutput = requiredElement<HTMLParagraphElement>("page-status");
const siteRow = requiredElement<HTMLDivElement>("site-row");
const siteLabel = requiredElement<HTMLSpanElement>("site-label");
const toggleSiteButton = requiredElement<HTMLButtonElement>("toggle-site");
const togglePauseButton = requiredElement<HTMLButtonElement>("toggle-pause");
const openSettingsButton = requiredElement<HTMLButtonElement>("open-settings");
const requestPackLink = requiredElement<HTMLAnchorElement>("request-pack");
const reportMissedLink = requiredElement<HTMLAnchorElement>("report-missed");
const reportFalseBlurLink = requiredElement<HTMLAnchorElement>("report-false-blur");
const extensionVersion = chrome.runtime.getManifest().version;

let currentResolution: PackResolution | undefined; // what the entry resolves to right now
let availablePacks: readonly Pack[] = bundledPacks; // bundled, downloaded and kept packs
const confirmingPackIds = new Set<string>(); // packs whose reveal warning is showing
const revealedPackIds = new Set<string>(); // packs whose terms the person chose to see
const choosingDayPackIds = new Set<string>(); // packs whose "until a date" waits for its day
const openOptionsPackIds = new Set<string>(); // packs whose options the person opened
const answeredPackIds = new Set<string>(); // packs whose check-in was answered in this popup
let currentTab: { id: number | undefined; address: URL } | undefined; // the page it opened over
let undoLastRemoval: (() => Promise<void>) | undefined; // puts the last removed item back
let blockedPackIds: readonly string[] = []; // the block list as last read

/** Shows what the current entry resolves to, and what can be done with it. */
function showResolution(): void {
  const typedEntry = packEntryInput.value.trim();
  currentResolution = resolvePackEntry(typedEntry, availablePacks);
  const isAlreadyBlocked =
    currentResolution !== undefined && blockedPackIds.includes(currentResolution.packId);
  const isUnknown = typedEntry.length > 0 && currentResolution === undefined;
  if (currentResolution === undefined) {
    packResolutionOutput.textContent = isUnknown ? "No pack for that yet." : "";
  } else {
    packResolutionOutput.textContent = isAlreadyBlocked
      ? `${currentResolution.title} is already blocked.`
      : `${currentResolution.title} · ${currentResolution.termCount} terms`;
  }
  addPackButton.disabled = currentResolution === undefined || isAlreadyBlocked;
  // A title with no pack can still be blurred by its own words, and asked for: the request holds
  // only what the person typed (PV-04).
  blurWordsButton.hidden = !isUnknown;
  const wordNoun = /\s/.test(typedEntry.trim()) ? "words" : "word";
  blurWordsButton.textContent = `Blur the ${wordNoun} “${typedEntry}”`;
  requestPackLink.hidden = !isUnknown;
  requestPackLink.href = packRequestAddress(typedEntry, extensionVersion);
}

/** Empties the entry and says what was just added in its place. */
function finishEntry(confirmation: string): void {
  packEntryInput.value = "";
  showResolution();
  packResolutionOutput.textContent = confirmation;
  packEntryInput.focus();
}

/**
 * Adds the resolved title. With no pack for the entry, Enter moves to the button that blurs its
 * words instead, so nothing is added that the person did not read first.
 */
async function addTypedEntry(): Promise<void> {
  if (currentResolution === undefined) {
    if (!blurWordsButton.hidden) blurWordsButton.focus();
    return;
  }
  const { packId, title } = currentResolution;
  if (addPackButton.disabled) return;
  await addPackToBlockList(packId);
  finishEntry(`${title} is blocked.`);
}

/** Adds the typed words as the person's own term. */
async function blurTypedWords(): Promise<void> {
  const typedWords = packEntryInput.value.trim();
  const problem = ownTermProblem(typedWords);
  if (problem !== undefined) {
    packResolutionOutput.textContent = problem;
    return;
  }
  await addOwnTerm(typedWords);
  finishEntry(`“${typedWords}” now blurs wherever it appears.`);
}

/** Says what was removed and offers to put it back; the keyboard's focus goes there. */
function offerUndo(removedName: string, undoRemoval: () => Promise<void>): void {
  undoLastRemoval = undoRemoval;
  undoText.textContent = `Removed ${removedName}. `;
  undoButton.hidden = false;
  undoButton.focus();
}

/** Puts the last removed item back. */
async function undoRemoval(): Promise<void> {
  const undoStep = undoLastRemoval;
  undoLastRemoval = undefined;
  undoText.textContent = "";
  undoButton.hidden = true;
  packEntryInput.focus();
  await undoStep?.();
}

/** Removes a title from the block list, and offers to undo it. */
async function removeBlockedTitle(packId: string): Promise<void> {
  const title = availablePacks.find((pack) => pack.id === packId)?.title ?? packId;
  choosingDayPackIds.delete(packId);
  const removedTitle = await removeTitle(packId);
  offerUndo(title, () => restoreTitle(removedTitle));
}

/** Records whether the person was spoiled; a block until watched ends with the answer. */
async function answerCheckIn(packId: string, spoiled: boolean): Promise<void> {
  answeredPackIds.add(packId);
  const endsBlock = await recordCheckIn(packId, spoiled);
  if (endsBlock) await removeBlockedTitle(packId);
  else await showStoredState();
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

/**
 * Returns a blocked title's list item: its title, badge and Remove, then, behind "Options", its
 * strict switch, its end, the episode watched up to, its terms, its export and the check-in.
 */
function blockedPackItem(
  packId: string,
  strictPackIds: readonly string[],
  expiries: BlockExpiryMap,
  watchedThrough: WatchedThroughMap,
): HTMLLIElement {
  const listItem = document.createElement("li");
  const pack = availablePacks.find((candidate) => candidate.id === packId);
  const titleLine = document.createElement("div");
  titleLine.className = "pack-head";
  const titleText = document.createElement("span");
  titleText.className = "pack-title";
  titleText.textContent = `${pack?.title ?? packId} `;
  titleLine.append(titleText);
  if (pack !== undefined) {
    const badge = document.createElement("span");
    badge.className = `badge badge-${pack.imported === true ? "imported" : pack.quality}`;
    badge.id = `badge-${packId}`;
    badge.textContent = packDetailsView(pack, false).badgeLabel;
    titleLine.append(badge);
  }
  const removeButton = actionButton(`remove-${packId}`, "Remove", () => {
    void removeBlockedTitle(packId);
  });
  removeButton.setAttribute("aria-label", `Remove ${pack?.title ?? packId}`);
  titleLine.append(removeButton);
  listItem.append(titleLine);

  // The rest is folded away, so a long block list stays one short screen. The fold stays as the
  // person left it when the list is redrawn.
  const optionsFold = document.createElement("details");
  optionsFold.className = "pack-options";
  optionsFold.id = `options-${packId}`;
  optionsFold.open = openOptionsPackIds.has(packId);
  optionsFold.addEventListener("toggle", () => {
    if (optionsFold.open) openOptionsPackIds.add(packId);
    else openOptionsPackIds.delete(packId);
  });
  const optionsSummary = document.createElement("summary");
  optionsSummary.textContent = "Options";
  optionsFold.append(optionsSummary);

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
  optionsFold.append(strictLabel, blockExpiryBlock(packId, expiries[packId]));
  if (pack !== undefined && Object.keys(pack.firstAppearance).length > 0) {
    optionsFold.append(watchedThroughBlock(pack, watchedThrough[packId]));
  }
  if (pack !== undefined) {
    optionsFold.append(packTermsBlock(pack));
    if (pack.credit !== undefined) {
      const credit = document.createElement("p");
      credit.className = "note";
      credit.textContent = `Built from ${pack.credit}.`;
      optionsFold.append(credit);
    }
  }
  const checkInLine = document.createElement("span");
  checkInLine.className = "check-in";
  if (answeredPackIds.has(packId)) {
    checkInLine.textContent = "Noted. Remove the title when you no longer need it.";
  } else {
    checkInLine.textContent = "I watched it. Was I spoiled? ";
    for (const [answerLabel, spoiled] of [
      ["No", false],
      ["Yes", true],
    ] as const) {
      checkInLine.append(
        actionButton(`check-in-${spoiled ? "yes" : "no"}-${packId}`, answerLabel, () => {
          void answerCheckIn(packId, spoiled);
        }),
      );
    }
  }
  optionsFold.append(checkInLine);
  if (pack !== undefined) {
    const exportRow = document.createElement("p");
    exportRow.className = "export-row";
    exportRow.append(
      actionButton(`export-${packId}`, "Export as a file", () => {
        downloadPackFile(`${pack.id}.json`, packFileText(pack));
      }),
    );
    optionsFold.append(exportRow);
  }
  listItem.append(optionsFold);
  return listItem;
}

/** Redraws a list; the keyboard's focus stays at the same place in it, though its row may be gone. */
function redrawList(list: HTMLUListElement, listItems: readonly HTMLLIElement[]): void {
  const focusedRow = [...list.children].findIndex((row) => row.contains(document.activeElement));
  list.replaceChildren(...listItems);
  if (focusedRow === -1) return;
  const nextRow = listItems[Math.min(focusedRow, listItems.length - 1)];
  (nextRow?.querySelector("button") ?? packEntryInput).focus();
}

/** Returns one of the person's own terms as a list item, with its Remove. */
function ownTermItem(ownTerm: string): HTMLLIElement {
  const listItem = document.createElement("li");
  listItem.className = "pack-head";
  const termText = document.createElement("span");
  termText.className = "pack-title";
  termText.textContent = `“${ownTerm}”`;
  const removeButton = document.createElement("button");
  removeButton.type = "button";
  removeButton.textContent = "Remove";
  removeButton.setAttribute("aria-label", `Remove “${ownTerm}”`);
  removeButton.addEventListener("click", () => {
    void removeOwnTerm(ownTerm).then(() => {
      offerUndo(`“${ownTerm}”`, () => addOwnTerm(ownTerm));
    });
  });
  listItem.append(termText, removeButton);
  return listItem;
}

/** Returns a title offered with a one-tap block. */
function offeredTitleItem(pack: Pack, title: string, note: string): HTMLLIElement {
  const listItem = document.createElement("li");
  listItem.className = "pack-head";
  const titleText = document.createElement("span");
  titleText.className = "pack-title";
  titleText.textContent = title;
  const noteText = document.createElement("span");
  noteText.className = "note";
  noteText.textContent = note;
  const blockButton = actionButton(`trending-add-${pack.id}`, "Block", () => {
    void addPackToBlockList(pack.id).then(() => {
      packResolutionOutput.textContent = `${title} is blocked.`;
    });
  });
  blockButton.setAttribute("aria-label", `Block ${title}`);
  // One text that wraps by itself, so the button keeps its place beside a long title.
  const titleWithNote = document.createElement("span");
  titleWithNote.className = "offered-title";
  titleWithNote.append(titleText, " ", noteText);
  listItem.append(titleWithNote, blockButton);
  return listItem;
}

/**
 * Offers titles to block with one tap: the trending ones that have a pack or, before the first
 * daily file arrives, the ones the extension came with. A title already blocked is left out.
 */
function showOfferedTitles(storedTrending: unknown): void {
  const offeredItems: HTMLLIElement[] = [];
  if (isDailyPayload(storedTrending)) {
    trendingHeading.textContent = "Trending now";
    for (const suggestion of storedTrending.trending) {
      const pack = availablePacks.find((candidate) => candidate.id === suggestion.pack);
      if (pack === undefined || blockedPackIds.includes(pack.id)) continue;
      const kind = suggestion.genre === "tv" ? "TV" : "Film";
      const note = pack.quality === "auto" ? `${kind}, auto pack` : kind;
      offeredItems.push(offeredTitleItem(pack, suggestion.title, note));
    }
    const listDay = new Date(`${storedTrending.for_date}T00:00:00`).toLocaleDateString(undefined, {
      month: "short",
      day: "numeric",
    });
    trendingAsOfOutput.textContent =
      offeredItems.length === 0
        ? "You have blocked everything on the list."
        : `Trending as of ${listDay}.`;
  } else {
    trendingHeading.textContent = "Ready to block";
    for (const pack of availablePacks) {
      if (blockedPackIds.includes(pack.id) || pack.imported === true) continue;
      offeredItems.push(offeredTitleItem(pack, pack.title, ""));
    }
    trendingAsOfOutput.textContent = "Trending titles appear here after the first daily download.";
  }
  redrawList(trendingList, offeredItems);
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
    trendingStorageKey,
    keptPacksStorageKey,
    strictPacksStorageKey,
    blockExpiryStorageKey,
    importedPacksStorageKey,
    watchedThroughStorageKey,
    pausedEverywhereStorageKey,
    pausedSitesStorageKey,
    personalTermsStorageKey,
    sitesOnlyStorageKey,
  ]);
  if (renderNumber !== latestRenderNumber) return;
  showPause(storedItems);
  availablePacks = availablePacksFrom(
    storedItems[trendingStorageKey],
    storedItems[keptPacksStorageKey],
    storedItems[importedPacksStorageKey],
  );
  blockedPackIds = blockListFrom(storedItems);
  if (packEntryInput.value.trim() !== "") showResolution();
  knownTitlesList.replaceChildren(
    ...availablePacks
      .filter((pack) => !blockedPackIds.includes(pack.id))
      .map((pack) => {
        const titleOption = document.createElement("option");
        titleOption.value = pack.title;
        return titleOption;
      }),
  );
  showOfferedTitles(storedItems[trendingStorageKey]);
  const ownTerms = stringListFrom(storedItems, personalTermsStorageKey);
  redrawList(ownTermsList, ownTerms.map(ownTermItem));
  nothingBlockedNote.hidden = blockedPackIds.length + ownTerms.length > 0;
  const strictPackIds = stringListFrom(storedItems, strictPacksStorageKey);
  const blockExpiries = blockExpiriesFrom(storedItems);
  const watchedThrough = watchedThroughFrom(storedItems);
  reportMissedLink.href = missedSpoilerReportAddress(
    blockedPackIds.map(
      (packId) => availablePacks.find((pack) => pack.id === packId)?.title ?? packId,
    ),
    extensionVersion,
  );
  // The list is redrawn only when something it shows has changed: redrawing it on every storage
  // change (a page counting a blur, the worker's rebuilt term set) wiped what the person was
  // typing in it, and closed a terms list they had opened (UI-10).
  const blockedListSignature = JSON.stringify([
    blockedPackIds,
    strictPackIds,
    blockExpiries,
    watchedThrough,
    blockedPackIds.map((packId) => availablePacks.find((pack) => pack.id === packId) ?? packId),
    [...confirmingPackIds],
    [...revealedPackIds],
    [...choosingDayPackIds],
    [...answeredPackIds],
  ]);
  if (blockedListSignature !== drawnBlockedListSignature) {
    drawnBlockedListSignature = blockedListSignature;
    // The folds keep the state the person left them in, read from the list as drawn: a toggle
    // event fires after the click, so a redraw in between would otherwise close a fold just opened.
    for (const optionsFold of blockedPacksList.querySelectorAll("details.pack-options")) {
      const foldPackId = optionsFold.id.replace(/^options-/, "");
      if ((optionsFold as HTMLDetailsElement).open) openOptionsPackIds.add(foldPackId);
      else openOptionsPackIds.delete(foldPackId);
    }
    blockedPacksList.replaceChildren(
      ...blockedPackIds.map((packId) =>
        blockedPackItem(packId, strictPackIds, blockExpiries, watchedThrough),
      ),
    );
  }
}

/** Shows a switch as on or off, in its words and to a screen reader. */
function showSwitch(switchButton: HTMLButtonElement, isOn: boolean): void {
  switchButton.textContent = isOn ? "On" : "Off";
  switchButton.setAttribute("aria-checked", String(isOn));
}

/** Shows whether Plot Armor is on, here and everywhere, and why it does nothing where it cannot. */
function showPause(storedItems: Readonly<Record<string, unknown>>): void {
  const pauseState = pauseStateFrom(storedItems);
  const pageAddress = currentTab?.address;
  const currentSite = pageAddress === undefined ? undefined : siteOfHostname(pageAddress.hostname);
  const isSitePaused =
    currentSite !== undefined &&
    isPausedOn({ pausedEverywhere: false, pausedSites: pauseState.pausedSites }, currentSite);
  const isNeverRead = pageAddress !== undefined && isAllowListedAddress(pageAddress.href);
  const isOutsideSitesOnly =
    pageAddress !== undefined &&
    storedItems[sitesOnlyStorageKey] === true &&
    adapterForHostname(pageAddress.hostname) === undefined;
  showSwitch(togglePauseButton, !pauseState.pausedEverywhere);
  siteRow.hidden =
    currentSite === undefined || pauseState.pausedEverywhere || isNeverRead || isOutsideSitesOnly;
  siteLabel.textContent = `On ${currentSite ?? "this site"}`;
  showSwitch(toggleSiteButton, !isSitePaused);
  pauseStatusOutput.textContent = pauseState.pausedEverywhere
    ? "Paused everywhere. Nothing is blurred."
    : isNeverRead
      ? "Plot Armor never runs on banks, email or editors like this one."
      : isOutsideSitesOnly
        ? "Sites-only is on, so nothing is blurred on this site."
        : isSitePaused
          ? `Off on ${currentSite}. Nothing here is blurred.`
          : "";
  pauseStatusOutput.hidden = pauseStatusOutput.textContent === "";
  if (pauseStatusOutput.hidden && pageAddress !== undefined) void showPageStatus();
  else pageStatusOutput.textContent = "";
}

/**
 * Asks every frame of the page how it stands, and says it for the page as a whole; a page where no
 * content script answers needs a reload.
 */
async function showPageStatus(): Promise<void> {
  if (currentTab?.id === undefined) return;
  const frameAnswers = await chrome.scripting
    .executeScript({
      target: { tabId: currentTab.id, allFrames: true },
      func: () => (globalThis as { plotArmorStatus?: () => PageStatus }).plotArmorStatus?.(),
    })
    .catch(() => []);
  if (!pauseStatusOutput.hidden) return;
  const frameStatuses = frameAnswers.map((frameAnswer) => frameAnswer.result).filter(isPageStatus);
  const pageStatus: PageStatus | undefined =
    frameStatuses.length === 0
      ? undefined
      : {
          blurredCount: frameStatuses.reduce((total, status) => total + status.blurredCount, 0),
          hasFailed: frameStatuses.some((status) => status.hasFailed),
        };
  pageStatusOutput.textContent = pageStatusText(pageStatus);
}

/** Returns a page's state in words. */
function pageStatusText(pageStatus: PageStatus | undefined): string {
  if (pageStatus === undefined) return "Reload this page to protect it.";
  if (pageStatus.hasFailed) return "Something went wrong on this page. Reload it to protect it.";
  if (pageStatus.blurredCount === 0) return "Nothing is blurred on this page.";
  return pageStatus.blurredCount === 1
    ? "1 spoiler is blurred on this page."
    : `${pageStatus.blurredCount} spoilers are blurred on this page.`;
}

/** Pauses Plot Armor everywhere, or resumes it. */
async function togglePauseEverywhere(): Promise<void> {
  const storedItems = await chrome.storage.local.get(pausedEverywhereStorageKey);
  await chrome.storage.local.set({
    [pausedEverywhereStorageKey]: storedItems[pausedEverywhereStorageKey] !== true,
  });
}

/** Turns Plot Armor off for the current tab's site, or on again. */
async function toggleCurrentSite(): Promise<void> {
  if (currentTab === undefined) return;
  const { hostname } = currentTab.address;
  const storedItems = await chrome.storage.local.get(pausedSitesStorageKey);
  const pausedSites = pauseStateFrom(storedItems).pausedSites;
  const isSitePaused = isPausedOn({ pausedEverywhere: false, pausedSites }, hostname);
  await chrome.storage.local.set({
    [pausedSitesStorageKey]: isSitePaused
      ? withSiteResumed(pausedSites, hostname)
      : withSitePaused(pausedSites, hostname),
  });
}

/** Reads the page the popup opened over; a browser page has none to protect or turn off. */
async function readCurrentTab(): Promise<void> {
  const [activeTab] = await chrome.tabs.query({ active: true, currentWindow: true });
  const tabAddress = activeTab?.url;
  if (tabAddress === undefined || !URL.canParse(tabAddress)) return;
  const address = new URL(tabAddress);
  if (address.protocol === "http:" || address.protocol === "https:") {
    currentTab = { id: activeTab?.id, address };
  }
}

/** How long a page takes to blur again after a change, before its count is read once more. */
const pageSettleMilliseconds = 400;
let pendingPageStatus: ReturnType<typeof setTimeout> | undefined; // the next read of the count

reportFalseBlurLink.href = falseBlurReportAddress(extensionVersion);
packEntryInput.addEventListener("input", showResolution);
packEntryForm.addEventListener("submit", (submitEvent) => {
  submitEvent.preventDefault();
  void addTypedEntry();
});
packEntryInput.addEventListener("keydown", (keyEvent) => {
  // While Add is disabled the browser submits nothing, so Enter is carried on here.
  if (keyEvent.key !== "Enter" || !addPackButton.disabled || keyEvent.isComposing) return;
  keyEvent.preventDefault();
  void addTypedEntry();
});
blurWordsButton.addEventListener("click", () => {
  void blurTypedWords();
});
undoButton.addEventListener("click", () => {
  void undoRemoval();
});
togglePauseButton.addEventListener("click", () => {
  void togglePauseEverywhere();
});
toggleSiteButton.addEventListener("click", () => {
  void toggleCurrentSite();
});
openSettingsButton.addEventListener("click", () => {
  void chrome.runtime.openOptionsPage();
});
chrome.storage.onChanged.addListener((_changes, areaName) => {
  if (areaName !== "local") return;
  void showStoredState();
  clearTimeout(pendingPageStatus);
  pendingPageStatus = setTimeout(() => {
    if (currentTab !== undefined && pauseStatusOutput.hidden) void showPageStatus();
  }, pageSettleMilliseconds);
});
void readCurrentTab()
  .catch(() => undefined)
  .then(showStoredState);
