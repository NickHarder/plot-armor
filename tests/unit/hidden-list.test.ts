/**
 * The hidden term list (the brief's "unknown shows"): a pack's terms can spoil by themselves, so
 * the popup shows none until the person confirms the reveal (PK-03), and then lists them by first
 * appearance, earliest season first (PK-08).
 */
import { describe, expect, test } from "vitest";
import { bundledPacks } from "../../src/packs/bundled-packs.ts";
import type { Pack } from "../../src/packs/pack.ts";
import { packDetailsView } from "../../src/popup/pack-details.ts";
import { loadEvalCase, numberField, stringField, stringListField } from "../support/eval-cases.ts";

const hiddenListCase = loadEvalCase("PK-03");
const firstAppearanceCase = loadEvalCase("PK-08");

/** Returns a bundled pack by id, or fails the test. */
function bundledPack(packId: string): Pack {
  const pack = bundledPacks.find((candidate) => candidate.id === packId);
  if (pack === undefined) throw new Error(`no bundled pack ${packId}`);
  return pack;
}

describe(`${hiddenListCase.id}: ${hiddenListCase.statement}`, () => {
  const pack = bundledPack(stringField(hiddenListCase.input, "pack"));

  test("before the confirmation, no term is listed, only the count and the badge", () => {
    const view = packDetailsView(pack, hiddenListCase.input.confirmed_reveal === true);
    const shownTerms = view.groups.flatMap((group) => group.terms);
    expect(shownTerms.length).toBe(numberField(hiddenListCase.expect, "terms_shown"));
    expect(view.termCount).toBeGreaterThan(20);
    expect(view.badgeLabel).toBe("Curated");
  });

  test("after the confirmation, every strong and weak term is listed", () => {
    const shownTerms = packDetailsView(pack, true).groups.flatMap((group) => group.terms);
    expect(new Set(shownTerms)).toEqual(new Set([...pack.strong, ...pack.weak]));
  });
});

describe(`${firstAppearanceCase.id}: ${firstAppearanceCase.statement}`, () => {
  test("the groups run from the first season to the last, then the unknown", () => {
    const firstAppearance = firstAppearanceCase.input.first_appearance as Record<string, string>;
    const pack: Pack = {
      ...bundledPack("game-of-thrones"),
      quality: "auto",
      strong: stringListField(firstAppearanceCase.input, "strong_terms"),
      weak: [],
      firstAppearance,
    };
    const view = packDetailsView(pack, firstAppearanceCase.input.confirmed_reveal === true);
    expect(view.badgeLabel).toBe("Auto");
    expect(view.groups.map((group) => group.heading)).toEqual(
      stringListField(firstAppearanceCase.expect, "group_headings"),
    );
    expect(view.groups.map((group) => group.terms)).toEqual(firstAppearanceCase.expect.group_terms);
  });
});
