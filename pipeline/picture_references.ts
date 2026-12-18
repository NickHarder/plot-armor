/**
 * The picture references (docs/ARCHITECTURE.md, "The image add-on", picture match): for each
 * blocked-able TV title, its pictures on TVmaze (backgrounds, which are mostly stills, then the
 * latest episodes' pictures, then a poster) turned into vectors by the add-on's own encoder in
 * Chromium (pipeline/picture_encoder.ts), and published, signed, beside the daily file. Only the
 * vectors are published, never a picture. A run keeps the titles of the last published file and
 * adds at most a few new ones, so it stays inside the weekly run's minutes.
 */
import type { TitlePictureReferences } from "../src/addon/picture-references.ts";

/** How many pictures a title is read from. */
export const picturesPerTitle = 16;
/** How many titles are read anew in one run; the rest keep last week's vectors. */
export const newTitlesPerRun = 8;

/** One picture of TVmaze's /shows/:id/images answer, as far as it is read. */
interface TvmazeShowImage {
  readonly type?: string | null;
  readonly resolutions?: {
    readonly original?: { readonly url?: string };
    readonly medium?: { readonly url?: string };
  };
}

/** One episode of TVmaze's /shows/:id/episodes answer, as far as it is read. */
interface TvmazeEpisodeWithImage {
  readonly airdate?: string | null;
  readonly image?: { readonly medium?: string; readonly original?: string } | null;
}

/** Returns a picture's address, the medium size where there is one: it is all the encoder needs. */
function smallerAddressOf(image: TvmazeShowImage): string | undefined {
  return image.resolutions?.medium?.url ?? image.resolutions?.original?.url;
}

/**
 * Returns the pictures a title is read from: its backgrounds (mostly stills of the show), then its
 * latest episodes' pictures, newest first, then one poster; at most picturesPerTitle, each once.
 */
export function pictureAddressesFromTvmaze(
  imagesAnswer: unknown,
  episodesAnswer: unknown,
): string[] {
  const showImages = Array.isArray(imagesAnswer) ? (imagesAnswer as TvmazeShowImage[]) : [];
  const episodes = Array.isArray(episodesAnswer)
    ? (episodesAnswer as TvmazeEpisodeWithImage[])
    : [];
  const backgroundAddresses = showImages
    .filter((image) => image.type === "background")
    .map(smallerAddressOf);
  const episodeAddresses = [...episodes]
    .sort((first, second) => (second.airdate ?? "").localeCompare(first.airdate ?? ""))
    .map((episode) => episode.image?.medium ?? episode.image?.original);
  const posterAddress = showImages
    .filter((image) => image.type === "poster")
    .map(smallerAddressOf)[0];
  const allAddresses = [...backgroundAddresses, ...episodeAddresses, posterAddress].filter(
    (address): address is string => typeof address === "string" && address.startsWith("https://"),
  );
  return [...new Set(allAddresses)].slice(0, picturesPerTitle);
}

/** Returns a title as lower-case letters and digits, to compare a search answer with the title. */
function comparableTitle(title: string): string {
  return title.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");
}

/** Returns TVmaze's show id when its single-search answer names exactly this title, or undefined. */
export function showIdOfSearchAnswer(searchAnswer: unknown, title: string): number | undefined {
  if (typeof searchAnswer !== "object" || searchAnswer === null) return undefined;
  const show = searchAnswer as { id?: unknown; name?: unknown };
  if (typeof show.id !== "number" || typeof show.name !== "string") return undefined;
  return comparableTitle(show.name) === comparableTitle(title) ? show.id : undefined;
}

/** A title the references can be made for. */
export interface ReferenceTitle {
  readonly packId: string;
  readonly title: string;
}

/**
 * Returns which titles a run reads anew: those the last file lacks, in the order given, at most
 * newTitlesPerRun; the rest keep the last file's vectors.
 */
export function titlesToReadAnew(
  titles: readonly ReferenceTitle[],
  previousTitles: readonly TitlePictureReferences[],
): ReferenceTitle[] {
  const previousPackIds = new Set(previousTitles.map((previous) => previous.pack_id));
  return titles.filter((title) => !previousPackIds.has(title.packId)).slice(0, newTitlesPerRun);
}
