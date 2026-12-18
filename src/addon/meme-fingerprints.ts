/**
 * The community list of spoiler pictures (docs/ARCHITECTURE.md, "The image add-on"): known
 * spoiler memes and stills, each kept only as a fingerprint of 64 bits, submitted by pull request
 * to the public packs repository, checked in the daily run and signed with the daily file's key.
 * A picture on a page whose fingerprint lies within a few bits of a listed one, for a blocked
 * title, blurs. The fingerprint is a difference hash: the picture shrunk to 9 by 8 grey pixels, one
 * bit for each pair of neighbours in a row, set when the left is brighter. It survives resizing,
 * recompression and small edits, and says nothing about what the picture shows.
 */

/** Where the signed list is published, beside the daily file. */
export const memeFingerprintsAddress =
  "https://nickharder.github.io/plot-armor-site/meme-fingerprints.json";

/** The shrunk picture a fingerprint is made from: 9 grey pixels wide, 8 high. */
export const fingerprintWidthPixels = 9;
/** The shrunk picture's height. */
export const fingerprintHeightPixels = 8;
/** How many bits two fingerprints may differ by and still name the same picture. */
export const matchingBitDistanceLimit = 6;
/** The fewest set bits a listed fingerprint may have: a flat picture has almost none, and would match every flat picture. */
export const leastSetBitCount = 8;
/** The most set bits a listed fingerprint may have, for the same reason. */
export const mostSetBitCount = 56;
/** The most fingerprints one title may carry. */
export const largestFingerprintCountPerTitle = 200;

/** One title's fingerprints, each 16 lower-case hexadecimal digits. */
export interface TitleFingerprints {
  readonly pack_id: string;
  readonly fingerprints: readonly string[];
}

/** The signed payload. */
export interface MemeFingerprintsPayload {
  readonly format_version: 1;
  readonly sequence: number;
  readonly for_date: string;
  readonly titles: readonly TitleFingerprints[];
}

/** Returns whether a value is a fingerprint as the list writes it. */
export function isFingerprintText(value: unknown): value is string {
  return typeof value === "string" && /^[0-9a-f]{16}$/.test(value);
}

/** Returns how many bits of a fingerprint are set. */
export function setBitCountOf(fingerprint: string): number {
  let setBitCount = 0;
  for (const hexDigit of fingerprint) {
    const digitValue = Number.parseInt(hexDigit, 16);
    setBitCount +=
      (digitValue & 1) +
      ((digitValue >> 1) & 1) +
      ((digitValue >> 2) & 1) +
      ((digitValue >> 3) & 1);
  }
  return setBitCount;
}

/** Returns whether a fingerprint is specific enough to be listed: neither nearly flat nor nearly full. */
export function isSpecificFingerprint(fingerprint: string): boolean {
  if (!isFingerprintText(fingerprint)) return false;
  const setBitCount = setBitCountOf(fingerprint);
  return setBitCount >= leastSetBitCount && setBitCount <= mostSetBitCount;
}

/** Returns how many bits two fingerprints differ by. */
export function bitDistanceOf(firstFingerprint: string, secondFingerprint: string): number {
  let bitDistance = 0;
  for (let digitIndex = 0; digitIndex < firstFingerprint.length; digitIndex += 1) {
    const differingBits =
      Number.parseInt(firstFingerprint[digitIndex] ?? "0", 16) ^
      Number.parseInt(secondFingerprint[digitIndex] ?? "0", 16);
    bitDistance += setBitCountOf(differingBits.toString(16));
  }
  return bitDistance;
}

/**
 * Returns the fingerprint of a picture shrunk to 9 by 8 pixels, given as RGBA bytes row by row
 * (what a canvas's getImageData gives): each pixel's grey is its luma, and each bit, read row by
 * row, is set when a pixel is brighter than its right-hand neighbour.
 */
export function fingerprintOfShrunkPixels(rgbaBytes: Uint8ClampedArray): string {
  const greyValues: number[] = [];
  for (
    let pixelIndex = 0;
    pixelIndex < fingerprintWidthPixels * fingerprintHeightPixels;
    pixelIndex += 1
  ) {
    const byteIndex = pixelIndex * 4;
    greyValues.push(
      0.299 * (rgbaBytes[byteIndex] ?? 0) +
        0.587 * (rgbaBytes[byteIndex + 1] ?? 0) +
        0.114 * (rgbaBytes[byteIndex + 2] ?? 0),
    );
  }
  const bits: number[] = [];
  for (let rowIndex = 0; rowIndex < fingerprintHeightPixels; rowIndex += 1) {
    for (let columnIndex = 0; columnIndex < fingerprintWidthPixels - 1; columnIndex += 1) {
      const leftGrey = greyValues[rowIndex * fingerprintWidthPixels + columnIndex] ?? 0;
      const rightGrey = greyValues[rowIndex * fingerprintWidthPixels + columnIndex + 1] ?? 0;
      bits.push(leftGrey > rightGrey ? 1 : 0);
    }
  }
  const hexDigits: string[] = [];
  for (let nibbleIndex = 0; nibbleIndex < 16; nibbleIndex += 1) {
    const nibbleBits = bits.slice(nibbleIndex * 4, nibbleIndex * 4 + 4);
    const nibbleValue = nibbleBits.reduce((value, bit) => value * 2 + bit, 0);
    hexDigits.push(nibbleValue.toString(16));
  }
  return hexDigits.join("");
}

/** Returns the fingerprint of a decoded picture, shrunk on a canvas of this document. */
export function fingerprintOfPicture(picture: CanvasImageSource): string | undefined {
  const shrinkingCanvas = new OffscreenCanvas(fingerprintWidthPixels, fingerprintHeightPixels);
  const drawingContext = shrinkingCanvas.getContext("2d", { willReadFrequently: true });
  if (drawingContext === null) return undefined;
  drawingContext.imageSmoothingEnabled = true;
  drawingContext.imageSmoothingQuality = "high";
  drawingContext.drawImage(picture, 0, 0, fingerprintWidthPixels, fingerprintHeightPixels);
  const shrunkPixels = drawingContext.getImageData(
    0,
    0,
    fingerprintWidthPixels,
    fingerprintHeightPixels,
  );
  return fingerprintOfShrunkPixels(shrunkPixels.data);
}

/** Returns whether a value is a well-formed payload. */
export function isMemeFingerprintsPayload(value: unknown): value is MemeFingerprintsPayload {
  if (typeof value !== "object" || value === null) return false;
  const payload = value as Partial<Record<keyof MemeFingerprintsPayload, unknown>>;
  return (
    payload.format_version === 1 &&
    typeof payload.sequence === "number" &&
    Number.isInteger(payload.sequence) &&
    typeof payload.for_date === "string" &&
    /^\d{4}-\d{2}-\d{2}$/.test(payload.for_date) &&
    Array.isArray(payload.titles) &&
    payload.titles.every((title: unknown) => {
      if (typeof title !== "object" || title === null) return false;
      const titleFingerprints = title as Partial<Record<keyof TitleFingerprints, unknown>>;
      return (
        typeof titleFingerprints.pack_id === "string" &&
        /^[a-z0-9-]{1,100}$/.test(titleFingerprints.pack_id) &&
        Array.isArray(titleFingerprints.fingerprints) &&
        titleFingerprints.fingerprints.length <= largestFingerprintCountPerTitle &&
        titleFingerprints.fingerprints.every(isSpecificFingerprint)
      );
    })
  );
}

/** A picture's listed title and how many bits it was from the closest listed fingerprint. */
export interface FingerprintMatch {
  readonly packId: string;
  readonly bitDistance: number;
}

/** Returns the title whose listed fingerprint is closest to the picture's, within the limit; or undefined. */
export function bestFingerprintMatch(
  pictureFingerprint: string,
  titles: readonly { readonly packId: string; readonly fingerprints: readonly string[] }[],
): FingerprintMatch | undefined {
  let bestMatch: FingerprintMatch | undefined; // the closest listed picture so far
  for (const titleFingerprints of titles) {
    for (const listedFingerprint of titleFingerprints.fingerprints) {
      const bitDistance = bitDistanceOf(pictureFingerprint, listedFingerprint);
      if (bitDistance > matchingBitDistanceLimit) continue;
      if (bestMatch === undefined || bitDistance < bestMatch.bitDistance) {
        bestMatch = { packId: titleFingerprints.packId, bitDistance };
      }
    }
  }
  return bestMatch;
}
