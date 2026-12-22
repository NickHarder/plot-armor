/**
 * Normalization before matching (docs/ARCHITECTURE.md, data flow step 8): lowercase, NFKD with
 * combining marks removed, letters NFKD leaves whole (æ, ø, ß) spelled out, curly quotes and dashes
 * folded, invisible line-break marks dropped, runs of whitespace folded to one space.
 * Each normalized code unit keeps the index of the original character it came from, so a rule
 * that needs the original text (the casing of a trigger) can read it back.
 */

/** Normalized text, with the original index of each of its code units. */
export interface NormalizedText {
  readonly normalizedText: string;
  readonly originalIndexes: readonly number[];
}

const combiningMarkPattern = /\p{M}/gu;
const whitespacePattern = /\s/u;
const singleQuoteVariants = new Set(["‘", "’", "‚", "‛", "′", "`"]);
const doubleQuoteVariants = new Set(["“", "”", "„", "‟", "″", "«", "»"]);
const dashVariants = new Set(["‐", "‑", "‒", "–", "—", "―", "−"]);
/** Characters a reader never sees: a soft hyphen, zero-width spaces and joiners. */
const invisibleCharacters = new Set(["\u00ad", "\u200b", "\u200c", "\u200d", "\u2060", "\ufeff"]);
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

/**
 * Returns whether a character outside ASCII becomes punctuation or a space, and so ends a word: the
 * typographic marks and no-break space that most English pages hold.
 */
export function isFoldedToPunctuation(characterCode: number): boolean {
  return (
    (characterCode >= 0x2010 && characterCode <= 0x2026) || // dashes, quotes, bullets, the ellipsis
    characterCode === 0xa0 || // a no-break space
    characterCode === 0xb7 // a middle dot
  );
}

/** Returns one original character folded the way the matcher compares it. */
function foldCharacter(originalCharacter: string): string {
  if (singleQuoteVariants.has(originalCharacter)) return "'";
  if (doubleQuoteVariants.has(originalCharacter)) return '"';
  if (dashVariants.has(originalCharacter)) return "-";
  if (invisibleCharacters.has(originalCharacter)) return "";
  if (whitespacePattern.test(originalCharacter)) return " ";
  const unspelledFold = unspelledLetterFolds.get(originalCharacter);
  if (unspelledFold !== undefined) return unspelledFold;
  return originalCharacter.normalize("NFKD").replace(combiningMarkPattern, "").toLowerCase();
}

/**
 * Returns an ASCII character folded the way foldCharacter would, without its lookups: the common
 * case, measured as the scanner's largest cost on heavy pages (PF-01).
 */
function foldAsciiCode(characterCode: number): string {
  if (characterCode === 32 || (characterCode >= 9 && characterCode <= 13)) return " ";
  if (characterCode >= 65 && characterCode <= 90) return String.fromCharCode(characterCode + 32);
  if (characterCode === 96) return "'";
  return String.fromCharCode(characterCode);
}

/**
 * Normalizes text, recording where each normalized character came from only when asked: the
 * offsets are needed for the rare trigger that must be read in its original casing.
 */
function normalize(originalText: string, recordsOffsets: boolean): NormalizedText {
  let normalizedText = "";
  const originalIndexes: number[] = [];
  let previousCharacter = ""; // the last normalized character, to fold runs of spaces
  let originalIndex = 0; // advances by each character's length in UTF-16 code units
  while (originalIndex < originalText.length) {
    const characterCode = originalText.charCodeAt(originalIndex);
    let foldedCharacters: string; // what this original character becomes
    let originalLength = 1; // two for a character outside the Basic Multilingual Plane
    if (characterCode < 128) {
      foldedCharacters = foldAsciiCode(characterCode);
    } else {
      const codePoint = originalText.codePointAt(originalIndex) ?? characterCode;
      const originalCharacter = String.fromCodePoint(codePoint);
      originalLength = originalCharacter.length;
      foldedCharacters = foldCharacter(originalCharacter);
    }
    const isRepeatedSpace = foldedCharacters === " " && previousCharacter === " ";
    if (!isRepeatedSpace) {
      for (const foldedCharacter of foldedCharacters) {
        normalizedText += foldedCharacter;
        if (recordsOffsets) {
          for (let unit = 0; unit < foldedCharacter.length; unit += 1) {
            originalIndexes.push(originalIndex);
          }
        }
        previousCharacter = foldedCharacter;
      }
    }
    originalIndex += originalLength;
  }
  return { normalizedText, originalIndexes };
}

/** Normalizes text and records where each normalized character came from. */
export function normalizeWithOffsets(originalText: string): NormalizedText {
  return normalize(originalText, true);
}

const nonAsciiPattern = /[\u0080-\uffff]/;
const asciiWhitespaceRunPattern = /[\t\n\v\f\r ]+/g;

/**
 * Normalizes text without recording offsets: what a scan needs until it finds a hit. ASCII text,
 * the usual case, goes through the browser's own string functions, with the same result.
 */
export function normalizeText(originalText: string): string {
  if (nonAsciiPattern.test(originalText)) return normalize(originalText, false).normalizedText;
  return originalText.replace(asciiWhitespaceRunPattern, " ").toLowerCase().replaceAll("`", "'");
}

const joinedWordsPattern = /(?<=[\p{L}\p{N}])[-_](?=[\p{L}\p{N}])/gu;

/**
 * Writes a hyphen or underscore between two words as a space, in normalized text of the same
 * length: "red-wedding" and "red_wedding" are the phrase "red wedding", and "spider man" is
 * "Spider-Man". A dash with spaces around it stays one.
 */
export function foldJoinedWords(normalizedText: string): string {
  if (!normalizedText.includes("-") && !normalizedText.includes("_")) return normalizedText;
  return normalizedText.replace(joinedWordsPattern, " ");
}

/** Normalizes a term from a pack, trimmed, for building the automaton. */
export function normalizeTerm(term: string): string {
  return normalizeText(term).trim();
}
