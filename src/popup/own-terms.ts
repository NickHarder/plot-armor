/**
 * The person's own terms: names and words that blur alone, on every page. The popup and the
 * settings page both add and remove them, in chrome.storage.local.
 */
import { normalizeTerm } from "../matcher/normalize.ts";
import { personalTermsStorageKey, stringListFrom } from "../storage/keys.ts";

/** The longest term a person may add; it is longer than any name. */
export const longestOwnTerm = 80;

/** Returns why a typed term cannot be added, in words for the person, or undefined when it can. */
export function ownTermProblem(typedTerm: string): string | undefined {
  const ownTerm = typedTerm.trim();
  if (ownTerm.length > longestOwnTerm) return `Keep it under ${longestOwnTerm} characters.`;
  // One letter or a lone sign would blur half the web, or nothing at all.
  const lettersAndDigits = normalizeTerm(ownTerm).match(/[\p{L}\p{N}]/gu) ?? [];
  if (/^[\x20-\x7e]*$/.test(ownTerm) ? lettersAndDigits.length < 2 : lettersAndDigits.length < 1) {
    return "Type a name or word, two letters or more.";
  }
  return undefined;
}

/** Adds a term once, whatever its case. */
export async function addOwnTerm(typedTerm: string): Promise<void> {
  const ownTerm = typedTerm.trim();
  const storedItems = await chrome.storage.local.get(personalTermsStorageKey);
  const ownTerms = stringListFrom(storedItems, personalTermsStorageKey);
  if (ownTerms.some((storedTerm) => normalizeTerm(storedTerm) === normalizeTerm(ownTerm))) return;
  await chrome.storage.local.set({ [personalTermsStorageKey]: [...ownTerms, ownTerm] });
}

/** Removes a term. */
export async function removeOwnTerm(ownTerm: string): Promise<void> {
  const storedItems = await chrome.storage.local.get(personalTermsStorageKey);
  await chrome.storage.local.set({
    [personalTermsStorageKey]: stringListFrom(storedItems, personalTermsStorageKey).filter(
      (storedTerm) => storedTerm !== ownTerm,
    ),
  });
}
