/**
 * The scheduler (docs/ARCHITECTURE.md, data flow step 6): scans queued containers in slices. Once
 * a slice has used 8 ms it starts no further scan and continues in a later task (the brief's scan
 * slices under 8 ms; PF-02). A container waiting for a later slice, or for the matcher, is marked
 * pending, which hides it: a brief blank, never a visible spoiler. One scanned in the slice that
 * queued it is never marked: the observer's slice runs before the next paint, and a mark added and
 * removed at once only makes the browser restyle the page (PF-01). The scan itself, the pending
 * mark, the clock and the deferral are handed in, so the slicing is tested with a fake clock.
 */

/** The longest a slice keeps starting scans, in milliseconds. */
export const sliceBudgetMilliseconds = 8;

/** What the scheduler needs from the page. */
export interface SchedulerDependencies<ContainerType> {
  /** Called once if a scan throws; the queue is dropped. */
  readonly onError: (error: unknown) => void;
  /** Scans one container and marks it blurred or clear. */
  readonly scanContainer: (container: ContainerType) => void;
  /** Hides a container until its scan. */
  readonly markPending: (container: ContainerType) => void;
  /** The current time, in milliseconds. */
  readonly now: () => number;
  /** Runs the next slice in a later task. */
  readonly deferSlice: (continueQueue: () => void) => void;
}

/** Queues containers and scans them in slices. */
export interface Scheduler<ContainerType> {
  enqueue(container: ContainerType): void;
  /** Called once the matcher is ready; until then nothing is scanned. */
  startScanning(): void;
  /** Scans queued containers until the budget is used; the rest wait for a later task. */
  runSlice(): void;
}

/** Creates a scheduler over the given dependencies. */
export function createScheduler<ContainerType>(
  dependencies: SchedulerDependencies<ContainerType>,
): Scheduler<ContainerType> {
  const queuedContainers = new Set<ContainerType>();
  const pendingContainers = new Set<ContainerType>(); // the queued ones already marked
  let isScanning = false; // false until the matcher is ready
  let isSliceDeferred = false; // whether a later task will continue the queue
  let hasFailed = false; // once a scan throws, nothing more is scanned

  /** Marks a queued container pending once. */
  function markPending(container: ContainerType): void {
    if (pendingContainers.has(container)) return;
    pendingContainers.add(container);
    dependencies.markPending(container);
  }

  const scheduler: Scheduler<ContainerType> = {
    enqueue(container: ContainerType): void {
      if (hasFailed || queuedContainers.has(container)) return;
      queuedContainers.add(container);
      if (!isScanning) markPending(container);
    },
    startScanning(): void {
      isScanning = true;
    },
    runSlice(): void {
      if (!isScanning || hasFailed) return;
      const sliceStartMilliseconds = dependencies.now();
      try {
        for (const container of queuedContainers) {
          if (dependencies.now() - sliceStartMilliseconds >= sliceBudgetMilliseconds) break;
          queuedContainers.delete(container);
          pendingContainers.delete(container);
          dependencies.scanContainer(container);
        }
      } catch (error) {
        hasFailed = true;
        queuedContainers.clear();
        pendingContainers.clear();
        dependencies.onError(error);
        return;
      }
      // What this slice could not reach waits hidden for the next.
      for (const container of queuedContainers) markPending(container);
      if (queuedContainers.size > 0 && !isSliceDeferred) {
        isSliceDeferred = true;
        dependencies.deferSlice(() => {
          isSliceDeferred = false;
          scheduler.runSlice();
        });
      }
    },
  };
  return scheduler;
}
