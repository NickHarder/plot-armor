/**
 * The packs shipped inside the extension. Each is validated when this module loads, so a broken
 * pack fails the build and the tests, never a person's browser.
 */
import breakingBadPackData from "../../packs/breaking-bad.json" with { type: "json" };
import gameOfThronesPackData from "../../packs/game-of-thrones.json" with { type: "json" };
import houseOfTheDragonPackData from "../../packs/house-of-the-dragon.json" with { type: "json" };
import theSopranosPackData from "../../packs/the-sopranos.json" with { type: "json" };
import youCanSeeEverythingPackData from "../../packs/you-can-see-everything.json" with {
  type: "json",
};
import type { Pack } from "./pack.ts";
import { validatePack } from "./validate.ts";

/** Every bundled pack, validated. */
export const bundledPacks: readonly Pack[] = [
  gameOfThronesPackData,
  houseOfTheDragonPackData,
  breakingBadPackData,
  theSopranosPackData,
  youCanSeeEverythingPackData,
].map((packData) => validatePack(packData));
