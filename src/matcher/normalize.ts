/**
 * Normalization before matching (docs/ARCHITECTURE.md, data flow step 8): lowercase, NFKD with
 * combining marks removed, letters NFKD leaves whole (æ, ø, ß) spelled out, curly quotes and dashes
 * folded, runs of whitespace folded to one space.
 * Each normalized character keeps the index of the original character it came from, so a rule
 * that needs the original text (the casing of a trigger) can read it back.
 */

/** Normalized text, with the original index of each of its characters. */
export interface NormalizedText {
  readonly normalizedText: string;
  readonly originalIndexes: readonly number[];
}

const combiningMarkPattern = /\p{M}/gu;
const whitespacePattern = /\s/u;
const singleQuoteVariants = new Set(["‘", "’", "‚", "‛", "′", "`"]);
const doubleQuoteVariants = new Set(["“", "”", "„", "‟", "″", "«", "»"]);
const dashVariants = new Set(["‐", "‑", "‒", "–", "—", "―", "−"]);
/** Letters NFKD does not decompose, spelled the way an English keyboard would type them. */
const unspelledLetterFolds: ReadonlyMap<string, string> = new Map([
  ["æ", "ae"],
  ["Æ", "ae"],
  ["œ", "oe"],
  ["Œ", "oe"],
  ["ß", "ss"],
  ["ø", "o"],
  ["Ø", "o"],
  ["đ", "d"],
  ["Đ", "d"],
  ["ł", "l"],
  ["Ł", "l"],
  ["þ", "th"],
  ["Þ", "th"],
  ["ı", "i"],
]);

/** Returns one original character folded the way the matcher compares it. */
function foldCharacter(originalCharacter: string): string {
  if (singleQuoteVariants.has(originalCharacter)) return "'";
  if (doubleQuoteVariants.has(originalCharacter)) return '"';
  if (dashVariants.has(originalCharacter)) return "-";
  if (whitespacePattern.test(originalCharacter)) return " ";
  const unspelledFold = unspelledLetterFolds.get(originalCharacter);
  if (unspelledFold !== undefined) return unspelledFold;
  return originalCharacter.normalize("NFKD").replace(combiningMarkPattern, "").toLowerCase();
}

/** Normalizes text and records where each normalized character came from. */
export function normalizeWithOffsets(originalText: string): NormalizedText {
  const normalizedCharacters: string[] = [];
  const originalIndexes: number[] = [];
  let originalIndex = 0; // advances by each character's length in UTF-16 code units
  for (const originalCharacter of originalText) {
    const foldedCharacters = foldCharacter(originalCharacter);
    const previousCharacter = normalizedCharacters[normalizedCharacters.length - 1];
    const isRepeatedSpace = foldedCharacters === " " && previousCharacter === " ";
    if (!isRepeatedSpace) {
      for (const foldedCharacter of foldedCharacters) {
        normalizedCharacters.push(foldedCharacter);
        originalIndexes.push(originalIndex);
      }
    }
    originalIndex += originalCharacter.length;
  }
  return { normalizedText: normalizedCharacters.join(""), originalIndexes };
}

/** Normalizes a term from a pack, trimmed, for building the automaton. */
export function normalizeTerm(term: string): string {
  return normalizeWithOffsets(term).normalizedText.trim();
}
