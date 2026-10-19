/**
 * A probe for the page's own world, installed before the page's scripts: before every paint (in
 * requestAnimationFrame) it records, for each element marked data-eval-spoiler, whether it is
 * readable (visible, with no blur and no zero opacity on it or any ancestor), and it records every
 * long task.
 */

/** What the probe recorded. */
export interface FrameRecord {
  readonly framesSeenByLabel: Record<string, number>;
  readonly framesReadableByLabel: Record<string, number>;
  readonly longTaskMilliseconds: number[];
}

/** Installed with addInitScript; runs in the page, so it may use only what it defines itself. */
export function installFrameProbe(): void {
  const probeState: FrameRecord = {
    framesSeenByLabel: {},
    framesReadableByLabel: {},
    longTaskMilliseconds: [],
  };
  (window as unknown as { evalFrameRecord: FrameRecord }).evalFrameRecord = probeState;
  try {
    new PerformanceObserver((entryList) => {
      for (const longTask of entryList.getEntries())
        probeState.longTaskMilliseconds.push(longTask.duration);
    }).observe({ type: "longtask", buffered: true });
  } catch {
    probeState.longTaskMilliseconds.push(-1);
  }
  const isReadable = (element: Element): boolean => {
    const elementStyle = getComputedStyle(element);
    if (elementStyle.visibility !== "visible" || elementStyle.display === "none") return false;
    for (
      let ancestor: Element | null = element;
      ancestor !== null;
      ancestor = ancestor.parentElement
    ) {
      const ancestorStyle = getComputedStyle(ancestor);
      if (ancestorStyle.filter.includes("blur") || ancestorStyle.opacity === "0") return false;
    }
    return true;
  };
  const inspectFrame = (): void => {
    for (const spoilerElement of document.querySelectorAll("[data-eval-spoiler]")) {
      const label = spoilerElement.getAttribute("data-eval-label") ?? "unlabelled";
      probeState.framesSeenByLabel[label] = (probeState.framesSeenByLabel[label] ?? 0) + 1;
      if (isReadable(spoilerElement)) {
        probeState.framesReadableByLabel[label] =
          (probeState.framesReadableByLabel[label] ?? 0) + 1;
      }
    }
    requestAnimationFrame(inspectFrame);
  };
  requestAnimationFrame(inspectFrame);
}

/** Reads the probe's record from the page's own world. */
export async function readFrameRecord(page: {
  evaluate<Result>(pageFunction: () => Result): Promise<Result>;
}): Promise<FrameRecord> {
  return page.evaluate(
    () => (window as unknown as { evalFrameRecord: FrameRecord }).evalFrameRecord,
  );
}

/** Waits until the probe has inspected the labelled element in at least one painted frame. */
export async function waitForFrameWith(
  page: {
    waitForFunction<Argument>(
      pageFunction: (argument: Argument) => boolean,
      argument: Argument,
    ): Promise<unknown>;
  },
  label: string,
): Promise<void> {
  await page.waitForFunction(
    (elementLabel) =>
      ((window as unknown as { evalFrameRecord: FrameRecord }).evalFrameRecord.framesSeenByLabel[
        elementLabel
      ] ?? 0) > 0,
    label,
  );
}
