/**
 * Packs shared as files (UC9 of the brief): a blocked pack, or the person's own terms, written to a
 * file in the pack schema (packs/schema.json), and a file a friend sent read back in. A file is
 * untrusted (trust boundary TB-07): it is refused over 256 KiB, unless it passes the schema, and
 * unless it passes the linters a browser can run (src/packs/linters.ts). The blast radius on the
 * negative corpus is the pipeline's alone, since the corpus is not shipped. A file whose id the
 * extension already knows blocks the person's own copy, so a file never replaces a curated or
 * generated pack's terms. Imported packs are checked against the schema again whenever they are read.
 */
import { lintPack, type PackWordLists } from "./linters.ts";
import type { Pack } from "./pack.ts";
import { PackValidationError, validatePack } from "./validate.ts";

/** The largest pack file the import reads, in bytes: the largest curated pack is under 10 KiB. */
export const largestPackFileBytes = 262_144;

/** The most imported packs kept; the oldest goes first. */
export const importedPackLimit = 50;

/** What the import check makes of a file. */
export type PackFileCheck =
  | { readonly outcome: "accepted"; readonly pack: Pack; readonly packData: unknown }
  | { readonly outcome: "already-available"; readonly packId: string }
  | { readonly outcome: "refused"; readonly problems: readonly string[] };

/** Returns the file's text as a pack file: snake_case fields, in the schema's order. */
export function packFileText(pack: Pack): string {
  const packData = {
    schema_version: pack.schemaVersion,
    id: pack.id,
    title: pack.title,
    ...(pack.wikidataId === undefined ? {} : { wikidata_id: pack.wikidataId }),
    quality: pack.quality,
    aliases: pack.aliases,
    triggers: pack.triggers,
    strong: pack.strong,
    weak: pack.weak,
    require_context_for: pack.requireContextFor,
    exclude_phrases: pack.excludePhrases,
    ...(Object.keys(pack.firstAppearance).length === 0
      ? {}
      : { first_appearance: pack.firstAppearance }),
    ...(pack.credit === undefined ? {} : { credit: pack.credit }),
  };
  return `${JSON.stringify(packData, null, 2)}\n`;
}

/** Returns a pack id from a title: its letters and digits, lowercase, joined by hyphens. */
export function packIdFromTitle(title: string): string {
  return title
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

/** Returns the pack data for the person's own terms under a title: the title triggers, they blur. */
export function personalPackData(title: string, personalTerms: readonly string[]): unknown {
  const trimmedTitle = title.trim();
  return {
    schema_version: 1,
    id: packIdFromTitle(trimmedTitle),
    title: trimmedTitle,
    quality: "curated",
    aliases: [trimmedTitle],
    triggers: [trimmedTitle],
    strong: [...new Set(personalTerms)],
    weak: [],
    require_context_for: [],
    exclude_phrases: [],
  };
}

/** Returns the text's length in bytes as UTF-8. */
function byteLengthOf(text: string): number {
  return new TextEncoder().encode(text).length;
}

/** Checks a file's text as a pack to import, against the packs the person can already block. */
export function checkPackFile(
  fileText: string,
  wordLists: PackWordLists,
  availablePacks: readonly Pack[],
): PackFileCheck {
  if (byteLengthOf(fileText) > largestPackFileBytes) {
    return { outcome: "refused", problems: ["the file is larger than a pack can be (256 KB)"] };
  }
  let packData: unknown; // the parsed file; assigned inside the try, since parsing can throw
  try {
    packData = JSON.parse(fileText);
  } catch {
    return { outcome: "refused", problems: ["the file is not a pack file (it is not JSON)"] };
  }
  let pack: Pack; // the validated pack; assigned inside the try, since validation can throw
  try {
    pack = validatePack(packData);
  } catch (error) {
    const reason = error instanceof PackValidationError ? error.message : "it breaks the schema";
    return { outcome: "refused", problems: [`the file is not a valid pack: ${reason}`] };
  }
  if (availablePacks.some((knownPack) => knownPack.id === pack.id)) {
    return { outcome: "already-available", packId: pack.id };
  }
  const lintProblems = lintPack(pack, wordLists);
  if (lintProblems.length > 0) return { outcome: "refused", problems: lintProblems };
  return { outcome: "accepted", pack, packData };
}

/** Returns the stored imported packs that still pass the schema and whose ids are not known. */
export function importedPacksFrom(
  storedImportedPacks: unknown,
  knownPacks: readonly Pack[],
): Pack[] {
  const importedPackData = Array.isArray(storedImportedPacks) ? storedImportedPacks : [];
  const importedPacks: Pack[] = [];
  for (const packData of importedPackData) {
    try {
      const pack = validatePack(packData);
      const isKnown = [...knownPacks, ...importedPacks].some((known) => known.id === pack.id);
      if (!isKnown) importedPacks.push({ ...pack, imported: true });
    } catch {
      // A stored pack that no longer passes the schema is not used.
    }
  }
  return importedPacks;
}
