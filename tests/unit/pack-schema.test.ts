/**
 * The bundled packs are data checked against their schema before anything uses them; a pack that
 * breaks it is refused, never half-loaded (the plan's invariant: packs are data, never code).
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import { bundledPacks } from "../../src/packs/bundled-packs.ts";
import { PackValidationError, validatePack } from "../../src/packs/validate.ts";

const gameOfThronesPackPath = join(
  import.meta.dirname,
  "..",
  "..",
  "packs",
  "game-of-thrones.json",
);

describe("pack schema", () => {
  test("the Game of Thrones pack on disk passes validation", () => {
    const packOnDisk: unknown = JSON.parse(readFileSync(gameOfThronesPackPath, "utf8"));
    expect(validatePack(packOnDisk).id).toBe("game-of-thrones");
  });

  test("every bundled pack has a unique id", () => {
    const bundledPackIds = bundledPacks.map((pack) => pack.id);
    expect(new Set(bundledPackIds).size).toBe(bundledPackIds.length);
  });

  test("a pack with an unknown field, a missing list or markup is refused", () => {
    const validPack: unknown = JSON.parse(readFileSync(gameOfThronesPackPath, "utf8"));
    const packWithUnknownField = { ...(validPack as object), script: "alert(1)" };
    const packWithoutStrongTerms = { ...(validPack as object), strong: undefined };
    const packWithMarkup = { ...(validPack as object), strong: ["<img src=x>"] };
    expect(() => validatePack(packWithUnknownField)).toThrow(PackValidationError);
    expect(() => validatePack(packWithoutStrongTerms)).toThrow(PackValidationError);
    expect(() => validatePack(packWithMarkup)).toThrow(PackValidationError);
  });
});
