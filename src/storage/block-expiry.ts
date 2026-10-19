/**
 * Expiring blocks (UC7 of the brief: "until Sunday", "until I mark watched"). A blocked title may
 * carry an end: a moment, the end of a day the person chose, or the person's "I watched it"
 * answer. Without one, a block lasts until it is removed. The service worker drops a block whose
 * moment has passed (src/worker/main.ts); the popup ends one marked watched.
 */

/** When one block ends. */
export type BlockExpiry =
  | { readonly kind: "until-date"; readonly until: string }
  | { readonly kind: "until-watched" };

/** Each blocked title's end, by pack id; a title not in the map lasts until removed. */
export type BlockExpiryMap = Readonly<Record<string, BlockExpiry>>;

/** Returns whether a stored value is a map of known ends with readable moments. */
export function isBlockExpiryMap(value: unknown): value is BlockExpiryMap {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return false;
  return Object.values(value).every((expiry: unknown) => {
    if (typeof expiry !== "object" || expiry === null) return false;
    const fields = expiry as Record<string, unknown>;
    if (fields.kind === "until-watched") return true;
    return (
      fields.kind === "until-date" &&
      typeof fields.until === "string" &&
      !Number.isNaN(Date.parse(fields.until))
    );
  });
}

/** Returns the moment a block ends, in milliseconds, or undefined when no clock ends it. */
function endTimeOf(expiry: BlockExpiry | undefined): number | undefined {
  return expiry?.kind === "until-date" ? Date.parse(expiry.until) : undefined;
}

/** Returns the blocked titles still on at a moment, in block-list order. */
export function unexpiredBlockList(
  blockedPackIds: readonly string[],
  expiries: BlockExpiryMap,
  now: Date,
): string[] {
  return blockedPackIds.filter((packId) => {
    const endTime = endTimeOf(expiries[packId]);
    return endTime === undefined || endTime > now.getTime();
  });
}

/** Returns the earliest moment still ahead at which a blocked title ends, or undefined. */
export function nextExpiryTime(
  blockedPackIds: readonly string[],
  expiries: BlockExpiryMap,
  now: Date,
): number | undefined {
  const endTimes = blockedPackIds
    .map((packId) => endTimeOf(expiries[packId]))
    .filter((endTime): endTime is number => endTime !== undefined && endTime > now.getTime());
  return endTimes.length === 0 ? undefined : Math.min(...endTimes);
}

/** Returns the last second of a chosen day (YYYY-MM-DD) in the person's time zone, as ISO text. */
export function untilEndOfLocalDay(chosenDay: string): string {
  const [year = 0, month = 1, day = 1] = chosenDay.split("-").map(Number);
  return new Date(year, month - 1, day, 23, 59, 59).toISOString();
}
