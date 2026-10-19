/**
 * The person's own week (the popup's panel, docs/PLAN.md Phase 5): counts of blocks blurred,
 * revealed and marked "Not a spoiler", kept on the device, starting again each Monday (UTC).
 */
import { describe, expect, test } from "vitest";
import { addToWeeklyCounts, emptyWeeklyCounts } from "../../src/storage/weekly-counts.ts";

describe("weekly counts", () => {
  const sunday = new Date("2026-10-18T12:00:00Z");
  const monday = new Date("2026-10-19T08:00:00Z");
  const tuesday = new Date("2026-10-20T08:00:00Z");

  test("counts add up within a week", () => {
    const afterBlurs = addToWeeklyCounts(emptyWeeklyCounts, "blurred", 5, monday);
    const afterReveal = addToWeeklyCounts(afterBlurs, "revealed", 1, tuesday);
    expect(afterReveal).toEqual({
      weekStart: "2026-10-19",
      blurred: 5,
      revealed: 1,
      notASpoiler: 0,
    });
  });

  test("a new week starts from zero", () => {
    const lastWeek = addToWeeklyCounts(emptyWeeklyCounts, "blurred", 9, sunday);
    expect(lastWeek.weekStart).toBe("2026-10-12");
    expect(addToWeeklyCounts(lastWeek, "not-a-spoiler", 1, monday)).toEqual({
      weekStart: "2026-10-19",
      blurred: 0,
      revealed: 0,
      notASpoiler: 1,
    });
  });
});
