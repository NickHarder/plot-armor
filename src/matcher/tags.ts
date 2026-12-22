/**
 * Hashtags and handles run their words together: "#RedWedding", "@GameOfThrones", "#RIPNedStark".
 * The matcher compares whole words, so the words of a tag are written out for it: split where the
 * writer changed case, and as the terms the tag spells, begins or ends with.
 */
import type { ActivePackTerms } from "../packs/active-term-set.ts";
import { normalizeTerm } from "./normalize.ts";

const tagPattern = /[#@]([\p{L}\p{N}_]{4,})/gu;
/** The shortest run-together term that counts at the start or end of a longer tag. */
const shortestTermInTag = 8;
/** The shortest run-together phrase that counts as a whole tag. */
const shortestWholeTag = 5;

/** A term as a tag writes it. */
interface TagTerm {
  readonly joined: string;
  readonly term: string;
  readonly isPhrase: boolean;
}

/** Returns a tag's words, split where its case changes: "RIPNedStark" is "RIP Ned Stark". */
function splitByCase(tagBody: string): string {
  return tagBody
    .replace(/(\p{Ll}|\p{N})(\p{Lu})/gu, "$1 $2")
    .replace(/(\p{Lu})(\p{Lu}\p{Ll})/gu, "$1 $2")
    .replaceAll("_", " ");
}

/** Returns a function that gives the words of every tag in a text, each on its own line. */
export function createTagReader(packs: readonly ActivePackTerms[]): (text: string) => string {
  const tagTerms: TagTerm[] = [];
  const casedTriggers: string[] = []; // ordinary words that count only as the pack writes them
  for (const packTerms of packs) {
    casedTriggers.push(...packTerms.requireContextFor);
    for (const term of [...packTerms.triggers, ...packTerms.strong]) {
      if (packTerms.requireContextFor.includes(term)) continue;
      const normalizedTerm = normalizeTerm(term);
      const joined = normalizedTerm.replace(/[^\p{L}\p{N}]/gu, "");
      const isPhrase = /[\p{L}\p{N}][^\p{L}\p{N}]+[\p{L}\p{N}]/u.test(normalizedTerm);
      if (joined.length >= shortestWholeTag) tagTerms.push({ joined, term, isPhrase });
    }
  }
  return (text) => {
    let tagWords = "";
    for (const [, tagBody = ""] of text.matchAll(tagPattern)) {
      const splitWords = splitByCase(tagBody);
      if (splitWords !== tagBody) tagWords += `\n${splitWords}`;
      const joinedTag = normalizeTerm(tagBody).replaceAll("_", "");
      for (const { joined, term, isPhrase } of tagTerms) {
        const isInTag =
          joined.length >= shortestTermInTag &&
          (joinedTag.startsWith(joined) || joinedTag.endsWith(joined));
        if (isInTag || (isPhrase && joinedTag === joined)) tagWords += `\n${term}`;
      }
      for (const trigger of casedTriggers) {
        if (tagBody.startsWith(trigger) && /^[\p{Lu}\p{N}_]/u.test(tagBody.slice(trigger.length))) {
          tagWords += `\n#${trigger}`;
        }
      }
    }
    return tagWords;
  };
}
