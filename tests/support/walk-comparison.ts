/**
 * Bundled into a page by tests/golden/screened-walk.spec.ts: reads the page with the full walk and
 * with the screened one, and says which elements each would blur. Nothing is marked.
 */
import { createScreenedWalk } from "../../src/content/screened-walk.ts";
import { createPageWalk, type OwnerRules, type PageWalk } from "../../src/content/walker.ts";
import { buildMatcher } from "../../src/matcher/matcher.ts";
import type { ActiveTermSet } from "../../src/packs/active-term-set.ts";

/** What each walk would blur, each element by its place among the page's elements. */
export interface WalkComparison {
  readonly byFullWalk: readonly string[];
  readonly byScreenedWalk: readonly string[];
  /** What the full walk blurs and the screened walk leaves readable: no blur on it or inside it. */
  readonly leftReadable: readonly string[];
  /** How many blocks each walk read in full. */
  readonly fullReads: number;
  readonly screenedReads: number;
}

const rules: OwnerRules = { isCard: () => false, textAttributes: [], isBlurred: () => false };

/** Reads the whole document both ways. */
function compareWalks(activeTermSet: ActiveTermSet): WalkComparison {
  const matcher = buildMatcher(activeTermSet);
  const elements = [...document.querySelectorAll("*")];
  const read = (walk: PageWalk): { owners: Element[]; reads: number } => {
    const owned = walk.advance(() => false);
    const matching = owned.filter(
      ({ text, holdsField }) => !holdsField && matcher.findFirstMatch(text) !== undefined,
    );
    return { owners: [...new Set(matching.map(({ owner }) => owner))], reads: owned.length };
  };
  const namesOf = (owners: readonly Element[]): string[] =>
    owners.map((owner) => `${elements.indexOf(owner)} ${owner.tagName}`).sort();
  const full = read(createPageWalk(document.documentElement, rules));
  const textScreen = matcher.createScreen();
  if (textScreen === undefined) throw new Error("these terms cannot be screened");
  const screened = read(createScreenedWalk(document.documentElement, rules, textScreen, ""));
  return {
    byFullWalk: namesOf(full.owners),
    byScreenedWalk: namesOf(screened.owners),
    leftReadable: namesOf(
      full.owners.filter((owner) => !screened.owners.some((other) => owner.contains(other))),
    ),
    fullReads: full.reads,
    screenedReads: screened.reads,
  };
}

(globalThis as { compareWalks?: typeof compareWalks }).compareWalks = compareWalks;
