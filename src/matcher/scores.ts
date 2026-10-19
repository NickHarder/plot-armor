/**
 * Hidden scores (UC10 of the brief): a team the person hides the scores of matches only in a text
 * that reads as a result: a score, two numbers of up to three digits joined by a hyphen or a dash
 * ("2-1", "24 – 17"), or a result word ("beat", "won", "drew"). A time ("17:30"), a date
 * ("2026-10-24") or a ranking ("top-10") is not a score, so fixtures and news stay readable.
 */

/** Two short numbers joined by a hyphen or dash, not part of a longer run of numbers and dashes. */
const scorePattern = /(?<![\p{N}\-–—])\p{N}{1,3}\s?[-–—]\s?\p{N}{1,3}(?![\p{N}\-–—])/u;

/** Words that report a result. */
const resultWordPattern =
  /(?<![\p{L}\p{N}])(beat|beats|won|wins|lost|loses|defeat|defeats|defeated|drew|draws|thrashed|edged|full time|final score)(?![\p{L}\p{N}])/iu;

/** Returns whether a text reads as a result: it holds a score or a result word. */
export function holdsScore(text: string): boolean {
  return scorePattern.test(text) || resultWordPattern.test(text);
}
