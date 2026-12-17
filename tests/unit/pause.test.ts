/**
 * Pausing (the family's "turn off for this site" and "pause everywhere"): which pages stand down,
 * how a site is named from an address, and how a stored pause is read.
 */
import { describe, expect, test } from "vitest";
import {
  isPausedOn,
  pausedEverywhereStorageKey,
  pausedSitesStorageKey,
  pauseStateFrom,
  siteOfHostname,
  withSitePaused,
  withSiteResumed,
} from "../../src/storage/pause.ts";

describe("pause", () => {
  test("a site is its hostname without a leading www., in lower case", () => {
    expect(siteOfHostname("www.Reddit.com")).toBe("reddit.com");
    expect(siteOfHostname("news.example")).toBe("news.example");
    expect(siteOfHostname("")).toBeUndefined();
  });

  test("nothing stored is not paused anywhere", () => {
    const pauseState = pauseStateFrom({});
    expect(pauseState).toEqual({ pausedEverywhere: false, pausedSites: [] });
    expect(isPausedOn(pauseState, "www.reddit.com")).toBe(false);
  });

  test("a malformed store reads as not paused, keeping only well-formed sites", () => {
    expect(
      pauseStateFrom({
        [pausedEverywhereStorageKey]: "yes",
        [pausedSitesStorageKey]: ["reddit.com", 3, "", "with space"],
      }),
    ).toEqual({ pausedEverywhere: false, pausedSites: ["reddit.com"] });
  });

  test("pausing everywhere stands every page down", () => {
    const pauseState = pauseStateFrom({ [pausedEverywhereStorageKey]: true });
    expect(isPausedOn(pauseState, "www.youtube.com")).toBe(true);
    expect(isPausedOn(pauseState, "news.example")).toBe(true);
  });

  test("a site turned off covers its subdomains, and no other site", () => {
    const pauseState = pauseStateFrom({ [pausedSitesStorageKey]: ["reddit.com"] });
    expect(isPausedOn(pauseState, "www.reddit.com")).toBe(true);
    expect(isPausedOn(pauseState, "old.reddit.com")).toBe(true);
    expect(isPausedOn(pauseState, "notreddit.com")).toBe(false);
    expect(isPausedOn(pauseState, "reddit.com.evil.example")).toBe(false);
  });

  test("turning a site off and on again adds it once and removes it", () => {
    const pausedOnce = withSitePaused([], "www.reddit.com");
    expect(pausedOnce).toEqual(["reddit.com"]);
    expect(withSitePaused(pausedOnce, "reddit.com")).toEqual(["reddit.com"]);
    expect(withSiteResumed(["reddit.com", "news.example"], "www.reddit.com")).toEqual([
      "news.example",
    ]);
  });
});
