/**
 * The content script, injected at document_start (docs/ARCHITECTURE.md, data flow). It observes
 * every insertion from the first moment, reads the active term set, builds the matcher, blurs each
 * matching container before it paints, and reveals one on a click. On any error it fails open:
 * every mark is removed and the toolbar icon says the page is unprotected.
 */

import { adapterForHostname } from "../adapters/site-adapter.ts";
import { buildMatcher, type Matcher } from "../matcher/matcher.ts";
import { emptyActiveTermSet, isActiveTermSet } from "../packs/active-term-set.ts";
import { activeTermSetStorageKey } from "../storage/keys.ts";
import type { ProtectionFailedMessage } from "../worker/messages.ts";
import {
  blurClassName,
  blurContainer,
  clearContainer,
  pendingClassName,
  revealContainer,
  revealedClassName,
  stopMarking,
} from "./blur.ts";
import { createContainerFinder } from "./containers.ts";
import { containerText } from "./extract.ts";
import { createScheduler } from "./scheduler.ts";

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

/** Scans one container with the current matcher, and blurs or clears it. */
function scanContainer(container: Element): void {
  container.classList.remove(pendingClassName);
  if (currentMatcher === undefined || container.classList.contains(revealedClassName)) return;
  const firstMatch = currentMatcher.findMatches(containerText(container, adapterTextAttributes))[0];
  if (firstMatch === undefined) {
    clearContainer(container, containerFinder.isAdapterContainer(container));
  } else {
    blurContainer(container, firstMatch);
  }
}

const scheduler = createScheduler<Element>({
  onError: failOpen,
  scanContainer,
  markPending: (container) => container.classList.add(pendingClassName),
  now: () => performance.now(),
  deferSlice: (continueQueue) => setTimeout(continueQueue, 0),
});

/** Queues the container of a node and the containers inside it. */
function enqueueContainersOf(node: Node): void {
  const ownContainer = containerFinder.findContainer(node);
  if (ownContainer !== undefined) scheduler.enqueue(ownContainer);
  if (node instanceof Element) {
    for (const innerBlock of node.querySelectorAll(containerFinder.scanSelector)) {
      const innerContainer = containerFinder.findContainer(innerBlock);
      if (innerContainer !== undefined) scheduler.enqueue(innerContainer);
    }
  }
}

const pageObserver = new MutationObserver((mutationRecords) => {
  try {
    for (const mutationRecord of mutationRecords) {
      if (mutationRecord.type === "characterData") {
        enqueueContainersOf(mutationRecord.target);
      }
      for (const addedNode of mutationRecord.addedNodes) {
        enqueueContainersOf(addedNode);
      }
    }
    scheduler.runSlice();
  } catch (error) {
    failOpen(error);
  }
});

/** Reads the active term set and gives the scheduler a matcher built from it. */
async function loadMatcher(): Promise<void> {
  const storedItems = await chrome.storage.local.get(activeTermSetStorageKey);
  const storedTermSet: unknown = storedItems[activeTermSetStorageKey];
  if (storedTermSet !== undefined && !isActiveTermSet(storedTermSet)) {
    throw new Error("the stored active term set is malformed");
  }
  currentMatcher = buildMatcher(storedTermSet ?? emptyActiveTermSet);
  scheduler.startScanning();
  enqueueContainersOf(document.documentElement);
  scheduler.runSlice();
}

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
    revealContainer(blurredContainer);
  },
  { capture: true },
);

chrome.storage.onChanged.addListener((changes, areaName) => {
  if (areaName === "local" && activeTermSetStorageKey in changes && !hasFailedOpen) {
    loadMatcher().catch(failOpen);
  }
});

loadMatcher().catch(failOpen);
