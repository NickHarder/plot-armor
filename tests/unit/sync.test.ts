/**
 * The merge behind sync (UI-11): turning sync on keeps every choice on both sides, lists in order
 * with the device's own first, maps with the device's own value winning; and only values that
 * differ are copied, so two computers never write the same value back and forth.
 */
import { describe, expect, test } from "vitest";
import {
  changedSyncedValues,
  mergeForFirstSync,
  syncedStorageKeys,
} from "../../src/storage/sync.ts";
import { loadEvalCase, stringListField } from "../support/eval-cases.ts";

const syncCase = loadEvalCase("UI-11");

describe("the merge behind sync", () => {
  test("the synced keys are the person's choices, and none of the device's own data", () => {
    expect([...syncedStorageKeys]).toEqual(stringListField(syncCase.input, "synced_keys"));
    for (const neverSynced of stringListField(syncCase.expect, "never_synced")) {
      expect(syncedStorageKeys).not.toContain(neverSynced);
    }
  });

  test("turning sync on keeps both sides' lists and maps, the device's own first", () => {
    const merged = mergeForFirstSync(
      {
        "sg.blockList": ["game-of-thrones"],
        "sg.personalTerms": ["noodle"],
        "sg.watchedThrough": { "game-of-thrones": "S2E1" },
        "sg.activeTermSet": { packs: [] },
      },
      {
        "sg.blockList": ["breaking-bad", "game-of-thrones"],
        "sg.watchedThrough": { "game-of-thrones": "S1E1", "breaking-bad": "S1E3" },
        "sg.scoreTeams": "not a list",
      },
    );
    expect(merged).toEqual({
      "sg.blockList": ["game-of-thrones", "breaking-bad"],
      "sg.personalTerms": ["noodle"],
      "sg.watchedThrough": { "breaking-bad": "S1E3", "game-of-thrones": "S2E1" },
    });
  });

  test("only values that differ are copied", () => {
    expect(
      changedSyncedValues(
        { "sg.blockList": ["a"], "sg.personalTerms": ["x"], "sg.trending": { big: true } },
        { "sg.blockList": ["a"], "sg.personalTerms": [] },
      ),
    ).toEqual({ "sg.personalTerms": ["x"] });
  });
});
