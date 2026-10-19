/**
 * Episode-aware scoping (roadmap step 5): a blocked title can be marked watched up to an episode,
 * written S<season>E<episode>. The merge then leaves out the terms the person has already met, by
 * the first appearance each pack records (src/packs/active-term-set.ts). A term with no recorded
 * first appearance, and the title's triggers, always stay: scoping only ever shows less blur for
 * names the person has seen.
 */

/** Each blocked title's last watched episode, by pack id. */
export type WatchedThroughMap = Readonly<Record<string, string>>;

/** A season and an episode, both counted from 1. */
export interface EpisodePosition {
  readonly season: number;
  readonly episode: number;
}

const episodePattern = /^S([1-9][0-9]?)E([1-9][0-9]{0,2})$/;

/** Returns an episode's season and number from "S2E5", or undefined when it is not one. */
export function parseEpisode(episodeText: string): EpisodePosition | undefined {
  const parts = episodePattern.exec(episodeText);
  if (parts === null) return undefined;
  return { season: Number(parts[1]), episode: Number(parts[2]) };
}

/** Returns an episode as the packs write it: S2E5. */
export function episodeText(position: EpisodePosition): string {
  return `S${position.season}E${position.episode}`;
}

/** Returns whether one episode comes at or before another, by season, then episode. */
export function isAtOrBefore(earlier: EpisodePosition, later: EpisodePosition): boolean {
  return (
    earlier.season < later.season ||
    (earlier.season === later.season && earlier.episode <= later.episode)
  );
}

/** Returns whether a stored value maps pack ids to well-formed episodes. */
export function isWatchedThroughMap(value: unknown): value is WatchedThroughMap {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return false;
  return Object.values(value).every(
    (episode: unknown) => typeof episode === "string" && parseEpisode(episode) !== undefined,
  );
}

/** Returns the terms not yet met: those first seen after the episode, or never placed. */
export function termsNotYetMet(
  terms: readonly string[],
  firstAppearance: Readonly<Record<string, string>>,
  watchedThrough: EpisodePosition | undefined,
): readonly string[] {
  if (watchedThrough === undefined) return terms;
  return terms.filter((term) => {
    const firstSeen = parseEpisode(firstAppearance[term] ?? "");
    return firstSeen === undefined || !isAtOrBefore(firstSeen, watchedThrough);
  });
}
