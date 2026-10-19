/**
 * Resolves what a person types in the popup ("GoT") to a pack, by its title and aliases, compared
 * after normalization. An entry that names no pack resolves to nothing, never to a guess.
 */
import { normalizeTerm } from "../matcher/normalize.ts";
import { countPackTerms, type Pack } from "./pack.ts";

/** What an entry resolved to: the pack, its title and how many terms it guards. */
export interface PackResolution {
  readonly packId: string;
  readonly title: string;
  readonly termCount: number;
}

/** Returns the pack an entry names, or undefined when it names none. */
export function resolvePackEntry(
  entryText: string,
  packs: readonly Pack[],
): PackResolution | undefined {
  const normalizedEntry = normalizeTerm(entryText);
  if (normalizedEntry.length === 0) return undefined;
  const resolvedPack = packs.find((pack) =>
    [pack.title, ...pack.aliases].some((name) => normalizeTerm(name) === normalizedEntry),
  );
  if (resolvedPack === undefined) return undefined;
  return {
    packId: resolvedPack.id,
    title: resolvedPack.title,
    termCount: countPackTerms(resolvedPack),
  };
}
