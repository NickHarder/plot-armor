/**
 * The fingerprint of a block's text for a "Not a spoiler" rule (docs/ARCHITECTURE.md, CMP-05): a
 * 32-bit FNV-1a hash of the normalized text, as eight hexadecimal digits. The rule keeps the hash,
 * never the text or the site, so it frees one post and records no browsing.
 */
import { normalizeWithOffsets } from "../matcher/normalize.ts";

const fnvOffsetBasis = 0x811c9dc5;
const fnvPrime = 0x01000193;

/** Returns the fingerprint of a text, the same for any spacing, casing, quotes or dashes. */
export function fingerprintText(blockText: string): string {
  const normalizedText = normalizeWithOffsets(blockText).normalizedText.trim();
  let hash = fnvOffsetBasis; // folded with each character in turn, as FNV-1a does
  for (let characterIndex = 0; characterIndex < normalizedText.length; characterIndex += 1) {
    hash ^= normalizedText.charCodeAt(characterIndex);
    hash = Math.imul(hash, fnvPrime) >>> 0;
  }
  return hash.toString(16).padStart(8, "0");
}
