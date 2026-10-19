/** The shape of a pack once it has passed validation (packs/schema.json, src/packs/validate.ts). */

/** One title's terms, as the extension uses them. */
export interface Pack {
  readonly schemaVersion: 1;
  readonly id: string;
  readonly title: string;
  /** The title's Wikidata item, which joins it to trending titles (DQ-05); optional. */
  readonly wikidataId: string | undefined;
  readonly aliases: readonly string[];
  readonly triggers: readonly string[];
  readonly strong: readonly string[];
  readonly weak: readonly string[];
  readonly requireContextFor: readonly string[];
  readonly excludePhrases: readonly string[];
}

/** Returns how many distinct terms a pack guards: its triggers, strong terms and weak terms. */
export function countPackTerms(pack: Pack): number {
  const guardedTerms = new Set([...pack.triggers, ...pack.strong, ...pack.weak]);
  return guardedTerms.size;
}
