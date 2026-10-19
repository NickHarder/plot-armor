/**
 * The canary's verdicts: a refused page is the site's refusal, a page without an adapter is said
 * to be so, and only an expected page whose adapter finds no card is a broken adapter.
 */
import { describe, expect, test } from "vitest";
import {
  canaryVerdict,
  readRecordedPageList,
  recordedFileName,
} from "../../scripts/recording/canary_check.ts";
import { adapterForHostname } from "../../src/adapters/site-adapter.ts";

const redditAdapter = adapterForHostname("www.reddit.com");

describe("canary verdicts", () => {
  test("a refused page is never called a broken adapter", () => {
    expect(canaryVerdict("captcha", redditAdapter, 0)).toBe("site-refused:captcha");
    expect(canaryVerdict("login-wall", redditAdapter, 0)).toBe("site-refused:login-wall");
  });

  test("an expected page with cards is ok, and one without is a broken adapter", () => {
    expect(canaryVerdict("expected", redditAdapter, 12)).toBe("ok");
    expect(canaryVerdict("expected", redditAdapter, 0)).toBe("adapter-broken");
  });

  test("a site with no adapter yet says so", () => {
    expect(canaryVerdict("expected", undefined, 0)).toBe("no-adapter-yet");
  });
});

describe("the recorded page list", () => {
  test("names each page once, at a generic address on its site", () => {
    const recordedPages = readRecordedPageList();
    const fileNames = recordedPages.map(recordedFileName);
    expect(new Set(fileNames).size).toBe(fileNames.length);
    expect(recordedPages.map((recordedPage) => recordedPage.site)).toEqual(
      expect.arrayContaining(["x", "instagram", "google", "reddit", "youtube"]),
    );
  });
});
