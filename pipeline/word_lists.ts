/**
 * Reads the linters' word lists from packs/: the common English words (wordfreq) and the slurs,
 * which the linters read only as hashes (RL-04).
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  longestSlurPhraseWordCount,
  type PackWordLists,
  parseCommonWordList,
  slurHashOf,
} from "../src/packs/linters.ts";

const packsDirectory = join(import.meta.dirname, "..", "packs");

/** Returns the slur list in plain text, for the hash list and the malicious-pack fixture only. */
export function loadSlurWords(): string[] {
  const slurWords = [
    ...parseCommonWordList(readFileSync(join(packsDirectory, "slur-words.txt"), "utf8")),
  ];
  const tooLong = slurWords.filter(
    (slur) => slur.split(" ").length > longestSlurPhraseWordCount,
  ).length;
  if (tooLong > 0) {
    throw new Error(
      `${tooLong} slur list entries have more than ${longestSlurPhraseWordCount} words`,
    );
  }
  return slurWords;
}

/** Returns the slur list's hash list text: one hash a line, sorted so the order tells nothing. */
export function slurHashListText(): string {
  return `${[...new Set(loadSlurWords().map((slur) => slurHashOf(slur)))].sort().join("\n")}\n`;
}

/** Returns both word lists, read from packs/. */
export function loadPackWordLists(): PackWordLists {
  return {
    commonWords: parseCommonWordList(
      readFileSync(join(packsDirectory, "common-english-words.txt"), "utf8"),
    ),
    slurHashes: new Set(loadSlurWords().map((slur) => slurHashOf(slur))),
  };
}
