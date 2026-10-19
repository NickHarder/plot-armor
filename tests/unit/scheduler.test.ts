/**
 * PF-02's slice bound: the scheduler starts no scan once a slice has used its 8 ms, and continues
 * the queue in a later task. A fake clock makes the bound exact; the Reddit page run checks that
 * no long task appears in a real browser.
 */
import { describe, expect, test } from "vitest";
import { createScheduler, sliceBudgetMilliseconds } from "../../src/content/scheduler.ts";
import { loadEvalCase, numberField } from "../support/eval-cases.ts";

const scrollCase = loadEvalCase("PF-02");

/** A container in the test is just its number. */
interface TestContainer {
  readonly containerNumber: number;
}

/** Builds a scheduler whose every scan advances a fake clock by the given milliseconds. */
function schedulerWithFakeClock(millisecondsPerScan: number) {
  const fakeClock = { nowMilliseconds: 0 };
  const scanStartTimes: number[] = [];
  const pendingContainers = new Set<number>();
  const deferredSlices: (() => void)[] = [];
  const errors: unknown[] = [];
  const scheduler = createScheduler<TestContainer>({
    onError: (error) => errors.push(error),
    scanContainer: (container) => {
      scanStartTimes.push(fakeClock.nowMilliseconds);
      pendingContainers.delete(container.containerNumber);
      fakeClock.nowMilliseconds += millisecondsPerScan;
      if (container.containerNumber < 0) throw new Error("a broken container");
    },
    markPending: (container) => pendingContainers.add(container.containerNumber),
    now: () => fakeClock.nowMilliseconds,
    deferSlice: (continueQueue) => deferredSlices.push(continueQueue),
  });
  return { scheduler, scanStartTimes, pendingContainers, deferredSlices, errors };
}

describe(`${scrollCase.id}: the scan slice bound`, () => {
  test("the scheduler's budget is the case's bound", () => {
    expect(sliceBudgetMilliseconds).toBe(
      numberField(scrollCase.expect, "max_scan_slice_milliseconds"),
    );
  });

  test("no scan starts once the slice has used its budget, and the rest wait for a later task", () => {
    const { scheduler, scanStartTimes, pendingContainers, deferredSlices } =
      schedulerWithFakeClock(3);
    scheduler.startScanning();
    for (let containerNumber = 0; containerNumber < 10; containerNumber += 1) {
      scheduler.enqueue({ containerNumber });
    }
    scheduler.runSlice();
    expect(scanStartTimes).toEqual([0, 3, 6]);
    expect(scanStartTimes.every((startTime) => startTime < sliceBudgetMilliseconds)).toBe(true);
    expect(pendingContainers.size).toBe(7);
    expect(deferredSlices.length).toBe(1);
    deferredSlices[0]?.();
    expect(scanStartTimes.length).toBe(6);
  });

  test("a container scanned in the slice that queued it is never marked pending (PF-01)", () => {
    const markedPending: number[] = [];
    const scheduler = createScheduler<TestContainer>({
      onError: () => undefined,
      scanContainer: () => undefined,
      markPending: (container) => markedPending.push(container.containerNumber),
      now: () => 0,
      deferSlice: () => undefined,
    });
    scheduler.startScanning();
    scheduler.enqueue({ containerNumber: 1 });
    scheduler.enqueue({ containerNumber: 2 });
    scheduler.runSlice();
    expect(markedPending).toEqual([]);
  });

  test("nothing is scanned before the matcher is ready; queued containers stay pending", () => {
    const { scheduler, scanStartTimes, pendingContainers } = schedulerWithFakeClock(1);
    scheduler.enqueue({ containerNumber: 1 });
    scheduler.runSlice();
    expect(scanStartTimes).toEqual([]);
    expect(pendingContainers.has(1)).toBe(true);
  });

  test("a scan that throws stops the queue and reports once", () => {
    const { scheduler, errors, deferredSlices } = schedulerWithFakeClock(1);
    scheduler.startScanning();
    scheduler.enqueue({ containerNumber: -1 });
    scheduler.enqueue({ containerNumber: 2 });
    scheduler.runSlice();
    expect(errors.length).toBe(1);
    expect(deferredSlices.length).toBe(0);
  });
});
