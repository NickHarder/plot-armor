/**
 * The person's own week, shown in the popup (docs/PLAN.md, Phase 5): how many blocks were blurred,
 * revealed and marked "Not a spoiler" since Monday (UTC). Kept on the device; never sent.
 */

/** The counts of one week. */
export interface WeeklyCounts {
  readonly weekStart: string;
  readonly blurred: number;
  readonly revealed: number;
  readonly notASpoiler: number;
}

/** What a count is of. */
export type CountedEvent = "blurred" | "revealed" | "not-a-spoiler";

/** No week yet. */
export const emptyWeeklyCounts: WeeklyCounts = {
  weekStart: "",
  blurred: 0,
  revealed: 0,
  notASpoiler: 0,
};

const millisecondsPerDay = 86_400_000;

/** Returns the Monday (UTC) of the week a moment falls in, as YYYY-MM-DD. */
function mondayOf(moment: Date): string {
  const daysSinceMonday = (moment.getUTCDay() + 6) % 7;
  const monday = new Date(moment.getTime() - daysSinceMonday * millisecondsPerDay);
  return monday.toISOString().slice(0, 10);
}

/** Returns the counts with an event added, starting a new week when the week has turned. */
export function addToWeeklyCounts(
  currentCounts: WeeklyCounts,
  countedEvent: CountedEvent,
  amount: number,
  moment: Date,
): WeeklyCounts {
  const weekStart = mondayOf(moment);
  const baseCounts =
    currentCounts.weekStart === weekStart ? currentCounts : { ...emptyWeeklyCounts, weekStart };
  return {
    weekStart,
    blurred: baseCounts.blurred + (countedEvent === "blurred" ? amount : 0),
    revealed: baseCounts.revealed + (countedEvent === "revealed" ? amount : 0),
    notASpoiler: baseCounts.notASpoiler + (countedEvent === "not-a-spoiler" ? amount : 0),
  };
}

/** Returns whether a value read from storage is a week's counts. */
export function isWeeklyCounts(value: unknown): value is WeeklyCounts {
  if (typeof value !== "object" || value === null) return false;
  const fields = value as Record<string, unknown>;
  return (
    typeof fields.weekStart === "string" &&
    ["blurred", "revealed", "notASpoiler"].every((fieldName) => Number.isInteger(fields[fieldName]))
  );
}
