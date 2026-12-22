/**
 * Resolves what a person types in the popup ("GoT") to a pack, by its title and aliases, compared
 * after normalization; then without spaces, punctuation, "the" and a season ("gameofthrones", "GoT
 * season 3"); then with one letter wrong in a longer name ("game of throns"). The popup shows the
 * title found before anything is added. An entry near two packs, or none, resolves to nothing.
 */
import { normalizeTerm } from "../matcher/normalize.ts";
import { countPackTerms, type Pack } from "./pack.ts";

/** What an entry resolved to: the pack, its title and how many terms it guards. */
export interface PackResolution {
  readonly packId: string;
  readonly title: string;
  readonly termCount: number;
}

/** The shortest name in which one wrong letter still leaves no doubt. */
const shortestNameWithTypo = 8;

/** Returns a name as people type it in a hurry: no spaces, punctuation, article or season. */
function looseNameOf(name: string): string {
  return normalizeTerm(name)
    .replace(/\b(season|series|s)\s*\d+$/u, "")
    .replace(/\bthe\b/gu, "")
    .replace(/[^\p{L}\p{N}]/gu, "");
}

/** Returns whether two names differ by one letter: added, left out, changed or swapped. */
function differByOneLetter(left: string, right: string): boolean {
  const [shorter, longer] = left.length <= right.length ? [left, right] : [right, left];
  if (longer.length - shorter.length > 1) return false;
  let start = 0; // where they first differ
  while (start < shorter.length && shorter[start] === longer[start]) start += 1;
  const restAfter = (text: string, skipped: number): string => text.slice(start + skipped);
  if (longer.length > shorter.length) return restAfter(shorter, 0) === restAfter(longer, 1);
  const isSwap = shorter[start] === longer[start + 1] && shorter[start + 1] === longer[start];
  return (
    restAfter(shorter, 1) === restAfter(longer, 1) ||
    (isSwap && restAfter(shorter, 2) === restAfter(longer, 2))
  );
}

/** Returns the pack whose title or alias passes a test, unless two do. */
function onlyPackNamed(
  packs: readonly Pack[],
  isName: (looseName: string) => boolean,
): Pack | undefined {
  const namedPacks = packs.filter((pack) =>
    [pack.title, ...pack.aliases].some((name) => isName(looseNameOf(name))),
  );
  return namedPacks.length === 1 ? namedPacks[0] : undefined;
}

/** Returns the pack an entry names, or undefined when it names none. */
export function resolvePackEntry(
  entryText: string,
  packs: readonly Pack[],
): PackResolution | undefined {
  const normalizedEntry = normalizeTerm(entryText);
  if (normalizedEntry.length === 0) return undefined;
  const looseEntry = looseNameOf(entryText);
  const resolvedPack =
    packs.find((pack) =>
      [pack.title, ...pack.aliases].some((name) => normalizeTerm(name) === normalizedEntry),
    ) ??
    (looseEntry.length < 3
      ? undefined
      : onlyPackNamed(packs, (looseName) => looseName === looseEntry)) ??
    (looseEntry.length < shortestNameWithTypo
      ? undefined
      : onlyPackNamed(packs, (looseName) => differByOneLetter(looseName, looseEntry)));
  if (resolvedPack === undefined) return undefined;
  return {
    packId: resolvedPack.id,
    title: resolvedPack.title,
    termCount: countPackTerms(resolvedPack),
  };
}
