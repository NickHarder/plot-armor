/**
 * Pack quality (the brief's evals: a checklist per title): a pack covers a checklist name when the
 * pack, active alone, blurs the name written alone.
 */
import { buildMatcher } from "../matcher/matcher.ts";
import { mergeActivePacks } from "./active-term-set.ts";
import type { Pack } from "./pack.ts";

/** How much of a checklist a pack covers. */
export interface ChecklistCoverage {
  readonly covered: readonly string[];
  readonly missed: readonly string[];
  readonly share: number;
}

/** Returns which checklist names the pack blurs written alone, and the covered share. */
export function checklistCoverage(pack: Pack, checklist: readonly string[]): ChecklistCoverage {
  const matcher = buildMatcher(mergeActivePacks([pack], [pack.id]));
  const covered = checklist.filter((name) => matcher.findMatches(name).length > 0);
  const missed = checklist.filter((name) => !covered.includes(name));
  return { covered, missed, share: checklist.length === 0 ? 0 : covered.length / checklist.length };
}
