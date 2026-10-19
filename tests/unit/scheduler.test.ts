/**
 * PF-02's slice bound: the scheduler walks no further once a slice has used its 8 ms, and continues
 * in a later task. A fake clock and fake walks make the bound exact; the Reddit page run checks that
 * no long task appears in a real browser.
 */
import { describe, expect, test } from "vitest";
import { createScheduler, sliceBudgetMilliseconds } from "../../src/content/scheduler.ts";
import { loadEvalCase, numberField } from "../support/eval-cases.ts";

const scrollCase = loadEvalCase("PF-02");

/** A part of the page in the test: a name and the owners its walk finishes, one per step. */
interface TestRoot {
  readonly name: string;
  readonly ownerCount: number;
  /** The part that holds this one, if any, and after how many of its owners its walk passes it. */
  readonly inside?: { readonly name: string; readonly passedAfterOwners: number };
}

/** Builds a scheduler whose walks finish one owner per step, each step advancing a fake clock. */
function schedulerWithFakeClock(millisecondsPerOwner: number) {
  const fakeClock = { nowMilliseconds: 0 };
  const scanStartTimes: number[] = [];
  const scannedOwners: string[] = [];
  const walkedRoots: string[] = [];
  const pendingRoots = new Set<string>();
  const markedPending: string[] = [];
  const deferredSlices: (() => void)[] = [];
  const errors: unknown[] = [];
  const scheduler = createScheduler<TestRoot, string>({
    onError: (error) => errors.push(error),
    createWalk: (root) => {
      walkedRoots.push(root.name);
      let ownersLeft = root.ownerCount; // owners this walk has still to finish
      return {
        willReach: (target) =>
          target.inside?.name === root.name &&
          root.ownerCount - ownersLeft < target.inside.passedAfterOwners,
        advance(isPastDeadline) {
          const finished: string[] = [];
          while (ownersLeft > 0) {
            if (root.name === "broken") throw new Error("a broken walk");
            finished.push(`${root.name}-${ownersLeft}`);
            ownersLeft -= 1;
            fakeClock.nowMilliseconds += millisecondsPerOwner;
            if (isPastDeadline()) break;
          }
          return finished;
        },
        isDone: () => ownersLeft === 0,
      };
    },
    scanOwned: (owned) => {
      scanStartTimes.push(fakeClock.nowMilliseconds);
      scannedOwners.push(owned);
    },
    contains: (outer, inner) => inner.inside?.name === outer.name,
    markPending: (root) => {
      pendingRoots.add(root.name);
      markedPending.push(root.name);
    },
    clearPending: (root) => pendingRoots.delete(root.name),
    now: () => fakeClock.nowMilliseconds,
    deferSlice: (continueQueue) => deferredSlices.push(continueQueue),
  });
  return {
    scheduler,
    scanStartTimes,
    scannedOwners,
    walkedRoots,
    pendingRoots,
    markedPending,
    deferredSlices,
    errors,
  };
}

describe(`${scrollCase.id}: the scan slice bound`, () => {
  test("the scheduler's budget is the case's bound", () => {
    expect(sliceBudgetMilliseconds).toBe(
      numberField(scrollCase.expect, "max_scan_slice_milliseconds"),
    );
  });

  test("no walk goes on once the slice has used its budget, and the rest wait hidden for a later task", () => {
    const { scheduler, scanStartTimes, pendingRoots, deferredSlices } = schedulerWithFakeClock(3);
    scheduler.startScanning({ name: "page", ownerCount: 0 });
    scheduler.runSlice();
    scheduler.enqueue({ name: "feed", ownerCount: 10 });
    scheduler.runSlice();
    // Three owners fit before the 8 ms bound (3, 6, 9 ms); the walk stops at the first past it.
    expect(scanStartTimes.length).toBe(3);
    expect(pendingRoots.has("feed")).toBe(true);
    expect(deferredSlices.length).toBe(1);
    deferredSlices[0]?.();
    expect(scanStartTimes.length).toBe(6);
  });

  test("a part walked whole in the slice that queued it is never marked pending (PF-01)", () => {
    const { scheduler, markedPending } = schedulerWithFakeClock(0);
    scheduler.startScanning({ name: "page", ownerCount: 1 });
    scheduler.runSlice();
    markedPending.length = 0;
    scheduler.enqueue({ name: "post", ownerCount: 2 });
    scheduler.runSlice();
    expect(markedPending).toEqual([]);
  });

  test("nothing is walked before the matcher is ready; queued parts stay pending, then one walk of the page replaces them", () => {
    const { scheduler, scanStartTimes, pendingRoots } = schedulerWithFakeClock(1);
    scheduler.enqueue({ name: "early", ownerCount: 1 });
    scheduler.runSlice();
    expect(scanStartTimes).toEqual([]);
    expect(pendingRoots.has("early")).toBe(true);
    scheduler.startScanning({ name: "page", ownerCount: 2 });
    expect(pendingRoots.has("page")).toBe(true);
    scheduler.runSlice();
    expect(scanStartTimes.length).toBe(2);
    expect(pendingRoots.size).toBe(0);
  });

  test("a part that a walk under way will still reach is not walked again (PERF-05)", () => {
    const { scheduler, scannedOwners, walkedRoots, deferredSlices } = schedulerWithFakeClock(3);
    scheduler.startScanning({ name: "page", ownerCount: 10 });
    scheduler.runSlice();
    scheduler.enqueue({
      name: "post",
      ownerCount: 2,
      inside: { name: "page", passedAfterOwners: 8 },
    });
    while (deferredSlices.length > 0) deferredSlices.shift()?.();
    expect(walkedRoots).toEqual(["page"]);
    expect(scannedOwners.length).toBe(10);
  });

  test("a part inside a queued walk that has not started is not walked by itself", () => {
    const { scheduler, walkedRoots } = schedulerWithFakeClock(0);
    scheduler.startScanning({ name: "page", ownerCount: 3 });
    scheduler.enqueue({
      name: "post",
      ownerCount: 2,
      inside: { name: "page", passedAfterOwners: 1 },
    });
    scheduler.runSlice();
    expect(walkedRoots).toEqual(["page"]);
  });

  test("a part the walk has already passed is walked by itself", () => {
    const { scheduler, scannedOwners, walkedRoots, deferredSlices } = schedulerWithFakeClock(3);
    scheduler.startScanning({ name: "page", ownerCount: 10 });
    scheduler.runSlice();
    scheduler.enqueue({
      name: "post",
      ownerCount: 2,
      inside: { name: "page", passedAfterOwners: 2 },
    });
    while (deferredSlices.length > 0) deferredSlices.shift()?.();
    expect(walkedRoots).toEqual(["page", "post"]);
    expect(scannedOwners).toContain("post-1");
  });

  test("a walk that throws stops the queue and reports once", () => {
    const { scheduler, errors, deferredSlices } = schedulerWithFakeClock(1);
    scheduler.startScanning({ name: "broken", ownerCount: 2 });
    scheduler.enqueue({ name: "next", ownerCount: 2 });
    scheduler.runSlice();
    expect(errors.length).toBe(1);
    expect(deferredSlices.length).toBe(0);
  });
});
