/**
 * The content script, injected at document_start (docs/ARCHITECTURE.md, data flow). It observes
 * every insertion from the first moment, reads the active term set, builds the matcher, blurs each
 * matching container before it paints, and reveals one on a click or from the hover card, which
 * also offers "Not a spoiler". On any error it fails open: every mark is removed and the toolbar
 * icon says the page is unprotected.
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
import { createContainerFinder } from "./containers.ts";
import { containerText } from "./extract.ts";
import { fingerprintText } from "./fingerprint.ts";
import { installHoverCard } from "./hover.ts";
import { createScheduler } from "./scheduler.ts";
import { strictMatchFor } from "./strict.ts";

let hasFailedOpen = false; // once protection fails on this page, it stays off

/** Stops protecting the page and leaves it exactly as the site sent it. */
function failOpen(error: unknown): void {
  if (hasFailedOpen) return;
  hasFailedOpen = true;
  pageObserver.disconnect();
  stopMarking(document);
  console.warn("Spoiler Guard stopped protecting this page", error);
  const failureMessage: ProtectionFailedMessage = { type: "protection-failed" };
  void chrome.runtime.sendMessage(failureMessage).catch(() => undefined);
}

const siteAdapter = adapterForHostname(location.hostname);
const containerFinder = createContainerFinder(siteAdapter);
const adapterTextAttributes = siteAdapter?.textAttributes ?? [];
let currentMatcher: Matcher | undefined; // built once the active term set is read
let currentTermSet: ActiveTermSet = emptyActiveTermSet; // for strict mode's page check
let strictCheckKey = ""; // the address and title the strict check last ran on
let currentStrictMatch: TermMatch | undefined; // set while the page is about a strict title

let currentAllowRules: readonly AllowRule[] = []; // the person's "Not a spoiler" rules
const packTitleById = new Map<string, string>(); // for the hover card's reason
let unsentBlurCount = 0; // blurs not yet added to the person's week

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

/** Scans one container with the current matcher, and blurs or clears it. */
function scanContainer(container: Element): void {
  // Removing an absent class still rewrites the attribute, and every rewrite costs a restyle.
  if (container.classList.contains(pendingClassName)) container.classList.remove(pendingClassName);
  if (currentMatcher === undefined || container.classList.contains(revealedClassName)) return;
  const blockText = containerText(container, adapterTextAttributes);
  // On a page about a strict title, every block with text blurs, named by the trigger.
  const firstMatch =
    currentMatcher.findMatches(blockText)[0] ??
    (blockText.trim().length > 0 ? strictMatchForPage() : undefined);
  const isAllowed =
    firstMatch !== undefined &&
    isBlockAllowed(currentAllowRules, firstMatch, fingerprintText(blockText));
  if (firstMatch === undefined || isAllowed) {
    clearContainer(container, containerFinder.isAdapterContainer(container));
  } else {
    if (!container.classList.contains(blurClassName)) unsentBlurCount += 1;
    blurContainer(container, firstMatch);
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
  const blockFingerprint = fingerprintText(containerText(container, adapterTextAttributes));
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

const scheduler = createScheduler<Element>({
  onError: failOpen,
  scanContainer,
  markPending: (container) => container.classList.add(pendingClassName),
  now: () => performance.now(),
  deferSlice: (continueQueue) => setTimeout(continueQueue, 0),
});

/** Queues the containers of changed nodes and of the blocks inside them. */
function enqueueContainersOf(changedNodes: Iterable<Node>): void {
  for (const container of containerFinder.findContainersOf(changedNodes)) {
    scheduler.enqueue(container);
  }
}

const pageObserver = new MutationObserver((mutationRecords) => {
  try {
    const changedNodes: Node[] = [];
    for (const mutationRecord of mutationRecords) {
      if (mutationRecord.type === "characterData") changedNodes.push(mutationRecord.target);
      changedNodes.push(...mutationRecord.addedNodes);
    }
    enqueueContainersOf(changedNodes);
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
  ]);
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
  strictCheckKey = "";
  currentMatcher = buildMatcher(activeTermSet);
  scheduler.startScanning();
  enqueueContainersOf([document.documentElement]);
  scheduler.runSlice();
}

/** Observes the page from its first moment and installs the reveal, hover and storage listeners. */
function startProtecting(): void {
  pageObserver.observe(document.documentElement, {
    childList: true,
    subtree: true,
    characterData: true,
  });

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
    if (activeTermSetStorageKey in changes) {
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
