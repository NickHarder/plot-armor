/**
 * The messages inside the image add-on: the content script asks the worker to check a picture, the
 * worker asks the offscreen document to read it, and each side checks what it receives (trust
 * boundary TB-09). Only the picture's address and the page's host name cross; never the page's text.
 */
import { type ActiveTermSet, isActiveTermSet } from "../packs/active-term-set.ts";

/** The content script's question: may this picture be shown? */
export interface CheckImageRequest {
  readonly kind: "pai/check-image";
  readonly imageAddress: string;
  readonly pageHostname: string;
}

/**
 * Why a picture is blurred: the term read in it ("text"), or the title it looks like ("look", the
 * picture match, whose term is the title), with its pack and the pack's title.
 */
export interface ImageMatch {
  readonly by: "text" | "look";
  readonly term: string;
  readonly packId: string;
  readonly title: string;
}

/** The answer: blur with a reason, clear, or stand down (Plot Armor absent, paused or empty). */
export type ImageVerdict =
  | { readonly kind: "blur"; readonly match: ImageMatch }
  | { readonly kind: "clear" }
  | { readonly kind: "stand-down" };

/** A blocked title's reference vectors, as the picture matcher reads them. */
export interface TitleReferencesForMatching {
  readonly packId: string;
  readonly vectors: readonly string[];
}

/**
 * The worker's question to the offscreen document: read this picture against these terms, and,
 * when the picture match is on, compare it with these titles' references.
 */
export interface ReadImageRequest {
  readonly kind: "pai/read-image";
  readonly imageAddress: string;
  readonly activeTermSet: ActiveTermSet;
  readonly titleReferences: readonly TitleReferencesForMatching[];
}

/** The content script's note that the person marked a picture "Not a spoiler". */
export interface AllowImageRequest {
  readonly kind: "pai/allow-image";
  readonly imageAddress: string;
}

/** Returns whether a value is a string of at most this many characters. */
function isShortString(value: unknown, longestCharacters: number): value is string {
  return typeof value === "string" && value.length <= longestCharacters;
}

/** The longest picture address read: longer ones are data, not addresses. */
const longestImageAddressCharacters = 4096;

/** Returns whether a message is a well-formed check request. */
export function isCheckImageRequest(message: unknown): message is CheckImageRequest {
  if (typeof message !== "object" || message === null) return false;
  const request = message as Partial<Record<keyof CheckImageRequest, unknown>>;
  return (
    request.kind === "pai/check-image" &&
    isShortString(request.imageAddress, longestImageAddressCharacters) &&
    isShortString(request.pageHostname, 253)
  );
}

/** Returns whether a message is a well-formed read request. */
export function isReadImageRequest(message: unknown): message is ReadImageRequest {
  if (typeof message !== "object" || message === null) return false;
  const request = message as Partial<Record<keyof ReadImageRequest, unknown>>;
  return (
    request.kind === "pai/read-image" &&
    isShortString(request.imageAddress, longestImageAddressCharacters) &&
    isActiveTermSet(request.activeTermSet) &&
    Array.isArray(request.titleReferences) &&
    request.titleReferences.every(
      (titleReferences: unknown) =>
        typeof titleReferences === "object" &&
        titleReferences !== null &&
        typeof (titleReferences as { packId?: unknown }).packId === "string" &&
        Array.isArray((titleReferences as { vectors?: unknown }).vectors) &&
        (titleReferences as { vectors: unknown[] }).vectors.every(
          (vector) => typeof vector === "string",
        ),
    )
  );
}

/** Returns whether a message is a well-formed "Not a spoiler" note. */
export function isAllowImageRequest(message: unknown): message is AllowImageRequest {
  if (typeof message !== "object" || message === null) return false;
  const request = message as Partial<Record<keyof AllowImageRequest, unknown>>;
  return (
    request.kind === "pai/allow-image" &&
    isShortString(request.imageAddress, longestImageAddressCharacters)
  );
}

/** Returns whether a value is a verdict the content script can act on. */
export function isImageVerdict(value: unknown): value is ImageVerdict {
  if (typeof value !== "object" || value === null) return false;
  const verdict = value as { kind?: unknown; match?: Partial<Record<keyof ImageMatch, unknown>> };
  if (verdict.kind === "clear" || verdict.kind === "stand-down") return true;
  return (
    verdict.kind === "blur" &&
    typeof verdict.match === "object" &&
    verdict.match !== null &&
    (verdict.match.by === "text" || verdict.match.by === "look") &&
    typeof verdict.match.term === "string" &&
    typeof verdict.match.packId === "string" &&
    typeof verdict.match.title === "string"
  );
}
