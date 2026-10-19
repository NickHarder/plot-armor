/**
 * The pack linters (docs/audit/data-quality.md, DQ-06): character names are full of common words,
 * so a common English word is never a strong term, and a one-word trigger that is a common word
 * ("GoT" is "got") must need context. One module, used by the build now and by the pipeline and
 * the device's download checks later (docs/ARCHITECTURE.md).
 */
import { normalizeTerm } from "../matcher/normalize.ts";
import type { Pack } from "./pack.ts";

/** Reads the common-word list: one lowercase word a line, lines starting with # are comments. */
export function parseCommonWordList(listText: string): ReadonlySet<string> {
  const words = listText
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line.length > 0 && !line.startsWith("#"));
  return new Set(words);
}

/** Returns whether a term, normalized, is one word that the common-word list holds. */
function isSingleCommonWord(term: string, commonWords: ReadonlySet<string>): boolean {
  const normalizedTerm = normalizeTerm(term).replace(/^#/, "");
  return !/[\s-]/.test(normalizedTerm) && commonWords.has(normalizedTerm);
}

/** Returns the strong terms that are a single common word, which the linter refuses. */
export function findCommonWordStrongTerms(
  strongTerms: readonly string[],
  commonWords: ReadonlySet<string>,
): string[] {
  return strongTerms.filter((term) => isSingleCommonWord(term, commonWords));
}

/** Returns every problem the linters find in a pack, each as a sentence; none means it passes. */
export function lintPack(pack: Pack, commonWords: ReadonlySet<string>): string[] {
  const commonStrongTermProblems = findCommonWordStrongTerms(pack.strong, commonWords).map(
    (term) =>
      `${pack.id}: the strong term "${term}" is a common English word; make it weak or a full name`,
  );
  const commonTriggerProblems = pack.triggers
    .filter(
      (trigger) =>
        isSingleCommonWord(trigger, commonWords) && !pack.requireContextFor.includes(trigger),
    )
    .map(
      (trigger) =>
        `${pack.id}: the trigger "${trigger}" is a common English word; list it in require_context_for`,
    );
  return [...commonStrongTermProblems, ...commonTriggerProblems];
}
