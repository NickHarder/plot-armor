/**
 * The messages inside the image add-on: the content script asks the worker to check a picture, the
 * worker asks the offscreen document to read it, and each side checks what it receives (trust
 * boundary TB-09). Only the picture's address and the page's host name cross; never the page's text.
 */
import { type ActiveTermSet, isActiveTermSet } from "../packs/active-term-set.ts";
import { longestImageAddressCharacters } from "./image-rules.ts";
import { isFingerprintText } from "./meme-fingerprints.ts";

/** The content script's question: may this picture be shown? */
export interface CheckImageRequest {
  readonly kind: "pai/check-image";
  readonly imageAddress: string;
  readonly pageHostname: string;
}

/** The content script's question, before any picture: are pictures to be read on this site? */
export interface PageStateRequest {
  readonly kind: "pai/page-state";
  readonly pageHostname: string;
}

/** The answer: whether to read pictures, and a key that changes when what they are judged by does. */
export interface PageState {
  readonly kind: "pai/page-state-answer";
  readonly isActive: boolean;
  readonly stateKey: string;
}

/**
 * Why a picture is blurred: the term read in it ("text"), the title it looks like ("look", the
 * picture match, whose term is the title), or a listed spoiler picture it is a copy of
 * ("fingerprint", the community list, whose term is the title), with its pack and the pack's title.
 */
export interface ImageMatch {
  readonly by: "text" | "look" | "fingerprint";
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

/** A blocked title's listed spoiler pictures, as fingerprints, from the community list. */
export interface TitleFingerprintsForMatching {
  readonly packId: string;
  readonly fingerprints: readonly string[];
}

/**
 * The worker's question to the offscreen document: is this picture a listed spoiler picture of
 * these titles; read it against these terms; and, when the picture match is on, compare it with
 * these titles' references.
 */
export interface ReadImageRequest {
  readonly kind: "pai/read-image";
  readonly imageAddress: string;
  readonly activeTermSet: ActiveTermSet;
  /** Whether the picture's text is read; the terms come either way, for the titles' names. */
  readonly readsText: boolean;
  readonly titleReferences: readonly TitleReferencesForMatching[];
  readonly titleFingerprints: readonly TitleFingerprintsForMatching[];
}

/** The content script's note that the person marked a picture "Not a spoiler". */
export interface AllowImageRequest {
  readonly kind: "pai/allow-image";
  readonly imageAddress: string;
}

/**
 * The content script's question, from the hover card's "Ask AI": does this blurred picture spoil
 * this title? The worker passes it on to the offscreen document as "pai/ask-ai-offscreen".
 */
export interface AskAiRequest {
  readonly kind: "pai/ask-ai" | "pai/ask-ai-offscreen";
  readonly imageAddress: string;
  readonly title: string;
}

/**
 * The content script's question: can the on-device AI be asked here? The worker passes it on to
 * the offscreen document as "pai/ai-availability-offscreen", since the model is reached only from
 * a document.
 */
export interface AiAvailabilityRequest {
  readonly kind: "pai/ai-availability" | "pai/ai-availability-offscreen";
}

/** Returns whether a value is a string of at most this many characters. */
function isShortString(value: unknown, longestCharacters: number): value is string {
  return typeof value === "string" && value.length <= longestCharacters;
}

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

/** Returns whether a message is a well-formed page state request. */
export function isPageStateRequest(message: unknown): message is PageStateRequest {
  if (typeof message !== "object" || message === null) return false;
  const request = message as Partial<Record<keyof PageStateRequest, unknown>>;
  return request.kind === "pai/page-state" && isShortString(request.pageHostname, 253);
}

/** Returns whether an answer is a page's state. */
export function isPageState(answer: unknown): answer is PageState {
  if (typeof answer !== "object" || answer === null) return false;
  const pageState = answer as Partial<Record<keyof PageState, unknown>>;
  return (
    pageState.kind === "pai/page-state-answer" &&
    typeof pageState.isActive === "boolean" &&
    typeof pageState.stateKey === "string"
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
    typeof request.readsText === "boolean" &&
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
    ) &&
    Array.isArray(request.titleFingerprints) &&
    request.titleFingerprints.every(
      (titleFingerprints: unknown) =>
        typeof titleFingerprints === "object" &&
        titleFingerprints !== null &&
        typeof (titleFingerprints as { packId?: unknown }).packId === "string" &&
        Array.isArray((titleFingerprints as { fingerprints?: unknown }).fingerprints) &&
        (titleFingerprints as { fingerprints: unknown[] }).fingerprints.every(isFingerprintText),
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
    (verdict.match.by === "text" ||
      verdict.match.by === "look" ||
      verdict.match.by === "fingerprint") &&
    typeof verdict.match.term === "string" &&
    typeof verdict.match.packId === "string" &&
    typeof verdict.match.title === "string"
  );
}

/** Returns whether a message is a well-formed "Ask AI" question, of the given kind. */
export function isAskAiRequest(
  message: unknown,
  kind: AskAiRequest["kind"],
): message is AskAiRequest {
  if (typeof message !== "object" || message === null) return false;
  const request = message as Partial<Record<keyof AskAiRequest, unknown>>;
  return (
    request.kind === kind &&
    isShortString(request.imageAddress, longestImageAddressCharacters) &&
    isShortString(request.title, 200) &&
    request.title.length > 0
  );
}

/** Returns whether a message asks whether the on-device AI can be asked, of the given kind. */
export function isAiAvailabilityRequest(
  message: unknown,
  kind: AiAvailabilityRequest["kind"],
): message is AiAvailabilityRequest {
  return (
    typeof message === "object" && message !== null && (message as { kind?: unknown }).kind === kind
  );
}
