/**
 * Drafts first appearances for the curated packs (episode-aware scoping, PK-12), for the owner to
 * review: TVmaze's guest credits give the earliest episode a recurring character is credited in,
 * and a Fandom wiki's infobox gives the episode it was first seen in, by title, mapped here to this
 * show's episodes. When both place a term, the later episode wins: a draft that is too late keeps a
 * name blurred a little longer, and one that is too early would show it before it is met. A term
 * neither source places stays unplaced, and stays blurred.
 */
import { normalizeTerm } from "../src/matcher/normalize.ts";
import { parseEpisode } from "../src/storage/episode-scope.ts";
import type { TvmazeEpisode } from "./build_pack.ts";
import { fetchJson } from "./sources.ts";

/** One term's evidence and what the draft makes of it. */
export interface FirstAppearanceEvidence {
  readonly term: string;
  readonly tvmazeGuestEpisode: string | undefined;
  readonly fandomTitle: string | null | undefined;
  readonly fandomEpisode: string | undefined;
  readonly proposed: string | undefined;
}

/** The draft: the episodes proposed, the terms left unplaced, and the evidence for each term. */
export interface FirstAppearanceDraft {
  readonly proposed: Readonly<Record<string, string>>;
  readonly unplaced: readonly string[];
  readonly evidence: readonly FirstAppearanceEvidence[];
}

/** Returns an episode title in the form both sources are compared in. */
function titleKeyOf(title: string): string {
  return normalizeTerm(title)
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

/** Returns the later of two episodes, either of which may be missing. */
function laterEpisode(first: string | undefined, second: string | undefined): string | undefined {
  const firstPosition = parseEpisode(first ?? "");
  const secondPosition = parseEpisode(second ?? "");
  if (firstPosition === undefined) return secondPosition === undefined ? undefined : second;
  if (secondPosition === undefined) return first;
  const firstComesLater =
    firstPosition.season > secondPosition.season ||
    (firstPosition.season === secondPosition.season &&
      firstPosition.episode >= secondPosition.episode);
  return firstComesLater ? first : second;
}

/**
 * Returns the episode a Fandom title names in this show: by its whole title, by an episode code
 * ("2x11"), by the title without a trailing qualifier ("King of the Narrow Sea (episode)"), or by
 * the qualifier itself ("The Sopranos (Pilot)"); undefined when it names none of them.
 */
function episodeOfTitle(
  fandomTitle: string,
  episodeByTitle: ReadonlyMap<string, string>,
): string | undefined {
  const episodeCode = /^(\d{1,2})x(\d{1,3})$/.exec(fandomTitle.trim());
  if (episodeCode !== null) {
    const codedEpisode = `S${Number(episodeCode[1])}E${Number(episodeCode[2])}`;
    return [...episodeByTitle.values()].includes(codedEpisode) ? codedEpisode : undefined;
  }
  const qualified = /^(.*?)\s*\(([^()]+)\)\s*$/.exec(fandomTitle);
  const candidates = [
    fandomTitle,
    ...(qualified === null ? [] : [qualified[1] ?? "", qualified[2] ?? ""]),
  ];
  for (const candidate of candidates) {
    const episode = episodeByTitle.get(titleKeyOf(candidate));
    if (episode !== undefined) return episode;
  }
  return undefined;
}

/** Proposes each term's first appearance from the show's episodes and Fandom's first-seen titles. */
export function proposeFirstAppearances(
  terms: readonly string[],
  episodes: readonly TvmazeEpisode[],
  fandomFirstTitles: Readonly<Record<string, string | null>>,
): FirstAppearanceDraft {
  const episodesInOrder = [...episodes]
    .filter((episode) => episode.season >= 1 && episode.number >= 1)
    .sort((first, second) => first.season - second.season || first.number - second.number);
  const episodeByTitle = new Map<string, string>();
  const earliestGuestEpisode = new Map<string, string>();
  for (const episode of episodesInOrder) {
    const episodeName = `S${episode.season}E${episode.number}`;
    if (episode.name !== undefined && !episodeByTitle.has(titleKeyOf(episode.name))) {
      episodeByTitle.set(titleKeyOf(episode.name), episodeName);
    }
    for (const guestCharacter of episode.guest_characters) {
      const guestKey = normalizeTerm(guestCharacter);
      if (!earliestGuestEpisode.has(guestKey)) earliestGuestEpisode.set(guestKey, episodeName);
    }
  }
  const evidence = terms.map((term) => {
    const tvmazeGuestEpisode = earliestGuestEpisode.get(normalizeTerm(term));
    const fandomTitle = fandomFirstTitles[term];
    const fandomEpisode =
      typeof fandomTitle === "string" ? episodeOfTitle(fandomTitle, episodeByTitle) : undefined;
    return {
      term,
      tvmazeGuestEpisode,
      fandomTitle,
      fandomEpisode,
      proposed: laterEpisode(tvmazeGuestEpisode, fandomEpisode),
    };
  });
  return {
    proposed: Object.fromEntries(
      evidence.flatMap((row) => (row.proposed === undefined ? [] : [[row.term, row.proposed]])),
    ),
    unplaced: evidence.filter((row) => row.proposed === undefined).map((row) => row.term),
    evidence,
  };
}

/**
 * Returns the episode title an infobox names as first seen, or null when it names none: a link
 * ("[[Winter Is Coming]]"), an episode template ("{{ep|Pilot}}") or quoted text.
 */
export function firstSeenTitleOf(wikitext: string): string | null {
  const firstLine = /^\|\s*(?:first|first seen|first appearance)\s*=\s*(.+)$/im.exec(wikitext)?.[1];
  if (firstLine === undefined) return null;
  const linkedTitle = /\[\[([^\]|#]+)/.exec(firstLine)?.[1];
  const templateTitle = /\{\{\s*ep\s*\|([^}|]+)/i.exec(firstLine)?.[1];
  const quotedTitle = /"([^"]+)"/.exec(firstLine)?.[1];
  const title = (linkedTitle ?? templateTitle ?? quotedTitle ?? "").trim();
  return title.length === 0 ? null : title;
}

/** Fetches, for each term, the first-seen title of the Fandom article the term leads to. */
export async function fetchFandomFirstTitles(
  wikiId: string,
  terms: readonly string[],
): Promise<Record<string, string | null>> {
  const firstTitles: Record<string, string | null> = {};
  for (const term of terms) {
    const answer = (await fetchJson(
      `https://${wikiId}.fandom.com/api.php?action=parse&page=${encodeURIComponent(term)}&prop=wikitext&redirects=1&format=json`,
    )) as { parse?: { wikitext?: { "*"?: string } } } | undefined;
    const wikitext = answer?.parse?.wikitext?.["*"];
    firstTitles[term] = wikitext === undefined ? null : firstSeenTitleOf(wikitext);
  }
  return firstTitles;
}
