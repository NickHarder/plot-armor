/**
 * The pack linters (the brief's "bad faith"; docs/audit/data-quality.md, DQ-06). Character names
 * are full of common words, so a common English word is never a strong term, and a one-word
 * trigger that is a common word ("GoT" is "got") must need context. A term that is a sentence
 * spoils by itself, so a strong or weak term has at most four words and none of the spoiler
 * phrases. A term holding a slur, a link or markup is refused wherever it is. A new version of a
 * pack may not lose more than a fifth of the last good version's strong terms. One module, used by
 * the build and by the pipeline before anything is signed.
 */
import { normalizeTerm } from "../matcher/normalize.ts";
import type { Pack } from "./pack.ts";

/** The word lists the linters read: packs/common-english-words.txt and packs/slur-words.txt. */
export interface PackWordLists {
  readonly commonWords: ReadonlySet<string>;
  readonly slurWords: ReadonlySet<string>;
}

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

/** Returns the terms that hold a slur from the list as whole words. */
export function findSlurTerms(terms: readonly string[], slurWords: ReadonlySet<string>): string[] {
  return terms.filter((term) => [...slurWords].some((slur) => holdsPhrase(term, slur)));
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
  const slurProblems = findSlurTerms(everyTerm, wordLists.slurWords).map(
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
