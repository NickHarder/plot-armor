/**
 * What the image add-on keeps in its own chrome.storage.local: whether it reads text in pictures,
 * the pictures the person marked "Not a spoiler", and how many pictures it has read and blurred.
 * Nothing here is synced, and nothing names a page.
 */

/** Whether the add-on reads the text inside pictures; on unless the person turned it off. */
export const readTextInImagesStorageKey = "pai.readTextInImages";
/** Whether pictures are also matched by how they look (the beta); off unless the person turns it on. */
export const matchPicturesStorageKey = "pai.matchPictures";
/** Whether listed spoiler pictures (the community list) are blurred; on unless the person turned it off. */
export const matchFingerprintsStorageKey = "pai.matchFingerprints";
/** The last good signed community list of spoiler pictures, as its payload. */
export const memeFingerprintsStorageKey = "pai.memeFingerprints";
/** The last good signed picture references, as their payload. */
export const pictureReferencesStorageKey = "pai.pictureReferences";
/** Picture addresses the person marked "Not a spoiler", newest last. */
export const allowedImagesStorageKey = "pai.allowedImages";
/** How many pictures were read and how many blurred, since install. */
export const imageCountsStorageKey = "pai.imageCounts";

/** How many "Not a spoiler" pictures are kept; the oldest goes first. */
export const allowedImageLimit = 1000;

/** How many pictures were read and blurred. */
export interface ImageCounts {
  readonly readCount: number;
  readonly blurredCount: number;
}

/** Reads the counts from a storage read; anything malformed reads as none. */
export function imageCountsFrom(storedItems: Readonly<Record<string, unknown>>): ImageCounts {
  const stored = storedItems[imageCountsStorageKey] as
    | Partial<Record<keyof ImageCounts, unknown>>
    | undefined;
  const readCount = typeof stored?.readCount === "number" ? stored.readCount : 0;
  const blurredCount = typeof stored?.blurredCount === "number" ? stored.blurredCount : 0;
  return { readCount, blurredCount };
}

/** Reads the "Not a spoiler" pictures from a storage read; anything malformed reads as none. */
export function allowedImagesFrom(storedItems: Readonly<Record<string, unknown>>): string[] {
  const stored: unknown = storedItems[allowedImagesStorageKey];
  return Array.isArray(stored)
    ? stored.filter((imageAddress): imageAddress is string => typeof imageAddress === "string")
    : [];
}

/** Returns the list with one more picture, the oldest dropped past the limit. */
export function withAllowedImage(allowedImages: readonly string[], imageAddress: string): string[] {
  const withoutIt = allowedImages.filter((allowedImage) => allowedImage !== imageAddress);
  return [...withoutIt, imageAddress].slice(-allowedImageLimit);
}
