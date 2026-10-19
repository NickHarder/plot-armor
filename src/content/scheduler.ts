/**
 * The scheduler (docs/ARCHITECTURE.md, data flow step 6): walks the queued parts of the page in
 * slices (src/content/walker.ts). Once a slice has used 8 ms it walks no further and continues in
 * a later task (the brief's scan slices under 8 ms; PF-02). A part waiting for a later slice, or for
 * the matcher, is marked pending, which hides it: a brief blank, never a visible spoiler. A part
 * walked whole in the slice that queued it is never marked: the observer's slice runs before the
 * next paint (PF-01). A part that a queued walk will still reach is not queued again, so text the
 * page adds while the first walk is under way is read once (PERF-05). The walks, the marks, the
 * clock and the deferral are handed in, so the slicing is tested with a fake clock.
 */

/** The longest a slice keeps walking, in milliseconds. */
export const sliceBudgetMilliseconds = 8;

/** One walk as the scheduler drives it. */
export interface SchedulableWalk<RootType, OwnedType> {
  advance(isPastDeadline: () => boolean): OwnedType[];
  isDone(): boolean;
  /** Whether the walk has yet to read a part of the page, all of it. */
  willReach(root: RootType): boolean;
}

/** What the scheduler needs from the page. */
export interface SchedulerDependencies<RootType, OwnedType> {
  /** Called once if a walk or a scan throws; the queue is dropped. */
  readonly onError: (error: unknown) => void;
  /** Starts the walk over a queued part of the page. */
  readonly createWalk: (root: RootType) => SchedulableWalk<RootType, OwnedType>;
  /** Whether one part of the page holds another (a part does not hold itself). */
  readonly contains: (outer: RootType, inner: RootType) => boolean;
  /** Matches one finished owner and marks it blurred or clear. */
  readonly scanOwned: (owned: OwnedType) => void;
  /** Hides a part until its walk ends, and shows it again. */
  readonly markPending: (root: RootType) => void;
  readonly clearPending: (root: RootType) => void;
  /** The current time, in milliseconds. */
  readonly now: () => number;
  /** Runs the next slice in a later task. */
  readonly deferSlice: (continueQueue: () => void) => void;
}

/** Queues parts of the page and walks them in slices. */
export interface Scheduler<RootType> {
  enqueue(root: RootType): void;
  /** Called once the matcher is ready, with the part that holds everything queued so far. */
  startScanning(wholePage: RootType): void;
  /** Walks queued parts until the budget is used; the rest wait for a later task. */
  runSlice(): void;
}

/** Creates a scheduler over the given dependencies. */
export function createScheduler<RootType, OwnedType>(
  dependencies: SchedulerDependencies<RootType, OwnedType>,
): Scheduler<RootType> {
  const queuedRoots = new Set<RootType>();
  const startedWalks = new Map<RootType, SchedulableWalk<RootType, OwnedType>>();
  const pendingRoots = new Set<RootType>(); // the queued ones already marked
  let isScanning = false; // false until the matcher is ready
  let isSliceDeferred = false; // whether a later task will continue the queue
  let hasFailed = false; // once a walk throws, nothing more is walked

  /** Marks a queued part pending once. */
  function markPending(root: RootType): void {
    if (pendingRoots.has(root)) return;
    pendingRoots.add(root);
    dependencies.markPending(root);
  }

  /** Returns whether a queued walk, started or not, will read the whole of a part. */
  function isCoveredByQueuedWalk(root: RootType): boolean {
    for (const queuedRoot of queuedRoots) {
      if (queuedRoot === root) continue;
      const walk = startedWalks.get(queuedRoot);
      const willRead =
        walk === undefined ? dependencies.contains(queuedRoot, root) : walk.willReach(root);
      if (willRead) return true;
    }
    return false;
  }

  /** Forgets a part, showing it again if it was hidden. */
  function finish(root: RootType): void {
    queuedRoots.delete(root);
    startedWalks.delete(root);
    if (pendingRoots.delete(root)) dependencies.clearPending(root);
  }

  const scheduler: Scheduler<RootType> = {
    enqueue(root: RootType): void {
      if (hasFailed || (queuedRoots.has(root) && !startedWalks.has(root))) return;
      if (isScanning && isCoveredByQueuedWalk(root)) return;
      if (startedWalks.has(root)) {
        // A walk already under way may have passed the change: walk the part again from the start.
        startedWalks.delete(root);
      }
      queuedRoots.add(root);
      if (!isScanning) markPending(root);
    },
    startScanning(wholePage: RootType): void {
      isScanning = true;
      // One walk of the whole page replaces every part queued while the matcher loaded; their
      // marks stay until it has passed them.
      const waitingRoots = [...queuedRoots];
      queuedRoots.clear();
      queuedRoots.add(wholePage);
      for (const waitingRoot of waitingRoots) {
        if (pendingRoots.delete(waitingRoot)) dependencies.clearPending(waitingRoot);
      }
      markPending(wholePage);
    },
    runSlice(): void {
      if (!isScanning || hasFailed) return;
      const sliceStartMilliseconds = dependencies.now();
      const isPastDeadline = (): boolean =>
        dependencies.now() - sliceStartMilliseconds >= sliceBudgetMilliseconds;
      try {
        for (const root of queuedRoots) {
          if (isPastDeadline()) break;
          const walk = startedWalks.get(root) ?? dependencies.createWalk(root);
          startedWalks.set(root, walk);
          for (const owned of walk.advance(isPastDeadline)) dependencies.scanOwned(owned);
          if (walk.isDone()) finish(root);
        }
      } catch (error) {
        hasFailed = true;
        queuedRoots.clear();
        startedWalks.clear();
        pendingRoots.clear();
        dependencies.onError(error);
        return;
      }
      // What this slice could not reach waits hidden for the next.
      for (const root of queuedRoots) markPending(root);
      if (queuedRoots.size > 0 && !isSliceDeferred) {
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
