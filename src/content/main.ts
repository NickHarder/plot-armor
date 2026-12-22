/**
 * The content script, injected at document_start (docs/ARCHITECTURE.md, data flow). It observes
 * every insertion from the first moment, reads the active term set, builds the matcher, blurs each
 * matching container before it paints, and reveals one on a click or from the hover card, which
 * also offers "Not a spoiler". On any error it fails open: every mark is removed and the toolbar
 * icon says the page is unprotected. On a site the person turned off, while paused everywhere
 * (src/storage/pause.ts) or with nothing blocked, it stands down the same way, quietly, and starts
 * again at once when that changes. Only the person's own clicks and keys reveal a block: a click
 * the page's scripts make up is ignored.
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
  PageStatus,
  ProtectionFailedMessage,
} from "../worker/messages.ts";
import {
  blurClassName,
  blurContainer,
  blurReasonOf,
  blurredContainerOf,
  clearContainer,
  isBlurred,
  isStillRevealed,
  pendingClassName,
  revealContainer,
  startMarking,
  stopMarking,
} from "./blur.ts";
import { fingerprintText } from "./fingerprint.ts";
import { focusRevealed, type HoverCard, installHoverCard } from "./hover.ts";
import { mayProtectHere, pageHostname, startOnceVisible } from "./page-context.ts";
import { createScheduler } from "./scheduler.ts";
import { createScreenedWalk } from "./screened-walk.ts";
import { createShadowRootFinder } from "./shadow-roots.ts";
import { strictMatchFor } from "./strict.ts";
import {
  backgroundFileNameWords,
  breaksWords,
  createPageWalk,
  fieldSelector,
  isField,
  type OwnedText,
  type OwnerRules,
  ownedTextOf,
  walkRootOf,
} from "./walker.ts";

let hasFailedOpen = false; // once protection fails on this page, it stays off
let isStandingDown = false; // set while paused, or while nothing is blocked

/** Stops protecting the page and leaves it exactly as the site sent it. */
function standDown(): void {
  isStandingDown = true;
  isObservingPage = false;
  pageObserver.disconnect();
  hoverCard?.hide();
  stopMarking(document, shadowRootFinder.openRoots());
  shadowRootFinder.forgetAll();
}

/** Stops protecting the page after an error, and has the toolbar icon say it is unprotected. */
function failOpen(error: unknown): void {
  if (hasFailedOpen) return;
  hasFailedOpen = true;
  standDown();
  console.warn("Plot Armor stopped protecting this page", error);
  const failureMessage: ProtectionFailedMessage = { type: "protection-failed" };
  void chrome.runtime.sendMessage(failureMessage).catch(() => undefined);
}

const siteAdapter = adapterForHostname(location.hostname);
const cardSelector = siteAdapter?.containerSelectors.join(",") ?? "";
const ownerRules: OwnerRules = {
  isCard: (element) => cardSelector !== "" && element.matches(cardSelector),
  textAttributes: siteAdapter?.textAttributes ?? [],
  isBlurred,
  onCustomElement: (element) => shadowRootFinder.notice(element),
};
let hoverCard: HoverCard | undefined; // installed with the other listeners
let currentMatcher: Matcher | undefined; // built once the active term set is read
let currentTermSet: ActiveTermSet = emptyActiveTermSet; // for strict mode's page check
let strictCheckKey = ""; // the address and title the strict check last ran on
let currentStrictMatch: TermMatch | undefined; // set while the page is about a strict title
let hasStrictPack = false; // whether any active pack is in strict mode

let currentAllowRules: readonly AllowRule[] = []; // the person's "Not a spoiler" rules
const packTitleById = new Map<string, string>(); // for the hover card's reason
let unsentBlurCount = 0; // blurs not yet added to the person's week
/** Set until the walk of a page that holds no mark yet starts: only it may pass blocks over. */
let isFirstWalk = false;
let isObservingPage = false; // set once a non-empty term set has started the first walk
/**
 * The most text a layout element may hold and still blur whole for words loose in it, when those
 * words are not most of it. A long post with a quote in it is mostly its own words.
 */
const longestLooseOwnerCharacters = 1500;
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

/** Returns whether words loose in a layout element are too little of it for all of it to blur. */
function isMostlyOtherParts(owner: Element): boolean {
  const wholeLength = owner.textContent?.length ?? 0;
  if (wholeLength <= longestLooseOwnerCharacters) return false;
  let looseLength = 0; // what stands straight in the element, or in words styled inside it
  for (const child of owner.childNodes) {
    const isLoose = child.nodeType === Node.TEXT_NODE || !breaksWords(child.nodeName);
    if (isLoose) looseLength += child.textContent?.length ?? 0;
  }
  return looseLength * 2 < wholeLength;
}

/**
 * Blurs the parts of a block that holds a text field: a comment with its reply box is a spoiler all
 * the same. Everything around the field stays readable, and so does what the person types (GP-04).
 */
function scanAroundField(block: Element): void {
  for (const part of block.children) {
    if (isField(part)) continue;
    if (part.querySelector(fieldSelector) !== null) {
      scanAroundField(part);
      continue;
    }
    const ownedTexts = createPageWalk(part, ownerRules).advance(() => false);
    if (ownedTexts.length === 0) {
      // Styled words, which the block owned: here they own themselves.
      const text = part.textContent ?? "";
      ownedTexts.push({ owner: part, text, holdsField: false, isCard: false, isLoose: false });
    }
    for (const owned of ownedTexts) scanOwned(owned);
  }
}

/** Matches one finished owner, and blurs or clears it. */
function scanOwned(owned: OwnedText): void {
  const owner = owned.owner;
  if (currentMatcher === undefined || isStandingDown) return;
  if (isStillRevealed(owner, owned.text)) return;
  // A block that holds a text field is never blurred whole: the person's own typing stays readable.
  const mayNotBlurWhole = owned.holdsField && !owned.isCard;
  if (mayNotBlurWhole) {
    const mayHoldBlur = owner.querySelector(`.${blurClassName}`) !== null; // to be cleared, or not
    if (mayHoldBlur || currentMatcher.findFirstMatch(owned.text) !== undefined) {
      scanAroundField(owner);
    }
  }
  const firstMatch = mayNotBlurWhole
    ? undefined
    : (currentMatcher.findFirstMatch(owned.text) ??
      // On a page about a strict title, every block with text blurs, named by the trigger.
      (hasStrictPack && owned.text.trim().length > 0 ? strictMatchForPage() : undefined));
  const isLeftAlone =
    firstMatch !== undefined &&
    (isBlockAllowed(currentAllowRules, firstMatch, fingerprintText(owned.text)) ||
      (owned.isLoose && isMostlyOtherParts(owner)));
  if (firstMatch === undefined || isLeftAlone) {
    clearContainer(owner, owned.isCard);
  } else {
    if (!isBlurred(owner)) unsentBlurCount += 1;
    blurContainer(owner, firstMatch);
  }
}

/** Reveals one blurred container and counts it. */
function revealAndCount(container: Element): void {
  revealContainer(container, ownedTextOf(container, ownerRules));
  hoverCard?.hide();
  countEvent("revealed", 1);
}

/** Reveals a container and stores a rule for its match and text fingerprint, never its address. */
function markNotASpoiler(container: Element): void {
  const blurReason = blurReasonOf(container);
  const ownText = ownedTextOf(container, ownerRules);
  revealContainer(container, ownText);
  hoverCard?.hide();
  if (blurReason === undefined) return;
  const blockFingerprint = fingerprintText(ownText);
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
  createWalk: (root) => {
    const textScreen = isFirstWalk && !hasStrictPack ? currentMatcher?.createScreen() : undefined;
    isFirstWalk = false;
    return textScreen === undefined
      ? createPageWalk(root, ownerRules)
      : createScreenedWalk(root, ownerRules, textScreen, cardSelector);
  },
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

/** The attributes whose changes are read: a picture given its source late, a label rewritten. */
const watchedAttributes = [
  ...["alt", "title", "aria-label", "src", "poster", "style"],
  ...ownerRules.textAttributes,
];
/** What each element last painted as its background, so an animated style is not read each frame. */
const backgroundWordsByElement = new WeakMap<Element, string>();

/** Returns whether a changed style paints another background picture than before. */
function isNewBackground(element: Element): boolean {
  const backgroundWords = backgroundFileNameWords(element);
  if (backgroundWords === undefined) return backgroundWordsByElement.delete(element);
  if (backgroundWordsByElement.get(element) === backgroundWords) return false;
  backgroundWordsByElement.set(element, backgroundWords);
  return true;
}

/** Returns whether the site changed a word-holding attribute, not Plot Armor's own label. */
function isSiteAttributeChange(mutationRecord: MutationRecord): boolean {
  const element = mutationRecord.target as Element;
  if (mutationRecord.attributeName === "src") {
    return element.tagName === "IMG" || element.tagName === "VIDEO";
  }
  if (mutationRecord.attributeName === "style") return isNewBackground(element);
  const attributeName = mutationRecord.attributeName ?? "";
  if (isBlurred(element) && (attributeName === "aria-label" || attributeName === "title")) {
    return false;
  }
  return element.hasAttribute(attributeName);
}

/**
 * Returns the changed nodes that lie in no other changed part. A page that is still loading reports
 * every node it adds, thousands at a time and each parent before its children: what was added to a
 * part already taken is passed over without being looked at (PF-01).
 */
function topmostChangesOf(mutationRecords: readonly MutationRecord[]): Node[] {
  const changedNodes: Node[] = [];
  const takenNodes = new Set<Node>(); // the nodes returned, and those seen inside them
  const isTaken = (node: Node): boolean => {
    if (takenNodes.has(node)) return true;
    const parentNode = node.parentNode;
    if (parentNode === null || !takenNodes.has(parentNode)) return false;
    takenNodes.add(node);
    return true;
  };
  const take = (node: Node): void => {
    changedNodes.push(node);
    takenNodes.add(node);
  };
  for (const mutationRecord of mutationRecords) {
    const { target, type } = mutationRecord;
    if (isTaken(target)) continue;
    if (type === "childList") {
      for (const addedNode of mutationRecord.addedNodes) if (!isTaken(addedNode)) take(addedNode);
    } else if (type === "characterData" || isSiteAttributeChange(mutationRecord)) {
      take(target);
    }
  }
  return changedNodes;
}

const pageObserver = new MutationObserver((mutationRecords) => {
  try {
    enqueueWalksOf(topmostChangesOf(mutationRecords));
    scheduler.runSlice();
  } catch (error) {
    failOpen(error);
  }
});

/** Watches the page, or one shadow root in it, for anything to read. */
function observe(tree: Element | ShadowRoot): void {
  pageObserver.observe(tree, {
    childList: true,
    subtree: true,
    characterData: true,
    attributes: true,
    attributeFilter: watchedAttributes,
  });
}

/** Queues everything a shadow root holds: the walk of the page does not enter it. */
function enqueueShadowRoot(root: ShadowRoot): void {
  for (const child of root.children) scheduler.enqueue(child);
}

const shadowRootFinder = createShadowRootFinder((root) => {
  if (isStandingDown || !isObservingPage) return;
  try {
    observe(root);
    enqueueShadowRoot(root);
    scheduler.runSlice();
  } catch (error) {
    failOpen(error);
  }
});

/** The longest the first walk waits for a page that is still being parsed, in milliseconds. */
const parseWaitMilliseconds = 30;

/**
 * Waits, briefly, for the browser to finish parsing the page. The page is hidden until its first
 * walk ends in any case, and one walk over all of it costs half of a walk over its start and then
 * one over each of the hundreds of parts that follow (PF-01).
 */
function pageIsParsed(): Promise<void> {
  if (document.readyState !== "loading") return Promise.resolve();
  return new Promise((resolve) => {
    document.addEventListener("DOMContentLoaded", () => resolve(), { once: true });
    setTimeout(resolve, parseWaitMilliseconds);
  });
}

/** Reads the active term set and gives the scheduler a matcher built from it. */
async function loadMatcher(): Promise<void> {
  const storedItems = await chrome.storage.local.get([
    activeTermSetStorageKey,
    allowRulesStorageKey,
    pausedEverywhereStorageKey,
    pausedSitesStorageKey,
  ]);
  if (!isObservingPage) await pageIsParsed();
  if (hasFailedOpen) return;
  const isPaused = isPausedOn(pauseStateFrom(storedItems), pageHostname());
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
  if (isPaused || activeTermSet.packs.length === 0) {
    // Nothing to read or watch until the pause or the block list changes. On the adapter sites the
    // stylesheet hides unread cards, so the page is marked stopped rather than only left alone.
    standDown();
    return;
  }
  isStandingDown = false;
  startMarking(document);
  if (!isObservingPage) {
    isObservingPage = true;
    observe(document.documentElement);
    isFirstWalk = true;
    scheduler.startScanning(document.documentElement);
  } else {
    scheduler.enqueue(document.documentElement);
    for (const root of shadowRootFinder.openRoots()) enqueueShadowRoot(root);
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
      if (isStandingDown || !clickEvent.isTrusted) return;
      const blurredContainer = blurredContainerOf(clickEvent);
      if (blurredContainer === undefined) return;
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
      if (isStandingDown || !keyEvent.isTrusted) return;
      if (keyEvent.key !== "Enter" && keyEvent.key !== " ") return;
      const revealedBlock = keyEvent.composedPath()[0];
      if (!(revealedBlock instanceof Element)) return;
      if (!revealedBlock.classList.contains(blurClassName)) return;
      keyEvent.preventDefault();
      keyEvent.stopImmediatePropagation();
      revealAndCount(revealedBlock);
      focusRevealed(revealedBlock);
    },
    { capture: true },
  );

  hoverCard = installHoverCard({
    reasonFor: (container) => {
      const blurReason = blurReasonOf(container);
      if (blurReason === undefined || isStandingDown) return undefined;
      return `${blurReason.term} · ${packTitleById.get(blurReason.packId) ?? blurReason.packId}`;
    },
    onShow: revealAndCount,
    onNotASpoiler: markNotASpoiler,
  });

  // Blurs are added to the person's week in batches, so a long feed does not wake the worker per post.
  const blurCountIntervalMilliseconds = 2000;
  setInterval(() => {
    if (unsentBlurCount === 0) return;
    countEvent("blurred", unsentBlurCount);
    unsentBlurCount = 0;
  }, blurCountIntervalMilliseconds);

  chrome.storage.onChanged.addListener((changes, areaName) => {
    if (areaName !== "local" || hasFailedOpen) return;
    if (
      activeTermSetStorageKey in changes ||
      pausedEverywhereStorageKey in changes ||
      pausedSitesStorageKey in changes
    ) {
      loadMatcher().catch(failOpen);
    } else if (allowRulesStorageKey in changes) {
      const changedRules: unknown = changes[allowRulesStorageKey]?.newValue;
      currentAllowRules = isAllowRuleList(changedRules) ? changedRules : [];
    }
  });

  // The popup asks each frame of the page how it stands (src/popup/main.ts), through this.
  pageState.plotArmorStatus = (): PageStatus => {
    const blurredBlocks = [document, ...shadowRootFinder.openRoots()].flatMap((tree) =>
      [...tree.querySelectorAll(`.${blurClassName}`)].filter(isBlurred),
    );
    return { blurredCount: blurredBlocks.length, hasFailed: hasFailedOpen };
  };

  loadMatcher().catch(failOpen);
}

/** Kept in this isolated world, out of the page's reach: a second injection does nothing. */
const pageState = globalThis as {
  plotArmorIsRunning?: boolean;
  plotArmorStatus?: () => PageStatus;
};

// The service worker never injects this script on an allow-listed site; if it runs there anyway,
// it touches nothing. On install the worker also runs it in the tabs already open.
if (mayProtectHere() && pageState.plotArmorIsRunning !== true) {
  pageState.plotArmorIsRunning = true;
  startOnceVisible(startProtecting);
}
