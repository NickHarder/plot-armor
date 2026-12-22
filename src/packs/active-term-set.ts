/**
 * The active term set: the terms of the packs on the person's block list, merged by the service
 * worker and read by every content script (docs/ARCHITECTURE.md, components).
 */
import { parseEpisode, termsNotYetMet, type WatchedThroughMap } from "../storage/episode-scope.ts";
import type { Pack } from "./pack.ts";

/** The terms of one active pack that the matcher needs. */
export interface ActivePackTerms {
  readonly packId: string;
  readonly title: string;
  readonly triggers: readonly string[];
  readonly strong: readonly string[];
  readonly weak: readonly string[];
  readonly requireContextFor: readonly string[];
  readonly excludePhrases: readonly string[];
  /** Strict mode: every block of a page whose title or address names a trigger blurs. */
  readonly strict?: boolean;
  /** A hidden team's scores: its triggers match only in a text that reads as a result. */
  readonly scoresOnly?: boolean;
}

/** What the worker stores and the content script reads. */
export interface ActiveTermSet {
  readonly formatVersion: 1;
  readonly packs: readonly ActivePackTerms[];
  /** What the matcher files the terms by, made with them (src/matcher/word-index.ts). */
  readonly wordCodes?: string;
}

/** An active term set with no packs: what a new install protects against. */
export const emptyActiveTermSet: ActiveTermSet = { formatVersion: 1, packs: [] };

/** Returns the score pack of a team whose scores the person hides (src/matcher/scores.ts). */
export function scorePackOf(team: string): ActivePackTerms {
  const teamSlug = team
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, "-")
    .replace(/^-+|-+$/g, "");
  return {
    packId: `scores-${teamSlug}`,
    title: `Scores: ${team}`,
    triggers: [team],
    strong: [],
    weak: [],
    requireContextFor: [],
    excludePhrases: [],
    scoresOnly: true,
  };
}

/** The pack id and title of the person's own terms. */
export const personalPackId = "personal";
export const personalPackTitle = "Your terms";

/**
 * Merges the packs whose ids are on the block list, in block-list order (unknown ids are skipped),
 * and the person's own terms as one more pack whose terms blur alone. A pack on the strict list is
 * marked for strict mode. A pack watched up to an episode leaves out the strong and weak terms first
 * seen by then (src/storage/episode-scope.ts); its triggers stay. Each team whose scores the
 * person hides becomes one more pack, matching only beside a score (src/matcher/scores.ts).
 */
export function mergeActivePacks(
  availablePacks: readonly Pack[],
  blockedPackIds: readonly string[],
  personalTerms: readonly string[] = [],
  strictPackIds: readonly string[] = [],
  watchedThrough: WatchedThroughMap = {},
  scoreTeams: readonly string[] = [],
): ActiveTermSet {
  const activePacks = blockedPackIds
    .map((blockedPackId) => availablePacks.find((pack) => pack.id === blockedPackId))
    .filter((pack): pack is Pack => pack !== undefined)
    .map((pack) => {
      const watchedPosition = parseEpisode(watchedThrough[pack.id] ?? "");
      return {
        packId: pack.id,
        title: pack.title,
        triggers: pack.triggers,
        strong: termsNotYetMet(pack.strong, pack.firstAppearance, watchedPosition),
        weak: termsNotYetMet(pack.weak, pack.firstAppearance, watchedPosition),
        requireContextFor: pack.requireContextFor,
        excludePhrases: pack.excludePhrases,
        strict: strictPackIds.includes(pack.id),
      };
    });
  const personalPack: ActivePackTerms[] =
    personalTerms.length === 0
      ? []
      : [
          {
            packId: personalPackId,
            title: personalPackTitle,
            triggers: [],
            strong: personalTerms,
            weak: [],
            requireContextFor: [],
            excludePhrases: [],
          },
        ];
  return {
    formatVersion: 1,
    packs: [...activePacks, ...personalPack, ...scoreTeams.map((team) => scorePackOf(team))],
  };
}

/** Returns whether a list holds only strings. */
function isStringList(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((item) => typeof item === "string");
}

/** Returns whether a value read from storage is an active term set of the current format. */
export function isActiveTermSet(value: unknown): value is ActiveTermSet {
  if (typeof value !== "object" || value === null) return false;
  const candidate = value as { formatVersion?: unknown; packs?: unknown; wordCodes?: unknown };
  return (
    candidate.formatVersion === 1 &&
    (candidate.wordCodes === undefined || typeof candidate.wordCodes === "string") &&
    Array.isArray(candidate.packs) &&
    candidate.packs.every((packTerms: unknown) => {
      if (typeof packTerms !== "object" || packTerms === null) return false;
      const fields = packTerms as Record<string, unknown>;
      return (
        typeof fields.packId === "string" &&
        typeof fields.title === "string" &&
        isStringList(fields.triggers) &&
        isStringList(fields.strong) &&
        isStringList(fields.weak) &&
        isStringList(fields.requireContextFor) &&
        isStringList(fields.excludePhrases) &&
        (fields.strict === undefined || typeof fields.strict === "boolean") &&
        (fields.scoresOnly === undefined || typeof fields.scoresOnly === "boolean")
      );
    })
  );
}
