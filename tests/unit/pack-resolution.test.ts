/**
 * MT-01: what the popup resolves an entry to. "GoT" must name Game of Thrones and its pack, and
 * report the pack's real term count, or the person's show is silently unguarded.
 */
import { describe, expect, test } from "vitest";
import { bundledPacks } from "../../src/packs/bundled-packs.ts";
import { countPackTerms } from "../../src/packs/pack.ts";
import { resolvePackEntry } from "../../src/packs/resolve.ts";
import { loadEvalCase, stringField } from "../support/eval-cases.ts";

const aliasResolutionCase = loadEvalCase("MT-01");

describe(`${aliasResolutionCase.id}: ${aliasResolutionCase.statement}`, () => {
  test("the entry resolves to the expected title and pack, with the pack's own term count", () => {
    const popupEntry = stringField(aliasResolutionCase.input, "popup_entry");
    const expectedTitle = stringField(aliasResolutionCase.expect, "resolved_title");
    const expectedPackId = stringField(aliasResolutionCase.expect, "resolved_pack");
    const resolution = resolvePackEntry(popupEntry, bundledPacks);
    const expectedPack = bundledPacks.find((pack) => pack.id === expectedPackId);
    expect(resolution?.title).toBe(expectedTitle);
    expect(resolution?.packId).toBe(expectedPackId);
    expect(expectedPack).toBeDefined();
    expect(aliasResolutionCase.expect.term_count_equals_pack_term_count).toBe(true);
    expect(resolution?.termCount).toBe(
      expectedPack === undefined ? -1 : countPackTerms(expectedPack),
    );
    expect(resolution?.termCount).toBeGreaterThan(0);
  });

  test.each([
    ["gameofthrones", "game-of-thrones"],
    ["#GameOfThrones", "game-of-thrones"],
    ["GoT season 3", "game-of-thrones"],
    ["game of throns", "game-of-thrones"],
    ["gmae of thrones", "game-of-thrones"],
    ["breaking-bad", "breaking-bad"],
    ["house of dragon", "house-of-the-dragon"],
    ["house of the dragons", "house-of-the-dragon"],
  ])("“%s”, as people type it, names its pack", (popupEntry, expectedPackId) => {
    expect(resolvePackEntry(popupEntry, bundledPacks)?.packId).toBe(expectedPackId);
  });

  test("a short entry with a wrong letter, and one near two packs, are not guessed", () => {
    expect(resolvePackEntry("gof", bundledPacks)).toBeUndefined();
    expect(resolvePackEntry("the", bundledPacks)).toBeUndefined();
    const [firstPack] = bundledPacks;
    if (firstPack === undefined) throw new Error("no bundled pack");
    const nearPacks = ["Harbour Lights", "Harbour Nights"].map((title) => ({
      ...firstPack,
      id: title,
      title,
      aliases: [],
    }));
    expect(resolvePackEntry("harbour kights", nearPacks)).toBeUndefined();
    expect(resolvePackEntry("harbour lights", nearPacks)?.packId).toBe("Harbour Lights");
  });

  test("an entry that names no pack resolves to nothing rather than a guess", () => {
    expect(resolvePackEntry("a show nobody packed", bundledPacks)).toBeUndefined();
    expect(resolvePackEntry("   ", bundledPacks)).toBeUndefined();
  });
});
