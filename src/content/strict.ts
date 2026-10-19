/**
 * Strict mode's page check (the brief's "unknown shows": a strict mode blurs any page whose title
 * or URL contains the trigger, plus its comments). A page is about a strict title when its title
 * or its address names one of the title's triggers, as whole words ("game-of-thrones",
 * "Game of Thrones: ...") or, for a trigger of eight letters or more, run together
 * ("r/gameofthrones"). A trigger that is also an ordinary word ("GoT") never makes a page strict.
 */
import type { TermMatch } from "../matcher/matcher.ts";
import { normalizeTerm } from "../matcher/normalize.ts";
import type { ActiveTermSet } from "../packs/active-term-set.ts";

const shortestRunTogetherTrigger = 8;

/** Returns text as normalized words separated by single spaces. */
function spacedWords(text: string): string {
  return ` ${normalizeTerm(text)
    .split(/[^\p{L}\p{N}']+/u)
    .filter((word) => word.length > 0)
    .join(" ")} `;
}

/** Returns text as its normalized letters and digits only. */
function runTogether(text: string): string {
  return normalizeTerm(text).replace(/[^\p{L}\p{N}]/gu, "");
}

/** Returns an address's host, path and query, decoded where it can be. */
function readableAddress(pageAddress: string): string {
  try {
    const address = new URL(pageAddress);
    return decodeURIComponent(`${address.hostname} ${address.pathname} ${address.search}`);
  } catch {
    return pageAddress;
  }
}

/** Returns the trigger and pack that make this page strict, or undefined. */
export function strictMatchFor(
  pageAddress: string,
  pageTitle: string,
  activeTermSet: ActiveTermSet,
): TermMatch | undefined {
  const pageText = `${readableAddress(pageAddress)} ${pageTitle}`;
  const pageWords = spacedWords(pageText);
  const pageRunTogether = runTogether(pageText);
  for (const packTerms of activeTermSet.packs) {
    if (packTerms.strict !== true) continue;
    for (const trigger of packTerms.triggers) {
      if (packTerms.requireContextFor.includes(trigger)) continue;
      const triggerWords = spacedWords(trigger);
      const triggerRunTogether = runTogether(trigger);
      const namesTrigger =
        (triggerWords.trim().length > 0 && pageWords.includes(triggerWords)) ||
        (triggerRunTogether.length >= shortestRunTogetherTrigger &&
          pageRunTogether.includes(triggerRunTogether));
      if (namesTrigger) return { term: trigger, packId: packTerms.packId };
    }
  }
  return undefined;
}
