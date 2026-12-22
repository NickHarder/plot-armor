/**
 * The image add-on's pure rules (docs/ARCHITECTURE.md, "The image add-on"): which pictures are worth
 * reading, how a picture is scaled before it is read, and how the text read from it is tidied for
 * the matcher. No browser object is touched here, so the unit tests read them directly.
 */

/** A picture narrower than this, in CSS or natural pixels, is an icon or an avatar: never read. */
export const smallestReadWidthPixels = 120;
/** A picture shorter than this is a rule, a badge or a spacer: never read. */
export const smallestReadHeightPixels = 48;
/** The longest side a picture is read at; a larger one is scaled down first, to bound the time. */
export const longestReadSidePixels = 1280;
/** A picture narrower than this is scaled up before it is read: small text reads better larger. */
export const upscaleBelowWidthPixels = 480;
/** The largest picture fetched to be read, in bytes; a larger one is left alone. */
export const largestReadBytes = 8 * 1024 * 1024;

/** Returns whether a picture of this size is worth reading. */
export function isWorthReading(widthPixels: number, heightPixels: number): boolean {
  return widthPixels >= smallestReadWidthPixels && heightPixels >= smallestReadHeightPixels;
}

/** A width and a height in whole pixels. */
export interface PixelSize {
  readonly widthPixels: number;
  readonly heightPixels: number;
}

/**
 * Returns the size a picture is read at: scaled down so its longest side is at most
 * longestReadSidePixels, or doubled when it is narrower than upscaleBelowWidthPixels.
 */
export function readingSizeOf(naturalSize: PixelSize): PixelSize {
  const longestSidePixels = Math.max(naturalSize.widthPixels, naturalSize.heightPixels);
  const downscale =
    longestSidePixels > longestReadSidePixels ? longestReadSidePixels / longestSidePixels : 1;
  const upscale = naturalSize.widthPixels < upscaleBelowWidthPixels ? 2 : 1;
  const scale = Math.min(downscale * upscale, longestReadSidePixels / longestSidePixels);
  return {
    widthPixels: Math.max(1, Math.round(naturalSize.widthPixels * scale)),
    heightPixels: Math.max(1, Math.round(naturalSize.heightPixels * scale)),
  };
}

/**
 * Returns the text read from a picture as one line for the matcher: a meme breaks a phrase across
 * lines ("THE RED / WEDDING"), so every run of white space becomes one space, and the stray marks
 * the reader makes of picture edges (pipes, underscores, tildes) are dropped.
 */
export function tidyReadText(readText: string): string {
  return readText
    .replace(/[|_~=<>{}[\]\\]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** The longest picture address read: longer ones are data, not addresses. */
export const longestImageAddressCharacters = 4096;

/** Returns whether an address can be fetched to be read: http or https only. */
export function isReadableAddress(imageAddress: string): boolean {
  return /^https?:\/\//i.test(imageAddress);
}
