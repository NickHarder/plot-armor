/**
 * The reference pictures' vectors (docs/ARCHITECTURE.md, "The image add-on", picture match): for
 * each title, a few dozen vectors of its posters and episode stills, computed weekly in CI from
 * TVmaze's images (pipeline/picture_references.ts), signed with the daily file's key, and
 * published beside it. Only the vectors are published, never the pictures. A picture on a page
 * matches a blocked title when it lies close enough to enough of that title's vectors.
 */
import { embeddingDimensionCount } from "./picture-embedding.ts";

/** Where the signed file is published, beside the daily file. */
export const pictureReferencesAddress =
  "https://nickharder.github.io/plot-armor-site/picture-references.json";

/** One title's vectors, each 512 signed bytes in base64. */
export interface TitlePictureReferences {
  readonly pack_id: string;
  readonly vectors: readonly string[];
}

/** The signed payload. */
export interface PictureReferencesPayload {
  readonly format_version: 1;
  readonly sequence: number;
  readonly for_date: string;
  readonly titles: readonly TitlePictureReferences[];
}

/** How close, as the cosine of the angle between two vectors, a reference must be to count. */
export const matchingCosineThreshold = 0.86;
/** How many of a title's references must be that close for a picture to match the title. */
export const leastCloseReferenceCount = 2;
/** The most vectors one title may carry. */
export const largestVectorCountPerTitle = 64;
/** The base64 length of one vector of 512 bytes. */
const vectorBase64Length = 684;

/** Returns whether a value is a well-formed payload. */
export function isPictureReferencesPayload(value: unknown): value is PictureReferencesPayload {
  if (typeof value !== "object" || value === null) return false;
  const payload = value as Partial<Record<keyof PictureReferencesPayload, unknown>>;
  return (
    payload.format_version === 1 &&
    typeof payload.sequence === "number" &&
    Number.isInteger(payload.sequence) &&
    typeof payload.for_date === "string" &&
    /^\d{4}-\d{2}-\d{2}$/.test(payload.for_date) &&
    Array.isArray(payload.titles) &&
    payload.titles.every((title: unknown) => {
      if (typeof title !== "object" || title === null) return false;
      const titleReferences = title as Partial<Record<keyof TitlePictureReferences, unknown>>;
      return (
        typeof titleReferences.pack_id === "string" &&
        /^[a-z0-9-]{1,100}$/.test(titleReferences.pack_id) &&
        Array.isArray(titleReferences.vectors) &&
        titleReferences.vectors.length <= largestVectorCountPerTitle &&
        titleReferences.vectors.every(
          (vector: unknown) =>
            typeof vector === "string" &&
            vector.length === vectorBase64Length &&
            /^[A-Za-z0-9+/]+=*$/.test(vector),
        )
      );
    })
  );
}

/**
 * Returns a unit vector as 512 signed bytes in base64: each value times 127, rounded. The cosine
 * between two vectors read back this way differs from the exact one by well under 0.01.
 */
export function encodeVector(unitVector: Float32Array): string {
  const signedBytes = new Int8Array(embeddingDimensionCount);
  for (let index = 0; index < embeddingDimensionCount; index += 1) {
    const scaledValue = Math.round((unitVector[index] ?? 0) * 127);
    signedBytes[index] = Math.max(-127, Math.min(127, scaledValue));
  }
  return btoa(String.fromCharCode(...new Uint8Array(signedBytes.buffer)));
}

/** Returns a vector read back from its base64, scaled to unit length. */
export function decodeVector(encodedVector: string): Float32Array {
  const unsignedBytes = Uint8Array.from(atob(encodedVector), (character) =>
    character.charCodeAt(0),
  );
  const signedBytes = new Int8Array(unsignedBytes.buffer);
  const vector = Float32Array.from(signedBytes, (signedByte) => signedByte / 127);
  const length = Math.hypot(...vector);
  return length === 0 ? vector : vector.map((value) => value / length);
}

/** Returns the cosine of the angle between two unit vectors. */
export function cosineOf(firstVector: Float32Array, secondVector: Float32Array): number {
  let dotProduct = 0;
  for (let index = 0; index < firstVector.length; index += 1) {
    dotProduct += (firstVector[index] ?? 0) * (secondVector[index] ?? 0);
  }
  return dotProduct;
}

/** One title's vectors, read back. */
export interface DecodedTitleReferences {
  readonly packId: string;
  readonly vectors: readonly Float32Array[];
}

/** Reads back the vectors of the titles in a payload. */
export function decodeTitleReferences(payload: PictureReferencesPayload): DecodedTitleReferences[] {
  return payload.titles.map((titleReferences) => ({
    packId: titleReferences.pack_id,
    vectors: titleReferences.vectors.map(decodeVector),
  }));
}

/** A picture's closest title: its pack and how close the nearest reference was. */
export interface PictureMatch {
  readonly packId: string;
  readonly closestCosine: number;
}

/**
 * Returns the title a picture matches: of the titles given, the one with the closest reference
 * among those with at least leastCloseReferenceCount references past the threshold; or undefined.
 */
export function bestPictureMatch(
  pictureVector: Float32Array,
  titles: readonly DecodedTitleReferences[],
): PictureMatch | undefined {
  let bestMatch: PictureMatch | undefined; // the closest qualifying title so far
  for (const titleReferences of titles) {
    const cosines = titleReferences.vectors.map((referenceVector) =>
      cosineOf(pictureVector, referenceVector),
    );
    const closeCount = cosines.filter((cosine) => cosine >= matchingCosineThreshold).length;
    if (closeCount < leastCloseReferenceCount) continue;
    const closestCosine = Math.max(...cosines);
    if (bestMatch === undefined || closestCosine > bestMatch.closestCosine) {
      bestMatch = { packId: titleReferences.packId, closestCosine };
    }
  }
  return bestMatch;
}
