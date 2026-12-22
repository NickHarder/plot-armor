/**
 * The index that finds every active term in a text (docs/ARCHITECTURE.md, data flow step 8). A term
 * counts only as a whole word or phrase, so it can stand only where its own longest word does. Each
 * term is filed under a hash of that word, its key word; a text is read once, word by word, and only
 * a key word has its terms compared. The longest word is the rarest: filed under their first, every
 * term that starts with "the" would have most texts read twice.
 *
 * This runs on every page load, in code the engine has not optimized yet, so the cost that counts is
 * the build and the texts that hold nothing (PF-01, PERF-05). The build only files
 * each term by codes the service worker made of its words (wordCodesOf): a term is normalized when a
 * word first asks for it. A text that holds no
 * one-word strong term or trigger, nor the first two words of a longer one, is passed over as
 * written, before it is normalized. This replaced an
 * Aho-Corasick automaton, whose build made a state for every letter of every term.
 */
import { foldJoinedWords, isFoldedToPunctuation, normalizeTerm } from "./normalize.ts";

/** One whole-word occurrence of a pattern, in UTF-16 code units of the normalized text. */
export interface PatternHit {
  readonly patternIndex: number;
  readonly startIndex: number;
  readonly endIndex: number;
}

/**
 * What a text screen found in the next text: nothing, a word or pair that opens a deciding pattern,
 * or one that began in the text before.
 */
export type ScreenAnswer = "nothing" | "here" | "since-previous";

/** Reads the texts of a page one after the other, without joining them, and says which to read in full. */
export interface TextScreen {
  /** Reads the next text; a word cut between two texts goes on when the page joins them. */
  read(originalText: string, continuesWord: boolean): ScreenAnswer;
  /** Whether the last text ended inside a word. */
  endsInWord(): boolean;
}

/** A built index over a list of terms. */
export interface WordIndex {
  /** Starts a screen; undefined when a deciding pattern has no word, so no text can be passed over. */
  createScreen(): TextScreen | undefined;
  /**
   * Returns false only when a text, as the page wrote it, holds none of the deciding patterns. It
   * may return true for a text that holds none.
   */
  mayMatch(originalText: string): boolean;
  /**
   * Returns every whole-word occurrence, by where it ends, the longest first. A name also stands in
   * its plural ("Lannisters"); the hit then ends before the "s".
   */
  search(normalizedText: string): PatternHit[];
}

/** A term as it is compared: normalized, with where its key word starts. */
interface PreparedPattern {
  readonly text: string;
  readonly keyWordStart: number;
}

const letterOrNumberPattern = /[\p{L}\p{N}]/u;
const bucketCount = 1 << 15;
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

/** Returns the 29 bits kept of a hash that opens a term: a set is asked with them, too. */
function openingCodeOf(hash: number): number {
  return mixed(hash) & 0x1fffffff;
}

/**
 * Adds an opening code to a set, as two bits: with one, a common word that landed on a term's bit
 * by chance would have most texts read twice.
 */
function addToSet(hashSet: Int32Array, openingCode: number): void {
  const firstBit = openingCode & (hashSetBits - 1);
  const secondBit = openingCode >>> 9;
  hashSet[firstBit >>> 5] = (hashSet[firstBit >>> 5] ?? 0) | (1 << (firstBit & 31));
  hashSet[secondBit >>> 5] = (hashSet[secondBit >>> 5] ?? 0) | (1 << (secondBit & 31));
}

/** Returns whether a set may hold a hash. */
function mayHold(hashSet: Int32Array, hash: number): boolean {
  const openingCode = openingCodeOf(hash);
  const firstBit = openingCode & (hashSetBits - 1);
  if ((((hashSet[firstBit >>> 5] ?? 0) >>> (firstBit & 31)) & 1) === 0) return false;
  const secondBit = openingCode >>> 9;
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

const pluralLetterCode = 115; // "s"
/** The shortest term whose plural counts too: short ones are other words ("Got", "Elle"). */
const shortestPluralizedTerm = 5;

const nonAsciiPattern = /[\u0080-\uffff]/;

/** Reads the words of a term as its pack writes it; plain ASCII needs no normalizing for that. */
function wordsOfTerm(term: string): TermWords | undefined {
  return readTermWords(nonAsciiPattern.test(term) ? normalizeTerm(term) : term);
}

/** The first character of the codes: raised whenever a hash or their layout changes. */
const wordCodesVersion = "1";
/** Each term's codes: the bucket of its key word, then its opening code and whether it is one word. */
const codesPerTerm = 3;
/** Added to every 15-bit code, so that none is a control character or half of a pair. */
const codeOffset = 0x100;
const hashSignCode = 35;
const atSignCode = 64;
const wordlessCodes = " ".repeat(codesPerTerm); // a term with no letter or number, such as an emoji

/**
 * Returns what the index files terms by, as text: reading the terms' words is the slow part of the
 * build, so the service worker does it once and every page only reads the codes (PF-01).
 */
export function wordCodesOf(terms: readonly string[]): string {
  let codes = wordCodesVersion;
  for (const term of terms) {
    const termWords = wordsOfTerm(term);
    if (termWords === undefined) {
      codes += wordlessCodes;
      continue;
    }
    const openingCode = openingCodeOf(termWords.openingHash);
    codes += String.fromCharCode(
      codeOffset + termWords.keyBucket,
      codeOffset + (openingCode & 0x7fff),
      codeOffset + (((openingCode >>> 15) << 1) | (termWords.isOneWord ? 1 : 0)),
    );
  }
  return codes;
}

/** Returns whether codes are of this build and as many as the terms. */
function fitsTerms(wordCodes: string, termCount: number): boolean {
  return (
    wordCodes.startsWith(wordCodesVersion) &&
    wordCodes.length === wordCodesVersion.length + termCount * codesPerTerm
  );
}

/**
 * Builds the index over terms as their packs write them. A deciding term can match by itself; the
 * others count only beside one, so they give no reason to read a text. The terms' codes
 * (wordCodesOf) are worked out here when they were not made before, or by another version.
 */
export function buildWordIndex(
  terms: readonly string[],
  isDeciding: (patternIndex: number) => boolean,
  readyWordCodes = "",
): WordIndex {
  const wordCodes = fitsTerms(readyWordCodes, terms.length) ? readyWordCodes : wordCodesOf(terms);
  // Linked lists of patterns by key word, holding each pattern's index plus one; 0 is the end.
  const firstPatternOfBucket = new Int32Array(bucketCount);
  const nextPatternInBucket = new Int32Array(terms.length);
  // What a text must hold for a deciding term: its one word, or its first two in a row.
  const decidingWords = new Int32Array(hashSetBits / 32);
  const decidingPairs = new Int32Array(hashSetBits / 32);
  const wordlessPatterns: number[] = []; // terms with no letter or number, such as an emoji
  for (let patternIndex = 0; patternIndex < terms.length; patternIndex += 1) {
    const codesStart = wordCodesVersion.length + patternIndex * codesPerTerm;
    const keyBucket = wordCodes.charCodeAt(codesStart) - codeOffset;
    if (keyBucket < 0) {
      wordlessPatterns.push(patternIndex);
      continue;
    }
    nextPatternInBucket[patternIndex] = firstPatternOfBucket[keyBucket] ?? 0;
    firstPatternOfBucket[keyBucket] = patternIndex + 1;
    if (isDeciding(patternIndex)) {
      const lowCode = wordCodes.charCodeAt(codesStart + 1) - codeOffset;
      const highCode = wordCodes.charCodeAt(codesStart + 2) - codeOffset;
      addToSet(
        (highCode & 1) === 1 ? decidingWords : decidingPairs,
        ((highCode >>> 1) << 15) | lowCode,
      );
    }
  }
  const hasDecidingWordless = wordlessPatterns.some(isDeciding);
  const preparedPatterns: (PreparedPattern | undefined)[] = new Array(terms.length);

  /** Returns a term ready to compare, normalizing it the first time. */
  function preparedPatternOf(patternIndex: number): PreparedPattern {
    const known = preparedPatterns[patternIndex];
    if (known !== undefined) return known;
    const text = foldJoinedWords(normalizeTerm(terms[patternIndex] ?? ""));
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
    if (isWordAt(normalizedText, startIndex - 1)) return;
    const isPlural =
      patternText.length >= shortestPluralizedTerm &&
      normalizedText.charCodeAt(endIndex) === pluralLetterCode &&
      !isWordAt(normalizedText, endIndex + 1);
    if (!isPlural && isWordAt(normalizedText, endIndex)) return;
    hits.push({ patternIndex, startIndex, endIndex });
  }

  /** Returns whether a word decides, by itself or after the word before it. */
  function isDecidingAfter(previousWordHash: number, wordHash: number): boolean {
    return (
      mayHold(decidingWords, wordHash) ||
      mayHold(decidingPairs, pairHashOf(previousWordHash, wordHash))
    );
  }

  /** Starts reading texts one after the other for what opens a deciding pattern. */
  function createWordScreen(): TextScreen {
    let previousWordHash = 0;
    let wordHash = 0; // the hash of the word being read
    let shorterWordHash = 0; // the same without its last letter, for a plural
    let lastWordCode = 0;
    let isInWord = false;
    return {
      read(originalText: string, continuesWord: boolean): ScreenAnswer {
        let answer: ScreenAnswer = "nothing";
        if (isInWord && !continuesWord) {
          previousWordHash = wordHash;
          wordHash = 0;
          isInWord = false;
        }
        let endedWordCount = 0; // the first word may continue one, and follow one, of the text before
        for (let index = 0; index <= originalText.length; index += 1) {
          const codeUnit = index < originalText.length ? originalText.charCodeAt(index) : 0;
          if (codeUnit >= 128 && !isFoldedToPunctuation(codeUnit) && answer === "nothing") {
            answer = "here"; // read in full
          }
          const wordCode = codeUnit < 128 ? (asciiWordCodes[codeUnit] ?? 0) : 0;
          if (wordCode !== 0) {
            if (!isInWord && index > 0 && answer === "nothing") {
              const codeBefore = originalText.charCodeAt(index - 1);
              // A hashtag or a handle runs its words together: read in full.
              if (codeBefore === hashSignCode || codeBefore === atSignCode) answer = "here";
            }
            isInWord = true;
            shorterWordHash = wordHash;
            lastWordCode = wordCode;
            wordHash = addToHash(wordHash, wordCode);
          } else if (isInWord) {
            if (
              isDecidingAfter(previousWordHash, wordHash) ||
              (lastWordCode === pluralLetterCode &&
                isDecidingAfter(previousWordHash, shorterWordHash))
            ) {
              if (endedWordCount === 0) answer = "since-previous";
              else if (answer === "nothing") answer = "here";
            }
            endedWordCount += 1;
            if (index === originalText.length) break; // the next text may go on with this word
            isInWord = false;
            previousWordHash = wordHash;
            wordHash = 0;
          }
        }
        return answer;
      },
      endsInWord: () => isInWord,
    };
  }

  return {
    createScreen: () => (hasDecidingWordless ? undefined : createWordScreen()),

    mayMatch: (originalText) =>
      hasDecidingWordless || createWordScreen().read(originalText, false) !== "nothing",

    search(textToSearch: string): PatternHit[] {
      const normalizedText = foldJoinedWords(textToSearch);
      const hits: PatternHit[] = [];
      /** Compares the terms filed under a word that starts at a place. */
      const compareTermsOf = (bucket: number, wordStart: number): void => {
        for (
          let link = firstPatternOfBucket[bucket] ?? 0;
          link !== 0;
          link = nextPatternInBucket[link - 1] ?? 0
        ) {
          const { text, keyWordStart } = preparedPatternOf(link - 1);
          addHitAt(normalizedText, link - 1, text, wordStart - keyWordStart, hits);
        }
      };
      let wordHash = 0; // the hash of the word being read
      let shorterWordHash = 0; // the same without its last letter, for a plural
      let wordStart = -1; // where that word starts, or -1 between words
      for (let index = 0; index <= normalizedText.length; index += 1) {
        if (isWordAt(normalizedText, index)) {
          if (wordStart === -1) wordStart = index;
          shorterWordHash = wordHash;
          wordHash = addToHash(wordHash, normalizedText.charCodeAt(index));
          continue;
        }
        if (wordStart === -1) continue;
        compareTermsOf(bucketOf(wordHash), wordStart);
        if (
          normalizedText.charCodeAt(index - 1) === pluralLetterCode &&
          bucketOf(shorterWordHash) !== bucketOf(wordHash)
        ) {
          compareTermsOf(bucketOf(shorterWordHash), wordStart);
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
