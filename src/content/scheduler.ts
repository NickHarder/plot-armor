/**
 * The scheduler (docs/ARCHITECTURE.md, data flow step 6): scans queued containers inside an 8 ms
 * slice. A container still waiting when the slice ends, or while the matcher is not ready, is
 * hidden with sg-pending until its turn: a brief blank, never a visible spoiler.
 */
import type { Matcher } from "../matcher/matcher.ts";
import { blurContainer, clearContainer, pendingClassName, revealedClassName } from "./blur.ts";
import { containerText } from "./extract.ts";

/** The longest a scan may hold the main thread in one go, in milliseconds. */
const sliceBudgetMilliseconds = 8;

/** Queues containers and scans them with the current matcher. */
export interface Scheduler {
  enqueue(container: Element): void;
  useMatcher(matcher: Matcher): void;
  /** Scans every queued container it can within the budget; the rest wait for the next task. */
  runSlice(): void;
}

/**
 * Creates a scheduler; onError is called, once, if a scan throws. A container for which
 * isAdapterContainer is true is marked clear when it does not match, so the stylesheet shows it.
 */
export function createScheduler(
  onError: (error: unknown) => void,
  isAdapterContainer: (container: Element) => boolean,
): Scheduler {
  const queuedContainers = new Set<Element>();
  let currentMatcher: Matcher | undefined; // undefined until the active term set is read
  let isSliceScheduled = false; // whether a later task will continue the queue

  /** Scans one container and blurs or clears it. */
  function scanContainer(container: Element, matcher: Matcher): void {
    container.classList.remove(pendingClassName);
    if (container.classList.contains(revealedClassName)) return;
    const firstMatch = matcher.findMatches(containerText(container))[0];
    if (firstMatch === undefined) {
      clearContainer(container, isAdapterContainer(container));
    } else {
      blurContainer(container, firstMatch);
    }
  }

  /** Continues the queue in a later task. */
  function scheduleNextSlice(): void {
    if (isSliceScheduled) return;
    isSliceScheduled = true;
    setTimeout(() => {
      isSliceScheduled = false;
      scheduler.runSlice();
    }, 0);
  }

  const scheduler: Scheduler = {
    enqueue(container: Element): void {
      queuedContainers.add(container);
      container.classList.add(pendingClassName);
    },
    useMatcher(matcher: Matcher): void {
      currentMatcher = matcher;
    },
    runSlice(): void {
      const matcher = currentMatcher;
      if (matcher === undefined) return;
      const sliceStartMilliseconds = performance.now();
      try {
        for (const container of queuedContainers) {
          queuedContainers.delete(container);
          scanContainer(container, matcher);
          if (performance.now() - sliceStartMilliseconds > sliceBudgetMilliseconds) break;
        }
      } catch (error) {
        queuedContainers.clear();
        onError(error);
        return;
      }
      if (queuedContainers.size > 0) scheduleNextSlice();
    },
  };
  return scheduler;
}
