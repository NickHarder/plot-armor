/**
 * Episode-aware scoping (PK-11): a pack watched up to an episode is merged without the terms the
 * person has already met, by their first appearance; everything else stays.
 */
import { describe, expect, test } from "vitest";
import { mergeActivePacks } from "../../src/packs/active-term-set.ts";
import type { Pack } from "../../src/packs/pack.ts";
import { isWatchedThroughMap, parseEpisode } from "../../src/storage/episode-scope.ts";
import { loadEvalCase, stringField, stringListField } from "../support/eval-cases.ts";

const scopeCase = loadEvalCase("PK-11");

/** A pack with the case's terms and first appearances. */
const scopedPack: Pack = {
  schemaVersion: 1,
  id: "scoped-show",
  title: "Scoped Show",
  wikidataId: undefined,
  quality: "auto",
  aliases: ["Scoped Show"],
  triggers: ["Scoped Show", "#ScopedShow"],
  strong: stringListField(scopeCase.input, "strong"),
  weak: ["Hero"],
  requireContextFor: [],
  excludePhrases: [],
  firstAppearance: {
    ...(scopeCase.input.first_appearance as Record<string, string>),
    Hero: "S1E1",
  },
};

describe(`${scopeCase.id}: ${scopeCase.statement}`, () => {
  const watchedThrough = stringField(scopeCase.input, "watched_through");

  test("the terms first seen at or before the episode are dropped, numbers compared as numbers", () => {
    const merged = mergeActivePacks([scopedPack], [scopedPack.id], [], [], {
      [scopedPack.id]: watchedThrough,
    });
    expect(merged.packs[0]?.strong).toEqual(stringListField(scopeCase.expect, "strong_after"));
    expect(merged.packs[0]?.weak).toEqual([]);
  });

  test("the triggers always stay", () => {
    const merged = mergeActivePacks([scopedPack], [scopedPack.id], [], [], {
      [scopedPack.id]: watchedThrough,
    });
    expect(merged.packs[0]?.triggers === scopedPack.triggers).toBe(scopeCase.expect.triggers_kept);
  });

  test("a malformed episode is refused and changes nothing", () => {
    for (const malformed of stringListField(scopeCase.expect, "malformed_inputs")) {
      expect(parseEpisode(malformed), malformed).toBeUndefined();
      expect(isWatchedThroughMap({ [scopedPack.id]: malformed }), malformed).toBe(false);
      const merged = mergeActivePacks([scopedPack], [scopedPack.id], [], [], {
        [scopedPack.id]: malformed,
      });
      expect(merged.packs[0]?.strong, malformed).toEqual(scopedPack.strong);
    }
  });

  test("no episode set, or one for another pack, changes nothing", () => {
    expect(mergeActivePacks([scopedPack], [scopedPack.id]).packs[0]?.strong).toEqual(
      scopedPack.strong,
    );
    expect(
      mergeActivePacks([scopedPack], [scopedPack.id], [], [], { "other-show": "S9E9" }).packs[0]
        ?.strong,
    ).toEqual(scopedPack.strong);
  });
});
