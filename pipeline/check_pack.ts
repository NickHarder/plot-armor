/**
 * Every check a pack must pass before it is published or signed (the brief's "bad faith"; AP-01):
 * the schema, the linters, the blast radius on the negative corpus, and the term-loss check
 * against the last good version of the same pack. Returns each problem as a sentence; none means
 * the pack may go out.
 */
import { blurredBlockShare, maxBlastRadiusShare } from "../src/packs/blast-radius.ts";
import { findTermLoss, lintPack, type PackWordLists } from "../src/packs/linters.ts";
import type { Pack } from "../src/packs/pack.ts";
import { PackValidationError, validatePack } from "../src/packs/validate.ts";

/** What the checks read besides the pack. */
export interface PackCheckContext {
  readonly wordLists: PackWordLists;
  readonly corpusBlocks: readonly string[];
  /** The last good packs; a submission with the same id is held to the term-loss bound. */
  readonly previousPacks: readonly Pack[];
}

/** Returns every problem with a submitted pack; an empty list means it passes. */
export function checkPackSubmission(submission: unknown, context: PackCheckContext): string[] {
  let pack: Pack; // assigned only when the submission is exactly a pack
  try {
    pack = validatePack(submission);
  } catch (error) {
    if (error instanceof PackValidationError) return [`schema: ${error.message}`];
    throw error;
  }
  const blastRadiusShare = blurredBlockShare(pack, context.corpusBlocks);
  const blastRadiusProblems =
    blastRadiusShare > maxBlastRadiusShare
      ? [
          `${pack.id}: blast radius: blurs ${(blastRadiusShare * 100).toFixed(1)}% of the negative corpus's blocks`,
        ]
      : [];
  const lastGoodPack = context.previousPacks.find((previousPack) => previousPack.id === pack.id);
  return [
    ...lintPack(pack, context.wordLists),
    ...blastRadiusProblems,
    ...(lastGoodPack === undefined ? [] : findTermLoss(lastGoodPack, pack)),
  ];
}
