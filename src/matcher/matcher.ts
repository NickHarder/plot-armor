/**
 * The matcher: one word index over the active term set, and the pack rules applied to its hits
 * (docs/ARCHITECTURE.md, data flow steps 8 to 10). A strong term or a trigger matches alone, as a
 * whole word or phrase. A trigger that is also an ordinary word ("got") matches only as a hashtag,
 * in the exact casing the pack lists, or beside another term of the same pack. An exclude phrase
 * ("got it") cancels any match inside it. A weak term matches only beside an accepted strong term
 * or trigger of the same pack in the same text. A hidden team's score pack matches only in a text
 * that reads as a result (src/matcher/scores.ts).
 */
import type { ActivePackTerms, ActiveTermSet } from "../packs/active-term-set.ts";
import { normalizeText, normalizeWithOffsets } from "./normalize.ts";
import { holdsScore } from "./scores.ts";
import { createTagReader } from "./tags.ts";
import { buildWordIndex, type TextScreen, wordCodesOf } from "./word-index.ts";

/** One match: the term as the pack writes it, and the pack it belongs to. */
export interface TermMatch {
  readonly term: string;
  readonly packId: string;
}

/** A built matcher for one active term set. */
export interface Matcher {
  /** Every match of a text, the strong terms and triggers first, then the weak terms beside them. */
  findMatches(text: string): TermMatch[];
  /** The first of them, which is never a weak term: all a page scan needs. */
  findFirstMatch(text: string): TermMatch | undefined;
  /** Starts a quick look over a page's texts; undefined when each has to be read in full. */
  createScreen(): TextScreen | undefined;
}

/** What a term of the index stands for. */
interface PatternMeaning {
  readonly displayTerm: string;
  readonly packId: string;
  readonly role: "matching" | "weak" | "exclude";
  readonly requiresContext: boolean;
  /** Set for a score pack's team: it counts only in a text that reads as a result. */
  readonly scoresOnly?: boolean;
}

/** A whole-word hit, with the meaning of its pattern. */
interface BoundedHit {
  readonly meaning: PatternMeaning;
  readonly startIndex: number;
  readonly endIndex: number;
}

/** Finds the whole-word hits of a list of terms in a normalized text. */
interface TermFinder {
  /** Returns false only when a text, as written, holds no term that can match by itself. */
  mayMatch(originalText: string): boolean;
  createScreen(): TextScreen | undefined;
  hitsIn(normalizedText: string): BoundedHit[];
}

/** One list of one pack, whose terms share a role. */
interface TermSection {
  readonly packTerms: ActivePackTerms;
  readonly terms: readonly string[];
  readonly role: PatternMeaning["role"];
  readonly isTriggers: boolean;
}

/** Builds the finder of every term of the given lists. */
function buildTermFinder(sections: readonly TermSection[], wordCodes?: string): TermFinder {
  // What a term stands for is worked out only when it is hit: a page holds a few of thousands.
  const terms = sections.flatMap((section) => section.terms);
  const sectionIndexes = sections.flatMap((section, index) => section.terms.map(() => index));
  const wordIndex = buildWordIndex(
    terms,
    (patternIndex) => sections[sectionIndexes[patternIndex] ?? 0]?.role === "matching",
    wordCodes,
  );

  /** Returns what a term stands for. */
  function meaningOf(patternIndex: number): PatternMeaning | undefined {
    const section = sections[sectionIndexes[patternIndex] ?? 0];
    const displayTerm = terms[patternIndex];
    if (section === undefined || displayTerm === undefined) return undefined;
    const { packTerms, role, isTriggers } = section;
    return {
      displayTerm,
      packId: packTerms.packId,
      role,
      requiresContext: isTriggers && packTerms.requireContextFor.includes(displayTerm),
      scoresOnly: isTriggers && packTerms.scoresOnly === true,
    };
  }

  return {
    mayMatch: wordIndex.mayMatch,
    createScreen: wordIndex.createScreen,
    hitsIn: (normalizedText) =>
      wordIndex.search(normalizedText).flatMap((hit) => {
        const meaning = meaningOf(hit.patternIndex);
        return meaning === undefined
          ? []
          : [{ meaning, startIndex: hit.startIndex, endIndex: hit.endIndex }];
      }),
  };
}

/** Returns the lists of an active term set that a page scan needs, in the order of its codes. */
function scannedSectionsOf(packs: readonly ActivePackTerms[]): TermSection[] {
  return packs.flatMap((packTerms) => [
    { packTerms, terms: packTerms.triggers, role: "matching", isTriggers: true },
    { packTerms, terms: packTerms.strong, role: "matching", isTriggers: false },
    { packTerms, terms: packTerms.excludePhrases, role: "exclude", isTriggers: false },
  ]);
}

/** Returns an active term set with the codes that let every page build its matcher quickly. */
export function withWordCodes(activeTermSet: ActiveTermSet): ActiveTermSet {
  const scannedTerms = scannedSectionsOf(activeTermSet.packs).flatMap((section) => section.terms);
  return { ...activeTermSet, wordCodes: wordCodesOf(scannedTerms) };
}

/** Builds the matcher for an active term set. */
export function buildMatcher(activeTermSet: ActiveTermSet): Matcher {
  const termFinder = buildTermFinder(
    scannedSectionsOf(activeTermSet.packs),
    activeTermSet.wordCodes,
  );
  let readTags: ((text: string) => string) | undefined; // made for the first text with a tag
  /** Returns a text with the words its hashtags and handles run together written out after it. */
  const withTagWords = (text: string): string => {
    if (!text.includes("#") && !text.includes("@")) return text;
    readTags ??= createTagReader(activeTermSet.packs);
    return text + readTags(text);
  };
  // The weak terms, as many as the strong, are built only when every match is asked for: the scan
  // of a page asks for the first, which is never weak.
  let weakTermFinder: TermFinder | undefined;
  const weakTermFinderOf = (): TermFinder => {
    weakTermFinder ??= buildTermFinder(
      activeTermSet.packs.map((packTerms) => ({
        packTerms,
        terms: packTerms.weak,
        role: "weak",
        isTriggers: false,
      })),
    );
    return weakTermFinder;
  };

  /** Returns a text's matches, first to last; the weak terms only when they are asked for. */
  function matchesOf(pageText: string, includesWeak: boolean): TermMatch[] {
    if (!termFinder.mayMatch(pageText)) return []; // most blocks: nothing more to read
    const originalText = withTagWords(pageText);
    const normalizedText = normalizeText(originalText);
    const boundedHits = termFinder.hitsIn(normalizedText);
    if (boundedHits.length === 0) return [];
    const excludeHits = boundedHits.filter((hit) => hit.meaning.role === "exclude");
    const isExcluded = (hit: BoundedHit): boolean =>
      excludeHits.some(
        (excludeHit) =>
          excludeHit.meaning.packId === hit.meaning.packId &&
          excludeHit.startIndex <= hit.startIndex &&
          hit.endIndex <= excludeHit.endIndex,
      );
    let textHoldsScore: boolean | undefined; // read once, and only when a score pack's team is hit
    const readsAsResult = (): boolean => {
      textHoldsScore ??= holdsScore(pageText);
      return textHoldsScore;
    };
    const matchingHits = boundedHits.filter(
      (hit) =>
        hit.meaning.role === "matching" &&
        !isExcluded(hit) &&
        (hit.meaning.scoresOnly !== true || readsAsResult()),
    );
    const packIdsWithUnambiguousHits = new Set(
      matchingHits.filter((hit) => !hit.meaning.requiresContext).map((hit) => hit.meaning.packId),
    );
    // Offsets into the original text, read only when a trigger needs its original casing checked.
    const originalIndexes = matchingHits.some((hit) => hit.meaning.requiresContext)
      ? normalizeWithOffsets(originalText).originalIndexes
      : [];
    const acceptedHits = matchingHits.filter((hit) => {
      if (!hit.meaning.requiresContext) return true;
      if (/^[\p{L}\p{N}]/u.test(normalizedText.slice(hit.endIndex))) return false; // a plural: "gots"
      const isHashtag = normalizedText[hit.startIndex - 1] === "#";
      const originalStart = originalIndexes[hit.startIndex] ?? 0;
      const originalEnd = (originalIndexes[hit.endIndex - 1] ?? 0) + 1;
      const hasListedCasing =
        originalText.slice(originalStart, originalEnd) === hit.meaning.displayTerm;
      return isHashtag || hasListedCasing || packIdsWithUnambiguousHits.has(hit.meaning.packId);
    });
    const packIdsWithAcceptedHits = new Set(acceptedHits.map((hit) => hit.meaning.packId));
    const acceptedWeakHits =
      includesWeak && acceptedHits.length > 0
        ? weakTermFinderOf()
            .hitsIn(normalizedText)
            .filter((hit) => !isExcluded(hit) && packIdsWithAcceptedHits.has(hit.meaning.packId))
        : [];
    const uniqueMatches = new Map<string, TermMatch>();
    for (const acceptedHit of [...acceptedHits, ...acceptedWeakHits]) {
      const matchKey = `${acceptedHit.meaning.packId}\u0000${acceptedHit.meaning.displayTerm}`;
      uniqueMatches.set(matchKey, {
        term: acceptedHit.meaning.displayTerm,
        packId: acceptedHit.meaning.packId,
      });
    }
    return [...uniqueMatches.values()];
  }

  return {
    findMatches: (originalText) => matchesOf(originalText, true),
    findFirstMatch: (originalText) => matchesOf(originalText, false)[0],
    createScreen: termFinder.createScreen,
  };
}
