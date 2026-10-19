/**
 * Strict mode's page check (GP-08 runs it whole in the browser): a page is about a strict title
 * when its title or its address names one of the title's triggers. A trigger that is also an
 * ordinary word ("GoT") never makes a page strict by itself.
 */
import { describe, expect, test } from "vitest";
import { strictMatchFor } from "../../src/content/strict.ts";
import { mergeActivePacks } from "../../src/packs/active-term-set.ts";
import { bundledPacks } from "../../src/packs/bundled-packs.ts";

const strictTermSet = mergeActivePacks(bundledPacks, ["game-of-thrones"], [], ["game-of-thrones"]);
const notStrictTermSet = mergeActivePacks(bundledPacks, ["game-of-thrones"]);

describe("strictMatchFor", () => {
  test.each([
    ["https://news.example/tv/game-of-thrones-finale", "Tonight on TV"],
    ["https://www.reddit.com/r/gameofthrones/comments/abc/", "Discussion"],
    ["https://video.example/watch?v=1", "Game of Thrones: every season ranked"],
  ])("%s, titled %s, is strict", (pageAddress, pageTitle) => {
    expect(strictMatchFor(pageAddress, pageTitle, strictTermSet)).toEqual({
      term: "Game of Thrones",
      packId: "game-of-thrones",
    });
  });

  test.each([
    ["https://chat.example/got-it", "I got it"],
    ["https://news.example/weather", "Rain all week"],
  ])("%s, titled %s, is not strict", (pageAddress, pageTitle) => {
    expect(strictMatchFor(pageAddress, pageTitle, strictTermSet)).toBeUndefined();
  });

  test("a pack without strict mode never makes a page strict", () => {
    expect(
      strictMatchFor("https://news.example/game-of-thrones", "Game of Thrones", notStrictTermSet),
    ).toBeUndefined();
  });
});
