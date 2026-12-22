/**
 * The index that finds every active term in a text (docs/ARCHITECTURE.md, data flow step 8). A term
 * counts only as a whole word or phrase, so it can stand only where its own longest word does. Each
 * term is filed under a hash of that word, its key word; a text is read once, word by word, and only
 * a key word has its terms compared. The longest word is the rarest: filed under their first, every
 * term that starts with "the" would have most texts read twice.
 *
 * This runs on every page load, in code the engine has not optimized yet, so the cost that counts is
 * the build and the texts that hold nothing (PF-01, PERF-05). The build only hashes
 * each term's words: a term is normalized when a word first asks for it. A text that holds no
 * one-word strong term or trigger, nor the first two words of a longer one, is passed over as
 * written, before it is normalized. This replaced an
 * Aho-Corasick automaton, whose build made a state for every letter of every term.
 */
import { isFoldedToPunctuation, normalizeTerm } from "./normalize.ts";

/** One whole-word occurrence of a pattern, in UTF-16 code units of the normalized text. */
export interface PatternHit {
  readonly patternIndex: number;
  readonly startIndex: number;
  readonly endIndex: number;
}

/** A built index over a list of terms. */
export interface WordIndex {
  /**
   * Returns false only when a text, as the page wrote it, holds none of the deciding patterns. It
   * may return true for a text that holds none.
   */
  mayMatch(originalText: string): boolean;
  /** Returns every whole-word occurrence, by where it ends, the longest first. */
  search(normalizedText: string): PatternHit[];
}

/** A term as it is compared: normalized, with where its key word starts. */
interface PreparedPattern {
  readonly text: string;
  readonly keyWordStart: number;
}

const letterOrNumberPattern = /[\p{L}\p{N}]/u;
const bucketCount = 65_536;
/** The bits of each set below: many more than terms, so a chance hit is rare. */
const hashSetBits = 1 << 20;

/** Each ASCII character's lowercase code when it belongs to a word, or 0 when it ends one. */
const asciiWordCodes = new Uint8Array(128);
for (let characterCode = 0; characterCode < 128; characterCode += 1) {
  const isUppercase = characterCode >= 65 && characterCode <= 90;
  const isLowercase = characterCode >= 97 && characterCode <= 122;
  const isDigit = characterCode >= 48 && characterCode <= 57;
  if (isUppercase) asciiWordCodes[characterCode] = characterCode + 32;
  else if (isLowercase || isDigit) asciiWordCodes[characterCode] = characterCode;
}

/** Returns whether the character that holds a code unit is a letter or a number. */
function isWordAt(text: string, codeUnitIndex: number): boolean {
  if (codeUnitIndex < 0 || codeUnitIndex >= text.length) return false;
  const codeUnit = text.charCodeAt(codeUnitIndex);
  if (codeUnit < 128) return asciiWordCodes[codeUnit] !== 0;
  const isSecondHalf = codeUnit >= 0xdc00 && codeUnit <= 0xdfff;
  const codePoint = text.codePointAt(isSecondHalf ? codeUnitIndex - 1 : codeUnitIndex);
  return codePoint !== undefined && letterOrNumberPattern.test(String.fromCodePoint(codePoint));
}

/** Adds one code unit to a word's hash. */
function addToHash(wordHash: number, codeUnit: number): number {
  return (Math.imul(wordHash ^ codeUnit, 0x01000193) + 1) | 0;
}

/** Returns the bucket of a finished word's hash. */
function bucketOf(wordHash: number): number {
  return (wordHash ^ (wordHash >>> 16)) & (bucketCount - 1);
}

/** Returns the hash of two words that follow each other. */
function pairHashOf(firstWordHash: number, secondWordHash: number): number {
  return (Math.imul(firstWordHash, 0x9e3779b1) ^ secondWordHash) | 0;
}

/** Mixes all of a hash into all of its bits. */
function mixed(hash: number): number {
  const halfMixed = Math.imul(hash ^ (hash >>> 15), 0x2c1b3c6d);
  return halfMixed ^ (halfMixed >>> 13);
}

/**
 * Adds a hash to a set, as two bits: with one, a common word that landed on a term's bit by chance
 * would have most texts read twice.
 */
function addToSet(hashSet: Int32Array, hash: number): void {
  const mixedHash = mixed(hash);
  for (const bit of [mixedHash & (hashSetBits - 1), mixedHash >>> 12]) {
    hashSet[bit >>> 5] = (hashSet[bit >>> 5] ?? 0) | (1 << (bit & 31));
  }
}

/** Returns whether a set may hold a hash. */
function mayHold(hashSet: Int32Array, hash: number): boolean {
  const mixedHash = mixed(hash);
  const firstBit = mixedHash & (hashSetBits - 1);
  if ((((hashSet[firstBit >>> 5] ?? 0) >>> (firstBit & 31)) & 1) === 0) return false;
  const secondBit = mixedHash >>> 12;
  return (((hashSet[secondBit >>> 5] ?? 0) >>> (secondBit & 31)) & 1) === 1;
}

/** What the index files a term by. */
interface TermWords {
  /** The bucket of its key word, the longest, the first of equals. */
  readonly keyBucket: number;
  /** Where the key word starts, in the text these words were read from. */
  readonly keyWordStart: number;
  /** The hash of its one word, or of its first two. */
  readonly openingHash: number;
  readonly isOneWord: boolean;
}

/** Reads a term's words; undefined for a term without one, such as an emoji. */
function readTermWords(term: string): TermWords | undefined {
  let keyWordHash = 0;
  let keyWordStart = 0;
  let keyWordLength = 0;
  let firstWordHash = 0;
  let secondWordHash = 0;
  let wordCount = 0;
  let wordHash = 0; // the hash of the word being read
  let wordStart = -1; // where that word starts, or -1 between words
  for (let index = 0; index <= term.length; index += 1) {
    if (isWordAt(term, index)) {
      if (wordStart === -1) wordStart = index;
      const codeUnit = term.charCodeAt(index);
      wordHash = addToHash(wordHash, codeUnit < 128 ? (asciiWordCodes[codeUnit] ?? 0) : codeUnit);
      continue;
    }
    if (wordStart === -1) continue;
    wordCount += 1;
    if (wordCount === 1) firstWordHash = wordHash;
    if (wordCount === 2) secondWordHash = wordHash;
    if (index - wordStart > keyWordLength) {
      keyWordHash = wordHash;
      keyWordStart = wordStart;
      keyWordLength = index - wordStart;
    }
    wordStart = -1;
    wordHash = 0;
  }
  if (wordCount === 0) return undefined;
  const isOneWord = wordCount === 1;
  return {
    keyBucket: bucketOf(keyWordHash),
    keyWordStart,
    openingHash: isOneWord ? firstWordHash : pairHashOf(firstWordHash, secondWordHash),
    isOneWord,
  };
}

const nonAsciiPattern = /[\u0080-\uffff]/;

/** Reads the words of a term as its pack writes it; plain ASCII needs no normalizing for that. */
function wordsOfTerm(term: string): TermWords | undefined {
  return readTermWords(nonAsciiPattern.test(term) ? normalizeTerm(term) : term);
}

/**
 * Builds the index over terms as their packs write them. A deciding term can match by itself; the
 * others count only beside one, so they give no reason to read a text.
 */
export function buildWordIndex(
  terms: readonly string[],
  isDeciding: (patternIndex: number) => boolean,
): WordIndex {
  // Linked lists of patterns by key word, holding each pattern's index plus one; 0 is the end.
  const firstPatternOfBucket = new Int32Array(bucketCount);
  const nextPatternInBucket = new Int32Array(terms.length);
  // What a text must hold for a deciding term: its one word, or its first two in a row.
  const decidingWords = new Int32Array(hashSetBits / 32);
  const decidingPairs = new Int32Array(hashSetBits / 32);
  const wordlessPatterns: number[] = []; // terms with no letter or number, such as an emoji
  for (let patternIndex = 0; patternIndex < terms.length; patternIndex += 1) {
    const termWords = wordsOfTerm(terms[patternIndex] ?? "");
    if (termWords === undefined) {
      wordlessPatterns.push(patternIndex);
      continue;
    }
    nextPatternInBucket[patternIndex] = firstPatternOfBucket[termWords.keyBucket] ?? 0;
    firstPatternOfBucket[termWords.keyBucket] = patternIndex + 1;
    if (isDeciding(patternIndex)) {
      addToSet(termWords.isOneWord ? decidingWords : decidingPairs, termWords.openingHash);
    }
  }
  const hasDecidingWordless = wordlessPatterns.some(isDeciding);
  const preparedPatterns: (PreparedPattern | undefined)[] = new Array(terms.length);

  /** Returns a term ready to compare, normalizing it the first time. */
  function preparedPatternOf(patternIndex: number): PreparedPattern {
    const known = preparedPatterns[patternIndex];
    if (known !== undefined) return known;
    const text = normalizeTerm(terms[patternIndex] ?? "");
    const prepared = { text, keyWordStart: readTermWords(text)?.keyWordStart ?? 0 };
    preparedPatterns[patternIndex] = prepared;
    return prepared;
  }

  /** Adds a hit when a pattern stands at a place as a whole word or phrase. */
  function addHitAt(
    normalizedText: string,
    patternIndex: number,
    patternText: string,
    startIndex: number,
    hits: PatternHit[],
  ): void {
    if (startIndex < 0 || !normalizedText.startsWith(patternText, startIndex)) return;
    const endIndex = startIndex + patternText.length;
    if (isWordAt(normalizedText, startIndex - 1) || isWordAt(normalizedText, endIndex)) return;
    hits.push({ patternIndex, startIndex, endIndex });
  }

  /** Returns whether a word decides, by itself or after the word before it. */
  function isDecidingAfter(previousWordHash: number, wordHash: number): boolean {
    return (
      mayHold(decidingWords, wordHash) ||
      mayHold(decidingPairs, pairHashOf(previousWordHash, wordHash))
    );
  }

  return {
    mayMatch(originalText: string): boolean {
      if (hasDecidingWordless) return true;
      let previousWordHash = 0;
      let wordHash = 0; // the hash of the word being read
      let isInWord = false;
      for (let index = 0; index <= originalText.length; index += 1) {
        const codeUnit = index < originalText.length ? originalText.charCodeAt(index) : 0;
        if (codeUnit >= 128 && !isFoldedToPunctuation(codeUnit)) return true; // read in full
        const wordCode = codeUnit < 128 ? (asciiWordCodes[codeUnit] ?? 0) : 0;
        if (wordCode !== 0) {
          isInWord = true;
          wordHash = addToHash(wordHash, wordCode);
        } else if (isInWord) {
          if (isDecidingAfter(previousWordHash, wordHash)) return true;
          isInWord = false;
          previousWordHash = wordHash;
          wordHash = 0;
        }
      }
      return false;
    },

    search(normalizedText: string): PatternHit[] {
      const hits: PatternHit[] = [];
      let wordHash = 0; // the hash of the word being read
      let wordStart = -1; // where that word starts, or -1 between words
      for (let index = 0; index <= normalizedText.length; index += 1) {
        if (isWordAt(normalizedText, index)) {
          if (wordStart === -1) wordStart = index;
          wordHash = addToHash(wordHash, normalizedText.charCodeAt(index));
          continue;
        }
        if (wordStart === -1) continue;
        for (
          let link = firstPatternOfBucket[bucketOf(wordHash)] ?? 0;
          link !== 0;
          link = nextPatternInBucket[link - 1] ?? 0
        ) {
          const { text, keyWordStart } = preparedPatternOf(link - 1);
          addHitAt(normalizedText, link - 1, text, wordStart - keyWordStart, hits);
        }
        wordStart = -1;
        wordHash = 0;
      }
      for (const patternIndex of wordlessPatterns) {
        const { text } = preparedPatternOf(patternIndex);
        if (text === "") continue;
        for (
          let startIndex = normalizedText.indexOf(text);
          startIndex !== -1;
          startIndex = normalizedText.indexOf(text, startIndex + 1)
        ) {
          addHitAt(normalizedText, patternIndex, text, startIndex, hits);
        }
      }
      return hits.sort(
        (left, right) =>
          left.endIndex - right.endIndex ||
          left.startIndex - right.startIndex ||
          left.patternIndex - right.patternIndex,
      );
    },
  };
}
