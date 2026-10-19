/**
 * Checks an unknown value against the pack schema (packs/schema.json) and returns it as a Pack.
 * Anything else is refused whole: a pack is data, and a pack that is not exactly data is not used.
 */
import type { Pack } from "./pack.ts";

/** Thrown when a value is not a valid pack; the message says which rule it broke. */
export class PackValidationError extends Error {
  override readonly name = "PackValidationError";
}

/** The fields a pack file may carry, as the schema lists them. */
const knownPackFields: ReadonlySet<string> = new Set([
  "$schema",
  "schema_version",
  "id",
  "title",
  "wikidata_id",
  "quality",
  "aliases",
  "triggers",
  "strong",
  "weak",
  "require_context_for",
  "exclude_phrases",
  "first_appearance",
  "credit",
]);

const packIdPattern = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const longestTermLength = 80;
const firstAppearancePattern = /^S[1-9][0-9]?E[1-9][0-9]{0,2}$/;

/** Returns whether a value is a plain object. */
function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Returns the term if it is a non-empty string of at most 80 characters with no markup. */
function validTerm(value: unknown, fieldName: string): string {
  if (typeof value !== "string" || value.trim().length === 0) {
    throw new PackValidationError(`${fieldName} holds a term that is not a non-empty string`);
  }
  if (value.length > longestTermLength || /[<>]/.test(value)) {
    throw new PackValidationError(`${fieldName} holds a term that is too long or holds markup`);
  }
  return value;
}

/** Returns the list of terms in a field, refusing a missing field, a non-list or a duplicate. */
function validTermList(packObject: Record<string, unknown>, fieldName: string): string[] {
  const fieldValue = packObject[fieldName];
  if (!Array.isArray(fieldValue)) {
    throw new PackValidationError(`${fieldName} must be a list of terms`);
  }
  const terms = fieldValue.map((item) => validTerm(item, fieldName));
  if (new Set(terms).size !== terms.length) {
    throw new PackValidationError(`${fieldName} lists a term twice`);
  }
  return terms;
}

/** Returns the first-appearance map, refusing anything but terms of the pack mapped to S<n>E<n>. */
function validFirstAppearance(
  value: unknown,
  packTerms: readonly string[],
): Record<string, string> {
  if (value === undefined) return {};
  if (!isPlainObject(value)) {
    throw new PackValidationError("first_appearance must map terms to episodes");
  }
  for (const [term, episode] of Object.entries(value)) {
    if (!packTerms.includes(term)) {
      throw new PackValidationError("first_appearance may name only strong or weak terms");
    }
    if (typeof episode !== "string" || !firstAppearancePattern.test(episode)) {
      throw new PackValidationError("first_appearance must give episodes as S1E1");
    }
  }
  return value as Record<string, string>;
}

/** Returns the value as a Pack, or throws PackValidationError naming the first broken rule. */
export function validatePack(value: unknown): Pack {
  if (!isPlainObject(value)) {
    throw new PackValidationError("a pack must be an object");
  }
  const unknownFields = Object.keys(value).filter((field) => !knownPackFields.has(field));
  if (unknownFields.length > 0) {
    throw new PackValidationError(`unknown fields: ${unknownFields.join(", ")}`);
  }
  if (value.schema_version !== 1) {
    throw new PackValidationError("schema_version must be 1");
  }
  const packId = value.id;
  if (typeof packId !== "string" || !packIdPattern.test(packId)) {
    throw new PackValidationError("id must be lowercase words joined by hyphens");
  }
  const wikidataId = value.wikidata_id;
  if (
    wikidataId !== undefined &&
    (typeof wikidataId !== "string" || !/^Q[1-9][0-9]*$/.test(wikidataId))
  ) {
    throw new PackValidationError("wikidata_id must be a Wikidata item such as Q23572");
  }
  const triggers = validTermList(value, "triggers");
  const requireContextFor = validTermList(value, "require_context_for");
  const triggersNeedingContextThatAreNotTriggers = requireContextFor.filter(
    (term) => !triggers.includes(term),
  );
  if (triggersNeedingContextThatAreNotTriggers.length > 0) {
    throw new PackValidationError("require_context_for may name only triggers");
  }
  const quality = value.quality;
  if (quality !== "curated" && quality !== "auto" && quality !== "community") {
    throw new PackValidationError("quality must be curated, auto or community");
  }
  const strong = validTermList(value, "strong");
  const weak = validTermList(value, "weak");
  return {
    schemaVersion: 1,
    id: packId,
    title: validTerm(value.title, "title"),
    wikidataId,
    quality,
    aliases: validTermList(value, "aliases"),
    triggers,
    strong,
    weak,
    requireContextFor,
    excludePhrases: validTermList(value, "exclude_phrases"),
    firstAppearance: validFirstAppearance(value.first_appearance, [...strong, ...weak]),
    credit: value.credit === undefined ? undefined : validTerm(value.credit, "credit"),
  };
}
