/**
 * The packs shipped inside the extension. Each is validated when this module loads, so a broken
 * pack fails the build and the tests, never a person's browser.
 */
import gameOfThronesPackData from "../../packs/game-of-thrones.json" with { type: "json" };
import type { Pack } from "./pack.ts";
import { validatePack } from "./validate.ts";

/** Every bundled pack, validated. */
export const bundledPacks: readonly Pack[] = [validatePack(gameOfThronesPackData)];
