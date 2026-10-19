/**
 * The blast-radius check (the brief's "bad faith"): a pack is run, alone, over the text blocks of
 * the negative corpus of innocent pages, and refused when it blurs more than 1% of them. It catches
 * what the word linters cannot: phrases of ordinary words ("City Council") that no single list
 * holds.
 */
import { buildMatcher } from "../matcher/matcher.ts";
import { mergeActivePacks } from "./active-term-set.ts";
import type { Pack } from "./pack.ts";

/** The largest share of the negative corpus's blocks one pack may blur. */
export const maxBlastRadiusShare = 0.01;

/** Returns the blocks a pack, active alone, would blur. */
export function blurredBlocks(pack: Pack, corpusBlocks: readonly string[]): string[] {
  const matcher = buildMatcher(mergeActivePacks([pack], [pack.id]));
  return corpusBlocks.filter((block) => matcher.findMatches(block).length > 0);
}

/** Returns the share of the corpus's blocks a pack, active alone, would blur. */
export function blurredBlockShare(pack: Pack, corpusBlocks: readonly string[]): number {
  if (corpusBlocks.length === 0) return 0;
  return blurredBlocks(pack, corpusBlocks).length / corpusBlocks.length;
}
