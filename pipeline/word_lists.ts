/**
 * Reads the linters' word lists from packs/: the common English words (wordfreq) and the slurs.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { type PackWordLists, parseCommonWordList } from "../src/packs/linters.ts";

const packsDirectory = join(import.meta.dirname, "..", "packs");

/** Returns both word lists, read from packs/. */
export function loadPackWordLists(): PackWordLists {
  return {
    commonWords: parseCommonWordList(
      readFileSync(join(packsDirectory, "common-english-words.txt"), "utf8"),
    ),
    slurWords: parseCommonWordList(readFileSync(join(packsDirectory, "slur-words.txt"), "utf8")),
  };
}
