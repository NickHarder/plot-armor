/** The shape of a pack once it has passed validation (packs/schema.json, src/packs/validate.ts). */

/** One title's terms, as the extension uses them. */
export interface Pack {
  readonly schemaVersion: 1;
  readonly id: string;
  readonly title: string;
  /** The title's Wikidata item, which joins it to trending titles (DQ-05); optional. */
  readonly wikidataId: string | undefined;
  /** Where the terms come from, shown as the pack's badge. */
  readonly quality: "curated" | "auto" | "community";
  readonly aliases: readonly string[];
  readonly triggers: readonly string[];
  readonly strong: readonly string[];
  readonly weak: readonly string[];
  readonly requireContextFor: readonly string[];
  readonly excludePhrases: readonly string[];
  /** The episode each term first appears in, as S<season>E<episode>; terms without one are absent. */
  readonly firstAppearance: Readonly<Record<string, string>>;
  /** The sources a generated pack was built from, credited as their licences require. */
  readonly credit?: string | undefined;
  /** Set on a pack read in from a file a person imported, never from the file itself. */
  readonly imported?: true;
}

/** Returns how many distinct terms a pack guards: its triggers, strong terms and weak terms. */
export function countPackTerms(pack: Pack): number {
  const guardedTerms = new Set([...pack.triggers, ...pack.strong, ...pack.weak]);
  return guardedTerms.size;
}
