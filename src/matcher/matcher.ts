/**
 * The matcher: one automaton over the active term set, and the pack rules applied to its hits
 * (docs/ARCHITECTURE.md, data flow steps 8 to 10). A strong term or a trigger matches alone, as a
 * whole word or phrase. A trigger that is also an ordinary word ("got") matches only as a hashtag,
 * in the exact casing the pack lists, or beside another term of the same pack. An exclude phrase
 * ("got it") cancels any match inside it. A weak term matches only beside an accepted strong term
 * or trigger of the same pack in the same text. A hidden team's score pack matches only in a text
 * that reads as a result (src/matcher/scores.ts).
 */
import type { ActiveTermSet } from "../packs/active-term-set.ts";
import { buildAutomaton } from "./automaton.ts";
import { normalizeTerm, normalizeText, normalizeWithOffsets } from "./normalize.ts";
import { holdsScore } from "./scores.ts";

/** One match: the term as the pack writes it, and the pack it belongs to. */
export interface TermMatch {
  readonly term: string;
  readonly packId: string;
}

/** A built matcher for one active term set. */
export interface Matcher {
  findMatches(text: string): TermMatch[];
}

/** What a pattern of the automaton stands for. */
interface PatternMeaning {
  readonly displayTerm: string;
  readonly packId: string;
  readonly role: "matching" | "weak" | "exclude";
  readonly requiresContext: boolean;
  /** Set for a score pack's team: it counts only in a text that reads as a result. */
  readonly scoresOnly?: boolean;
}

/** A hit that passed the word-boundary check, with the meaning of its pattern. */
interface BoundedHit {
  readonly meaning: PatternMeaning;
  readonly startIndex: number;
  readonly endIndex: number;
}

const letterOrNumberPattern = /[\p{L}\p{N}]/u;

/** Returns whether a character continues a word, so a match may not start or end beside it. */
function isWordCharacter(character: string | undefined): boolean {
  return character !== undefined && letterOrNumberPattern.test(character);
}

/** Lists every pattern of the active term set with what it stands for. */
function listPatternMeanings(activeTermSet: ActiveTermSet): PatternMeaning[] {
  return activeTermSet.packs.flatMap((packTerms) => [
    ...packTerms.triggers.map((trigger) => ({
      displayTerm: trigger,
      packId: packTerms.packId,
      role: "matching" as const,
      requiresContext: packTerms.requireContextFor.includes(trigger),
      scoresOnly: packTerms.scoresOnly === true,
    })),
    ...packTerms.strong.map((strongTerm) => ({
      displayTerm: strongTerm,
      packId: packTerms.packId,
      role: "matching" as const,
      requiresContext: false,
    })),
    ...packTerms.weak.map((weakTerm) => ({
      displayTerm: weakTerm,
      packId: packTerms.packId,
      role: "weak" as const,
      requiresContext: false,
    })),
    ...packTerms.excludePhrases.map((excludePhrase) => ({
      displayTerm: excludePhrase,
      packId: packTerms.packId,
      role: "exclude" as const,
      requiresContext: false,
    })),
  ]);
}

/** Builds the matcher for an active term set. */
export function buildMatcher(activeTermSet: ActiveTermSet): Matcher {
  const patternMeanings = listPatternMeanings(activeTermSet);
  const automaton = buildAutomaton(
    patternMeanings.map((meaning) => normalizeTerm(meaning.displayTerm)),
  );

  return {
    findMatches(originalText: string): TermMatch[] {
      const normalizedText = normalizeText(originalText);
      const allHits = automaton.search(normalizedText);
      if (allHits.length === 0) return []; // most blocks: nothing more to read
      const normalizedCharacters = [...normalizedText];
      const boundedHits: BoundedHit[] = allHits
        .filter(
          (hit) =>
            !isWordCharacter(normalizedCharacters[hit.startIndex - 1]) &&
            !isWordCharacter(normalizedCharacters[hit.endIndex]),
        )
        .flatMap((hit) => {
          const meaning = patternMeanings[hit.patternIndex];
          return meaning === undefined
            ? []
            : [{ meaning, startIndex: hit.startIndex, endIndex: hit.endIndex }];
        });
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
        textHoldsScore ??= holdsScore(originalText);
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
        const isHashtag = normalizedCharacters[hit.startIndex - 1] === "#";
        const originalStart = originalIndexes[hit.startIndex] ?? 0;
        const originalEnd = (originalIndexes[hit.endIndex - 1] ?? 0) + 1;
        const hasListedCasing =
          originalText.slice(originalStart, originalEnd) === hit.meaning.displayTerm;
        return isHashtag || hasListedCasing || packIdsWithUnambiguousHits.has(hit.meaning.packId);
      });
      const packIdsWithAcceptedHits = new Set(acceptedHits.map((hit) => hit.meaning.packId));
      const acceptedWeakHits = boundedHits.filter(
        (hit) =>
          hit.meaning.role === "weak" &&
          !isExcluded(hit) &&
          packIdsWithAcceptedHits.has(hit.meaning.packId),
      );
      const uniqueMatches = new Map<string, TermMatch>();
      for (const acceptedHit of [...acceptedHits, ...acceptedWeakHits]) {
        const matchKey = `${acceptedHit.meaning.packId}\u0000${acceptedHit.meaning.displayTerm}`;
        uniqueMatches.set(matchKey, {
          term: acceptedHit.meaning.displayTerm,
          packId: acceptedHit.meaning.packId,
        });
      }
      return [...uniqueMatches.values()];
    },
  };
}
