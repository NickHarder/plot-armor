/**
 * The pack linters (the brief's "bad faith"; docs/audit/data-quality.md, DQ-06). Character names
 * are full of common words, so a common English word is never a strong term, and a one-word
 * trigger that is a common word ("GoT" is "got") must need context. A term that is a sentence
 * spoils by itself, so a strong or weak term has at most four words and none of the spoiler
 * phrases. A term holding a slur, a link or markup is refused wherever it is. A new version of a
 * pack may not lose more than a fifth of the last good version's strong terms. One module, used by
 * the build, by the pipeline before anything is signed, and by the popup before a pack file is
 * imported. The slur list is read only as salted SHA-256 hashes (RL-04), so the extension ships no
 * slur in plain text: a term's runs of up to three words are hashed and looked up.
 */
import { normalizeTerm } from "../matcher/normalize.ts";
import type { Pack } from "./pack.ts";
import { sha256Hex } from "./sha256.ts";

/** The word lists the linters read: packs/common-english-words.txt, and packs/slur-words.txt hashed. */
export interface PackWordLists {
  readonly commonWords: ReadonlySet<string>;
  /** slurHashOf each entry of the slur list. */
  readonly slurHashes: ReadonlySet<string>;
}

/** The most words a slur list entry may have; each run of a term up to this length is looked up. */
export const longestSlurPhraseWordCount = 3;

/** Prefixed to a phrase before hashing, so the hashes match no published table of plain hashes. */
const slurHashSalt = "spoiler-guard-slur-filter:";

/** The most words a strong or weak term may have; a longer one reads as a sentence. */
export const longestTermWordCount = 4;

/** The largest share of a pack's strong terms a new version may drop. */
export const maxTermLossShare = 0.2;

/** Words and phrases that tell what happens, from the brief's list and its obvious kin. */
const spoilerPhrases: readonly string[] = [
  "dies",
  "died",
  "dead",
  "death",
  "kill",
  "kills",
  "killed",
  "murder",
  "murders",
  "murdered",
  "betrays",
  "betrayed",
  "survives",
  "pregnant",
  "ending",
  "the end",
  "is the father",
  "turns out",
  "revealed",
];

const linkOrMarkupPattern = /https?:|www\.|:\/\/|javascript:|[{}[\]\\]|\p{Cc}/iu;

/** Reads a word list: one lowercase word or phrase a line, lines starting with # are comments. */
export function parseCommonWordList(listText: string): ReadonlySet<string> {
  const words = listText
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line.length > 0 && !line.startsWith("#"));
  return new Set(words);
}

/** Returns the hash a slur list entry, or a run of a term's words, is looked up by. */
export function slurHashOf(phrase: string): string {
  return sha256Hex(`${slurHashSalt}${phrase}`);
}

/** Reads a hash list: one 64-digit hex hash a line; other lines are ignored. */
export function parseSlurHashList(listText: string): ReadonlySet<string> {
  const hashes = listText
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => /^[0-9a-f]{64}$/.test(line));
  return new Set(hashes);
}

/** Returns a term's normalized words, without a leading hashtag sign. */
function wordsOf(term: string): string[] {
  return normalizeTerm(term)
    .replace(/^#/, "")
    .split(/[^\p{L}\p{N}']+/u)
    .filter((word) => word.length > 0);
}

/** Returns whether a term, normalized, is one word that the common-word list holds. */
function isSingleCommonWord(term: string, commonWords: ReadonlySet<string>): boolean {
  const normalizedTerm = normalizeTerm(term).replace(/^#/, "");
  return !/[\s-]/.test(normalizedTerm) && commonWords.has(normalizedTerm);
}

/** Returns whether a term holds a phrase as whole words. */
function holdsPhrase(term: string, phrase: string): boolean {
  return ` ${wordsOf(term).join(" ")} `.includes(` ${phrase} `);
}

/** Returns the strong terms that are a single common word, which the linter refuses. */
export function findCommonWordStrongTerms(
  strongTerms: readonly string[],
  commonWords: ReadonlySet<string>,
): string[] {
  return strongTerms.filter((term) => isSingleCommonWord(term, commonWords));
}

/** Returns the terms that read as a spoiler: longer than four words or holding a spoiler phrase. */
export function findSpoilerPhraseTerms(terms: readonly string[]): string[] {
  return terms.filter(
    (term) =>
      wordsOf(term).length > longestTermWordCount ||
      spoilerPhrases.some((phrase) => holdsPhrase(term, phrase)),
  );
}

/** Returns whether any run of up to three of a term's words hashes to a listed slur. */
function holdsListedSlur(term: string, slurHashes: ReadonlySet<string>): boolean {
  const words = wordsOf(term);
  return words.some((_word, startIndex) =>
    Array.from({ length: longestSlurPhraseWordCount }, (_unused, extraWords) =>
      words.slice(startIndex, startIndex + extraWords + 1),
    ).some(
      (run, runIndex) => run.length === runIndex + 1 && slurHashes.has(slurHashOf(run.join(" "))),
    ),
  );
}

/** Returns the terms that hold a slur from the hashed list as whole words. */
export function findSlurTerms(terms: readonly string[], slurHashes: ReadonlySet<string>): string[] {
  return terms.filter((term) => holdsListedSlur(term, slurHashes));
}

/** Returns the terms that hold a link, markup characters or control characters. */
export function findLinkOrMarkupTerms(terms: readonly string[]): string[] {
  return terms.filter((term) => linkOrMarkupPattern.test(term));
}

/** Returns a problem when a new version of a pack drops too many of the last good one's strong terms. */
export function findTermLoss(lastGoodPack: Pack, newPack: Pack): string[] {
  if (lastGoodPack.id !== newPack.id || lastGoodPack.strong.length === 0) return [];
  const keptTerms = new Set(newPack.strong);
  const lostTerms = lastGoodPack.strong.filter((term) => !keptTerms.has(term));
  return lostTerms.length / lastGoodPack.strong.length > maxTermLossShare
    ? [
        `${newPack.id}: drops ${lostTerms.length} of the last good pack's ${lastGoodPack.strong.length} strong terms`,
      ]
    : [];
}

/** Returns every problem the linters find in a pack, each as a sentence; none means it passes. */
export function lintPack(pack: Pack, wordLists: PackWordLists): string[] {
  const everyTerm = [
    pack.title,
    ...pack.aliases,
    ...pack.triggers,
    ...pack.strong,
    ...pack.weak,
    ...pack.excludePhrases,
  ];
  const commonStrongTermProblems = findCommonWordStrongTerms(
    pack.strong,
    wordLists.commonWords,
  ).map(
    (term) =>
      `${pack.id}: the strong term "${term}" is a common English word; make it weak or a full name`,
  );
  const commonTriggerProblems = pack.triggers
    .filter(
      (trigger) =>
        isSingleCommonWord(trigger, wordLists.commonWords) &&
        !pack.requireContextFor.includes(trigger),
    )
    .map(
      (trigger) =>
        `${pack.id}: the trigger "${trigger}" is a common English word; list it in require_context_for`,
    );
  const spoilerProblems = findSpoilerPhraseTerms([...pack.strong, ...pack.weak]).map(
    (term) =>
      `${pack.id}: the term "${term}" reads as a spoiler (over four words or a spoiler phrase)`,
  );
  const slurProblems = findSlurTerms(everyTerm, wordLists.slurHashes).map(
    (term) => `${pack.id}: a term holds a slur (${term.length} characters)`,
  );
  const linkProblems = findLinkOrMarkupTerms(everyTerm).map(
    (term) => `${pack.id}: the term "${term}" holds a link or markup`,
  );
  return [
    ...commonStrongTermProblems,
    ...commonTriggerProblems,
    ...spoilerProblems,
    ...slurProblems,
    ...linkProblems,
  ];
}
