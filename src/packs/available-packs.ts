/**
 * The packs a person can block: the curated packs bundled in the extension, the generated and
 * community packs of the last good daily file (src/download/daily-bundle.ts), and the kept copies of generated packs
 * the person blocked, so a blocked title stays protected after it leaves the trending list, and
 * the packs the person imported from files (src/packs/pack-files.ts). A bundled pack always wins
 * over a generated pack with the same id, the daily file's version of a generated pack wins over a
 * kept copy, and either wins over an imported pack.
 */
import { communityPackDataOf, isDailyPayload } from "../download/daily-bundle.ts";
import { bundledPacks } from "./bundled-packs.ts";
import type { Pack } from "./pack.ts";
import { importedPacksFrom } from "./pack-files.ts";
import { validatePack } from "./validate.ts";

/** One generated pack as stored: its raw data, checked again whenever it is read. */
type StoredPackData = unknown;

/** Returns the generated, then the community pack data of a stored daily payload, or none. */
function downloadedPackDataFrom(storedTrending: unknown): StoredPackData[] {
  return isDailyPayload(storedTrending)
    ? [...storedTrending.packs, ...communityPackDataOf(storedTrending)]
    : [];
}

/** Returns the stored data as an auto or community pack whose id no bundled pack uses, or undefined. */
function generatedPackOf(packData: StoredPackData): Pack | undefined {
  try {
    const pack = validatePack(packData);
    const isBundledId = bundledPacks.some((bundledPack) => bundledPack.id === pack.id);
    return pack.quality !== "curated" && !isBundledId ? pack : undefined;
  } catch {
    return undefined;
  }
}

/** Returns the generated packs, the daily file's first, then kept copies of other ids. */
function generatedPacksFrom(storedTrending: unknown, storedKeptPacks: unknown): Pack[] {
  const keptPackData = Array.isArray(storedKeptPacks) ? storedKeptPacks : [];
  const generatedPacks: Pack[] = [];
  for (const packData of [...downloadedPackDataFrom(storedTrending), ...keptPackData]) {
    const pack = generatedPackOf(packData);
    if (pack !== undefined && !generatedPacks.some((known) => known.id === pack.id)) {
      generatedPacks.push(pack);
    }
  }
  return generatedPacks;
}

/** Returns every pack a person can block: the bundled ones, then generated, then imported. */
export function availablePacksFrom(
  storedTrending: unknown,
  storedKeptPacks: unknown,
  storedImportedPacks?: unknown,
): Pack[] {
  const knownPacks = [...bundledPacks, ...generatedPacksFrom(storedTrending, storedKeptPacks)];
  return [...knownPacks, ...importedPacksFrom(storedImportedPacks, knownPacks)];
}

/**
 * Returns the raw data to keep for the blocked generated packs: the daily file's version when it
 * has one, otherwise the copy kept before.
 */
export function packDataToKeep(
  blockedPackIds: readonly string[],
  storedTrending: unknown,
  storedKeptPacks: unknown,
): StoredPackData[] {
  const keptPackData = Array.isArray(storedKeptPacks) ? storedKeptPacks : [];
  const candidates = [...downloadedPackDataFrom(storedTrending), ...keptPackData];
  return blockedPackIds.flatMap((blockedPackId) => {
    const packData = candidates.find(
      (candidate) => generatedPackOf(candidate)?.id === blockedPackId,
    );
    return packData === undefined ? [] : [packData];
  });
}
