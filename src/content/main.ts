/**
 * The content script, injected at document_start (docs/ARCHITECTURE.md, data flow). It observes
 * every insertion from the first moment, reads the active term set, builds the matcher, blurs each
 * matching container before it paints, and reveals one on a click or from the hover card, which
 * also offers "Not a spoiler". On any error it fails open: every mark is removed and the toolbar
 * icon says the page is unprotected. On a site the person turned off, or while paused everywhere,
 * it stands down the same way, quietly (src/storage/pause.ts).
 */

import { adapterForHostname } from "../adapters/site-adapter.ts";
import { buildMatcher, type Matcher, type TermMatch } from "../matcher/matcher.ts";
import {
  type ActiveTermSet,
  emptyActiveTermSet,
  isActiveTermSet,
} from "../packs/active-term-set.ts";
import { type AllowRule, isAllowRuleList, isBlockAllowed } from "../storage/allow-rules.ts";
import { activeTermSetStorageKey, allowRulesStorageKey } from "../storage/keys.ts";
import {
  isPausedOn,
  pausedEverywhereStorageKey,
  pausedSitesStorageKey,
  pauseStateFrom,
} from "../storage/pause.ts";
import type { CountedEvent } from "../storage/weekly-counts.ts";
import type {
  AddAllowRuleMessage,
  CountMessage,
  ProtectionFailedMessage,
} from "../worker/messages.ts";
import { isAllowListedAddress } from "./allow-list.ts";
import {
  blurClassName,
  blurContainer,
  blurReasonOf,
  clearContainer,
  pendingClassName,
  revealContainer,
  revealedClassName,
  stopMarking,
} from "./blur.ts";
import { fingerprintText } from "./fingerprint.ts";
import { installHoverCard } from "./hover.ts";
import { createScheduler } from "./scheduler.ts";
import { strictMatchFor } from "./strict.ts";
import {
  createPageWalk,
  type OwnedText,
  type OwnerRules,
  ownedTextOf,
  walkRootOf,
} from "./walker.ts";

let hasFailedOpen = false; // once protection fails or is paused on this page, it stays off

/** Stops protecting the page and leaves it exactly as the site sent it. */
function standDown(): void {
  hasFailedOpen = true;
  pageObserver.disconnect();
  stopMarking(document);
}

/** Stops protecting the page after an error, and has the toolbar icon say it is unprotected. */
function failOpen(error: unknown): void {
  if (hasFailedOpen) return;
  standDown();
  console.warn("Plot Armor stopped protecting this page", error);
  const failureMessage: ProtectionFailedMessage = { type: "protection-failed" };
  void chrome.runtime.sendMessage(failureMessage).catch(() => undefined);
}

/** Stands the page down, quietly, when the person paused Plot Armor here or everywhere. */
function standDownIfPaused(storedItems: Readonly<Record<string, unknown>>): boolean {
  if (hasFailedOpen || !isPausedOn(pauseStateFrom(storedItems), location.hostname)) return false;
  standDown();
  return true;
}

const siteAdapter = adapterForHostname(location.hostname);
const cardSelector = siteAdapter?.containerSelectors.join(",") ?? "";
const ownerRules: OwnerRules = {
  isCard: (element) => cardSelector !== "" && element.matches(cardSelector),
  textAttributes: siteAdapter?.textAttributes ?? [],
};
let currentMatcher: Matcher | undefined; // built once the active term set is read
let currentTermSet: ActiveTermSet = emptyActiveTermSet; // for strict mode's page check
let strictCheckKey = ""; // the address and title the strict check last ran on
let currentStrictMatch: TermMatch | undefined; // set while the page is about a strict title
let hasStrictPack = false; // whether any active pack is in strict mode

let currentAllowRules: readonly AllowRule[] = []; // the person's "Not a spoiler" rules
const packTitleById = new Map<string, string>(); // for the hover card's reason
let unsentBlurCount = 0; // blurs not yet added to the person's week
let isObservingPage = false; // set once a non-empty term set has started the first walk
/** How long the page may stay hidden waiting for the term set before protection fails open. */
const termSetWaitMilliseconds = 3000;

/** Sends a message to the service worker; a sleeping or reloaded worker loses nothing on the page. */
function sendToWorker(message: CountMessage | AddAllowRuleMessage): void {
  void chrome.runtime.sendMessage(message).catch(() => undefined);
}

/** Adds an event to the person's week. */
function countEvent(countedEvent: CountedEvent, amount: number): void {
  sendToWorker({ type: "count", countedEvent, amount });
}

/** Returns the strict title this page is about, checking again when its address or title changes. */
function strictMatchForPage(): TermMatch | undefined {
  const checkKey = `${location.href}\n${document.title}`;
  if (checkKey !== strictCheckKey) {
    strictCheckKey = checkKey;
    currentStrictMatch = strictMatchFor(location.href, document.title, currentTermSet);
  }
  return currentStrictMatch;
}

/** Matches one finished owner, and blurs or clears it. */
function scanOwned(owned: OwnedText): void {
  const owner = owned.owner;
  if (currentMatcher === undefined || owner.classList.contains(revealedClassName)) return;
  // A block that holds a text field is never blurred: the person's own typing stays readable.
  const firstMatch =
    owned.holdsField && !owned.isCard
      ? undefined
      : (currentMatcher.findMatches(owned.text)[0] ??
        // On a page about a strict title, every block with text blurs, named by the trigger.
        (hasStrictPack && owned.text.trim().length > 0 ? strictMatchForPage() : undefined));
  const isAllowed =
    firstMatch !== undefined &&
    isBlockAllowed(currentAllowRules, firstMatch, fingerprintText(owned.text));
  if (firstMatch === undefined || isAllowed) {
    clearContainer(owner, owned.isCard);
  } else {
    if (!owner.classList.contains(blurClassName)) unsentBlurCount += 1;
    blurContainer(owner, firstMatch);
  }
}

/** Reveals one blurred container and counts it. */
function revealAndCount(container: Element): void {
  revealContainer(container);
  countEvent("revealed", 1);
}

/** Reveals a container and stores a rule for its match and text fingerprint, never its address. */
function markNotASpoiler(container: Element): void {
  const blurReason = blurReasonOf(container);
  revealContainer(container);
  if (blurReason === undefined) return;
  const blockFingerprint = fingerprintText(ownedTextOf(container, ownerRules));
  currentAllowRules = [
    ...currentAllowRules,
    {
      packId: blurReason.packId,
      term: blurReason.term,
      fingerprint: blockFingerprint,
      createdAt: "",
    },
  ];
  sendToWorker({
    type: "add-allow-rule",
    packId: blurReason.packId,
    term: blurReason.term,
    fingerprint: blockFingerprint,
  });
  countEvent("not-a-spoiler", 1);
}

const scheduler = createScheduler<Element, OwnedText>({
  onError: failOpen,
  createWalk: (root) => createPageWalk(root, ownerRules),
  contains: (outer, inner) => outer !== inner && outer.contains(inner),
  scanOwned,
  markPending: (root) => root.classList.add(pendingClassName),
  clearPending: (root) => root.classList.remove(pendingClassName),
  now: () => performance.now(),
  deferSlice: (continueQueue) => setTimeout(continueQueue, 0),
});

/**
 * Queues the walks that cover changed nodes. Only the topmost changes are looked at: a node whose
 * parent changed in the same batch is inside a part already queued. Whitespace between elements
 * holds nothing to read.
 */
function enqueueWalksOf(changedNodes: readonly Node[]): void {
  const changedNodeSet = new Set(changedNodes);
  const walkRoots = new Set<Element>();
  for (const changedNode of changedNodeSet) {
    if (changedNode.nodeType === Node.TEXT_NODE && (changedNode.nodeValue ?? "").trim() === "") {
      continue;
    }
    const parentNode = changedNode.parentNode;
    if (parentNode !== null && changedNodeSet.has(parentNode)) continue;
    const walkRoot = walkRootOf(changedNode, ownerRules);
    if (walkRoot !== undefined) walkRoots.add(walkRoot);
  }
  for (const walkRoot of walkRoots) scheduler.enqueue(walkRoot);
}

const pageObserver = new MutationObserver((mutationRecords) => {
  try {
    const changedNodes: Node[] = [];
    for (const mutationRecord of mutationRecords) {
      if (mutationRecord.type === "characterData") changedNodes.push(mutationRecord.target);
      changedNodes.push(...mutationRecord.addedNodes);
    }
    enqueueWalksOf(changedNodes);
    scheduler.runSlice();
  } catch (error) {
    failOpen(error);
  }
});

/** Reads the active term set and gives the scheduler a matcher built from it. */
async function loadMatcher(): Promise<void> {
  const storedItems = await chrome.storage.local.get([
    activeTermSetStorageKey,
    allowRulesStorageKey,
    pausedEverywhereStorageKey,
    pausedSitesStorageKey,
  ]);
  if (standDownIfPaused(storedItems)) return;
  const storedTermSet: unknown = storedItems[activeTermSetStorageKey];
  if (storedTermSet !== undefined && !isActiveTermSet(storedTermSet)) {
    throw new Error("the stored active term set is malformed");
  }
  const storedRules: unknown = storedItems[allowRulesStorageKey];
  currentAllowRules = isAllowRuleList(storedRules) ? storedRules : [];
  const activeTermSet = storedTermSet ?? emptyActiveTermSet;
  packTitleById.clear();
  for (const packTerms of activeTermSet.packs) packTitleById.set(packTerms.packId, packTerms.title);
  currentTermSet = activeTermSet;
  hasStrictPack = activeTermSet.packs.some((packTerms) => packTerms.strict === true);
  strictCheckKey = "";
  currentMatcher = buildMatcher(activeTermSet);
  if (activeTermSet.packs.length === 0) {
    // Nothing is blocked: nothing to read or watch until the block list changes.
    document.documentElement.classList.remove(pendingClassName);
    return;
  }
  if (!isObservingPage) {
    isObservingPage = true;
    pageObserver.observe(document.documentElement, {
      childList: true,
      subtree: true,
      characterData: true,
    });
    scheduler.startScanning(document.documentElement);
  } else {
    scheduler.enqueue(document.documentElement);
  }
  scheduler.runSlice();
}

/** Observes the page from its first moment and installs the reveal, hover and storage listeners. */
function startProtecting(): void {
  // Until the term set arrives the page stays hidden whole: one mark, and no mutation to read,
  // since the first walk covers everything parsed by then (PERF-05). A term set that never comes
  // fails open rather than leave the page blank.
  document.documentElement.classList.add(pendingClassName);
  setTimeout(() => {
    if (currentMatcher === undefined) failOpen(new Error("the term set did not arrive"));
  }, termSetWaitMilliseconds);

  // A click on a blurred block reveals it, and does not follow a link inside it.
  window.addEventListener(
    "click",
    (clickEvent) => {
      if (hasFailedOpen || !(clickEvent.target instanceof Element)) return;
      const blurredContainer = clickEvent.target.closest(`.${blurClassName}`);
      if (blurredContainer === null) return;
      clickEvent.preventDefault();
      clickEvent.stopImmediatePropagation();
      revealAndCount(blurredContainer);
    },
    { capture: true },
  );

  // Enter or Space on a focused blurred block reveals it, as a click does: the block is a button
  // for the keyboard and screen readers (blur.ts, spokenBlurLabel).
  window.addEventListener(
    "keydown",
    (keyEvent) => {
      if (hasFailedOpen || (keyEvent.key !== "Enter" && keyEvent.key !== " ")) return;
      if (!(keyEvent.target instanceof Element)) return;
      if (!keyEvent.target.classList.contains(blurClassName)) return;
      keyEvent.preventDefault();
      keyEvent.stopImmediatePropagation();
      const revealedBlock = keyEvent.target;
      revealAndCount(revealedBlock);
      // Focus stays where the reader is: on the block's first link or control, or on the block.
      const firstControl = revealedBlock.querySelector<HTMLElement>(
        "a[href], button, input, select, textarea, [tabindex]",
      );
      (firstControl ?? (revealedBlock instanceof HTMLElement ? revealedBlock : null))?.focus();
    },
    { capture: true },
  );

  installHoverCard({
    reasonFor: (container) => {
      const blurReason = blurReasonOf(container);
      if (blurReason === undefined || hasFailedOpen) return undefined;
      return `${blurReason.term} · ${packTitleById.get(blurReason.packId) ?? blurReason.packId}`;
    },
    onShow: revealAndCount,
    onNotASpoiler: markNotASpoiler,
  });

  // Blurs are added to the person's week in batches, so a long feed does not wake the worker per post.
  const blurCountIntervalMilliseconds = 2000;
  setInterval(() => {
    if (unsentBlurCount === 0 || hasFailedOpen) return;
    countEvent("blurred", unsentBlurCount);
    unsentBlurCount = 0;
  }, blurCountIntervalMilliseconds);

  chrome.storage.onChanged.addListener((changes, areaName) => {
    if (areaName !== "local" || hasFailedOpen) return;
    if (pausedEverywhereStorageKey in changes || pausedSitesStorageKey in changes) {
      // Pausing applies at once; resuming waits for the page's next load.
      chrome.storage.local
        .get([pausedEverywhereStorageKey, pausedSitesStorageKey])
        .then(standDownIfPaused)
        .catch(failOpen);
    } else if (activeTermSetStorageKey in changes) {
      loadMatcher().catch(failOpen);
    } else if (allowRulesStorageKey in changes) {
      const changedRules: unknown = changes[allowRulesStorageKey]?.newValue;
      currentAllowRules = isAllowRuleList(changedRules) ? changedRules : [];
    }
  });

  loadMatcher().catch(failOpen);
}

// The service worker never injects this script on an allow-listed site; if it runs there anyway,
// it touches nothing.
if (!isAllowListedAddress(location.href)) startProtecting();
