/**
 * The popup, one short screen: turns Plot Armor off on the current site or pauses it everywhere
 * (src/storage/pause.ts); resolves what the person types to a pack and adds it to the block list;
 * shows each blocked pack with its badge and Remove, and, behind "Options", its strict-mode switch,
 * when its block ends (UC7, src/storage/block-expiry.ts), the episode watched up to
 * (src/storage/episode-scope.ts), its terms only after a confirmation (they can spoil), its export
 * as a file and "I watched it. Was I spoiled?"; offers the trending titles that have a pack, one tap
 * each (UC-02); and links to the report forms, the settings page (src/popup/settings.ts) and the
 * privacy page. Everything stays in chrome.storage.local, and every text is written with
 * textContent (trust boundary TB-06).
 */

import { isDailyPayload } from "../download/daily-bundle.ts";
import { availablePacksFrom } from "../packs/available-packs.ts";
import { bundledPacks } from "../packs/bundled-packs.ts";
import type { Pack } from "../packs/pack.ts";
import { packFileText } from "../packs/pack-files.ts";
import { type PackResolution, resolvePackEntry } from "../packs/resolve.ts";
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
  blockExpiryStorageKey,
  blockListFrom,
  blockListStorageKey,
  checkInsStorageKey,
  importedPacksStorageKey,
  keptPacksStorageKey,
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
import { packDetailsView } from "./pack-details.ts";
import {
  falseBlurReportAddress,
  missedSpoilerReportAddress,
  packRequestAddress,
} from "./report-links.ts";
import {
  actionButton,
  addPackToBlockList,
  type CheckIn,
  downloadPackFile,
  isCheckInList,
  requiredElement,
} from "./shared.ts";

const packEntryInput = requiredElement<HTMLInputElement>("pack-entry");
const packResolutionOutput = requiredElement<HTMLParagraphElement>("pack-resolution");
const addPackButton = requiredElement<HTMLButtonElement>("add-pack");
const blockedPacksList = requiredElement<HTMLUListElement>("blocked-packs");
const trendingList = requiredElement<HTMLUListElement>("trending");
const trendingAsOfOutput = requiredElement<HTMLParagraphElement>("trending-as-of");
const pauseStatusOutput = requiredElement<HTMLParagraphElement>("pause-status");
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
let currentTabHostname: string | undefined; // the hostname of the tab the popup was opened over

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
  titleLine.append(
    actionButton(`remove-${packId}`, "Remove", () => {
      void removePack(packId);
    }),
  );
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
    trendingStorageKey,
    keptPacksStorageKey,
    strictPacksStorageKey,
    blockExpiryStorageKey,
    importedPacksStorageKey,
    watchedThroughStorageKey,
    pausedEverywhereStorageKey,
    pausedSitesStorageKey,
  ]);
  if (renderNumber !== latestRenderNumber) return;
  showPause(storedItems);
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

/** Adds the resolved pack to the block list, once. */
async function addResolvedPack(): Promise<void> {
  const resolutionToAdd = currentResolution;
  if (resolutionToAdd === undefined) return;
  await addPackToBlockList(resolutionToAdd.packId);
}

/** Shows whether Plot Armor is paused, here or everywhere, and the buttons that change it. */
function showPause(storedItems: Readonly<Record<string, unknown>>): void {
  const pauseState = pauseStateFrom(storedItems);
  const currentSite =
    currentTabHostname === undefined ? undefined : siteOfHostname(currentTabHostname);
  const isSitePaused =
    currentSite !== undefined &&
    isPausedOn({ pausedEverywhere: false, pausedSites: pauseState.pausedSites }, currentSite);
  togglePauseButton.textContent = pauseState.pausedEverywhere ? "Resume" : "Pause everywhere";
  togglePauseButton.setAttribute("aria-pressed", String(pauseState.pausedEverywhere));
  toggleSiteButton.hidden = currentSite === undefined || pauseState.pausedEverywhere;
  toggleSiteButton.textContent = isSitePaused
    ? `Turn on for ${currentSite}`
    : `Turn off for ${currentSite ?? "this site"}`;
  toggleSiteButton.setAttribute("aria-pressed", String(isSitePaused));
  pauseStatusOutput.textContent = pauseState.pausedEverywhere
    ? "Paused everywhere. Nothing is blurred."
    : isSitePaused
      ? `Off on ${currentSite}. Nothing here is blurred.`
      : "";
  pauseStatusOutput.hidden = pauseStatusOutput.textContent === "";
  document.body.classList.toggle("is-paused", pauseState.pausedEverywhere || isSitePaused);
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
  if (currentTabHostname === undefined) return;
  const storedItems = await chrome.storage.local.get(pausedSitesStorageKey);
  const pausedSites = pauseStateFrom(storedItems).pausedSites;
  const isSitePaused = isPausedOn({ pausedEverywhere: false, pausedSites }, currentTabHostname);
  await chrome.storage.local.set({
    [pausedSitesStorageKey]: isSitePaused
      ? withSiteResumed(pausedSites, currentTabHostname)
      : withSitePaused(pausedSites, currentTabHostname),
  });
}

/** Reads the hostname of the tab the popup opened over; a browser page has none to turn off. */
async function readCurrentTabHostname(): Promise<void> {
  const [activeTab] = await chrome.tabs.query({ active: true, currentWindow: true });
  const tabAddress = activeTab?.url;
  if (tabAddress === undefined) return;
  const parsedAddress = URL.canParse(tabAddress) ? new URL(tabAddress) : undefined;
  if (parsedAddress?.protocol === "http:" || parsedAddress?.protocol === "https:") {
    currentTabHostname = parsedAddress.hostname;
  }
}

reportFalseBlurLink.href = falseBlurReportAddress(extensionVersion);
packEntryInput.addEventListener("input", showResolution);
addPackButton.addEventListener("click", () => {
  void addResolvedPack();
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
  if (areaName === "local") void showStoredState();
});
void readCurrentTabHostname()
  .catch(() => undefined)
  .then(showStoredState);
