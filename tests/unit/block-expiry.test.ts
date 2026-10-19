/**
 * Expiring blocks (UC7 of the brief): which blocks are still on at a moment, and when the next one
 * ends. The service worker drops a block at its date; the popup ends one marked watched.
 */
import { describe, expect, test } from "vitest";
import {
  isBlockExpiryMap,
  nextExpiryTime,
  unexpiredBlockList,
  untilEndOfLocalDay,
} from "../../src/storage/block-expiry.ts";

const now = new Date("2026-10-20T12:00:00Z");

describe("block expiry", () => {
  test("a block whose date has passed is dropped; others stay, in order", () => {
    const expiries = {
      "game-of-thrones": { kind: "until-date", until: "2026-10-19T23:59:59.000Z" },
      "breaking-bad": { kind: "until-date", until: "2026-10-26T23:59:59.000Z" },
      "the-sopranos": { kind: "until-watched" },
    } as const;
    expect(
      unexpiredBlockList(
        ["game-of-thrones", "breaking-bad", "the-sopranos", "house-of-the-dragon"],
        expiries,
        now,
      ),
    ).toEqual(["breaking-bad", "the-sopranos", "house-of-the-dragon"]);
  });

  test("the next expiry is the earliest date still ahead", () => {
    const expiries = {
      a: { kind: "until-date", until: "2026-10-26T00:00:00.000Z" },
      b: { kind: "until-date", until: "2026-10-22T00:00:00.000Z" },
      c: { kind: "until-watched" },
    } as const;
    expect(nextExpiryTime(["a", "b", "c"], expiries, now)).toBe(
      Date.parse("2026-10-22T00:00:00.000Z"),
    );
    expect(nextExpiryTime(["c"], expiries, now)).toBeUndefined();
  });

  test("a stored map is accepted only when every entry is a known kind", () => {
    expect(isBlockExpiryMap({ a: { kind: "until-watched" } })).toBe(true);
    expect(isBlockExpiryMap({ a: { kind: "until-date", until: "2026-10-26T00:00:00.000Z" } })).toBe(
      true,
    );
    expect(isBlockExpiryMap({ a: { kind: "until-date", until: "next week" } })).toBe(false);
    expect(isBlockExpiryMap({ a: { kind: "forever" } })).toBe(false);
    expect(isBlockExpiryMap(["a"])).toBe(false);
  });

  test("a chosen day lasts to its last second, in the person's time zone", () => {
    const until = new Date(untilEndOfLocalDay("2026-10-25"));
    expect(until.getFullYear()).toBe(2026);
    expect(until.getMonth()).toBe(9);
    expect(until.getDate()).toBe(25);
    expect(until.getHours()).toBe(23);
    expect(until.getMinutes()).toBe(59);
  });
});
