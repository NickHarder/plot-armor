/**
 * The daily download (docs/ARCHITECTURE.md, the daily signed download; DV-11): one file holding a
 * payload and its ECDSA P-256 signature. The service worker uses a payload only if the signature
 * verifies with the bundled public key, its sequence is newer than the last good one, and it
 * passes the schema, which allows a title, a genre, a pack and a Wikidata id per suggestion and
 * nothing else (SEC-02, SEC-03), plus the generated packs of the day, each a valid auto pack
 * (packs/schema.json). Anything else is refused, and the last good file stays. A top-level key of
 * the payload this version does not know is ignored, so a later release can add to the file
 * without cutting installed versions off (RL-07); the objects already in it keep their exact shape.
 */
import { validatePack } from "../packs/validate.ts";

/**
 * Where the daily file is published: GitHub Pages of the public site repository
 * NickHarder/plot-armor-site, which the private code repository's daily workflow pushes to.
 */
export const dailyBundleAddress = "https://nickharder.github.io/plot-armor-site/daily.json";

/** One trending suggestion, as the extension receives it. */
export interface DailySuggestion {
  readonly title: string;
  readonly genre: "tv" | "film";
  readonly pack: string | null;
  readonly wikidata_id: string;
}

/** The signed payload. */
export interface DailyPayload {
  readonly format_version: 2;
  readonly sequence: number;
  readonly for_date: string;
  readonly trending: readonly DailySuggestion[];
  /** The day's generated packs, each in the pack schema's shape with the auto badge. */
  readonly packs: readonly unknown[];
  /**
   * The reviewed community packs, under their own key: version 0.1.0 refuses a whole file whose
   * `packs` holds anything but auto packs, and ignores a key it does not know (PK-15).
   */
  readonly community_packs?: readonly unknown[];
}

/** The verdict on a downloaded file. */
export type DailyVerdict =
  | { readonly accepted: true; readonly payload: DailyPayload }
  | { readonly accepted: false; readonly reason: string };

const signatureAlgorithm = { name: "ECDSA", hash: "SHA-256" } as const;
const longestTitleLength = 200;
const mostPacks = 50;
const mostCommunityPacks = 200;

/** Returns whether a value has every one of these keys. */
function hasKeys(value: object, keys: readonly string[]): boolean {
  const valueKeys = Object.keys(value);
  return keys.every((key) => valueKeys.includes(key));
}

/** Returns whether a value has exactly these keys. */
function hasExactKeys(value: object, keys: readonly string[]): boolean {
  const valueKeys = Object.keys(value);
  return valueKeys.length === keys.length && keys.every((key) => valueKeys.includes(key));
}

/** Returns whether a value is one suggestion with only the allowed fields. */
function isDailySuggestion(value: unknown): value is DailySuggestion {
  if (typeof value !== "object" || value === null) return false;
  const fields = value as Record<string, unknown>;
  return (
    hasExactKeys(value, ["title", "genre", "pack", "wikidata_id"]) &&
    typeof fields.title === "string" &&
    fields.title.length <= longestTitleLength &&
    !/[<>]/.test(fields.title) &&
    (fields.genre === "tv" || fields.genre === "film") &&
    (fields.pack === null ||
      (typeof fields.pack === "string" && /^[a-z0-9]+(-[a-z0-9]+)*$/.test(fields.pack))) &&
    typeof fields.wikidata_id === "string" &&
    /^Q[1-9][0-9]*$/.test(fields.wikidata_id)
  );
}

/** Returns whether a value is a valid pack of this quality. */
function isPackOfQuality(value: unknown, quality: "auto" | "community"): boolean {
  try {
    return validatePack(value).quality === quality;
  } catch {
    return false;
  }
}

/** Returns the valid community packs of a payload; a broken one is left out, never the file. */
export function communityPackDataOf(payload: DailyPayload): unknown[] {
  const communityPacks: unknown = payload.community_packs;
  if (!Array.isArray(communityPacks)) return [];
  return communityPacks
    .slice(0, mostCommunityPacks)
    .filter((packData: unknown) => isPackOfQuality(packData, "community"));
}

/** Returns whether a parsed payload passes the schema. */
export function isDailyPayload(value: unknown): value is DailyPayload {
  if (typeof value !== "object" || value === null) return false;
  const fields = value as Record<string, unknown>;
  return (
    hasKeys(value, ["format_version", "sequence", "for_date", "trending", "packs"]) &&
    fields.format_version === 2 &&
    Number.isSafeInteger(fields.sequence) &&
    typeof fields.for_date === "string" &&
    /^\d{4}-\d{2}-\d{2}$/.test(fields.for_date) &&
    Array.isArray(fields.trending) &&
    fields.trending.length <= 50 &&
    fields.trending.every(isDailySuggestion) &&
    Array.isArray(fields.packs) &&
    fields.packs.length <= mostPacks &&
    fields.packs.every((packData: unknown) => isPackOfQuality(packData, "auto"))
  );
}

/** Decodes base64 into bytes. */
function bytesFromBase64(encoded: string): Uint8Array<ArrayBuffer> {
  const binaryText = atob(encoded);
  return Uint8Array.from(binaryText, (character) => character.charCodeAt(0));
}

/** A signed file's payload text once its signature verified, or why it was refused. */
export type SignedFileVerdict =
  | { readonly verified: true; readonly payloadText: string }
  | { readonly verified: false; readonly reason: string };

/**
 * Checks a signed file (a payload's text and an ECDSA P-256 signature over it, as
 * pipeline/sign.ts writes it) and returns the payload's text, or why it was refused. The daily
 * file and the image add-on's picture references are both signed this way, with the same key.
 */
export async function verifySignedFile(
  bundleText: string,
  publicKey: JsonWebKey | undefined,
): Promise<SignedFileVerdict> {
  if (publicKey === undefined) return { verified: false, reason: "no public key is bundled" };
  let bundle: unknown; // parsed once below; a file that is not JSON is refused
  try {
    bundle = JSON.parse(bundleText);
  } catch {
    return { verified: false, reason: "the file is not JSON" };
  }
  if (
    typeof bundle !== "object" ||
    bundle === null ||
    !hasExactKeys(bundle, ["payload", "signature"])
  ) {
    return { verified: false, reason: "the file is not a payload and a signature" };
  }
  const { payload, signature } = bundle as Record<string, unknown>;
  if (typeof payload !== "string" || typeof signature !== "string") {
    return { verified: false, reason: "the payload or the signature is not text" };
  }
  let isSignatureValid = false; // stays false if the key or the signature cannot be read
  try {
    const verifyingKey = await crypto.subtle.importKey(
      "jwk",
      publicKey,
      { name: "ECDSA", namedCurve: "P-256" },
      false,
      ["verify"],
    );
    isSignatureValid = await crypto.subtle.verify(
      signatureAlgorithm,
      verifyingKey,
      bytesFromBase64(signature),
      new TextEncoder().encode(payload),
    );
  } catch {
    isSignatureValid = false;
  }
  if (!isSignatureValid) return { verified: false, reason: "the signature does not verify" };
  return { verified: true, payloadText: payload };
}

/** Checks a downloaded file and returns its payload, or why it was refused. */
export async function acceptDailyBundle(
  bundleText: string,
  publicKey: JsonWebKey | undefined,
  lastGoodSequence: number,
): Promise<DailyVerdict> {
  const signedFileVerdict = await verifySignedFile(bundleText, publicKey);
  if (!signedFileVerdict.verified) return { accepted: false, reason: signedFileVerdict.reason };
  const payload = signedFileVerdict.payloadText;
  let parsedPayload: unknown; // the signed text, parsed only after the signature verified
  try {
    parsedPayload = JSON.parse(payload);
  } catch {
    return { accepted: false, reason: "the payload is not JSON" };
  }
  if (!isDailyPayload(parsedPayload))
    return { accepted: false, reason: "the payload fails the schema" };
  if (parsedPayload.sequence <= lastGoodSequence)
    return { accepted: false, reason: "the sequence is not newer" };
  // Only the fields this version reads are kept: a key added by a later release stays in the file.
  const keptPayload: DailyPayload = {
    format_version: parsedPayload.format_version,
    sequence: parsedPayload.sequence,
    for_date: parsedPayload.for_date,
    trending: parsedPayload.trending,
    packs: parsedPayload.packs,
    community_packs: communityPackDataOf(parsedPayload),
  };
  return { accepted: true, payload: keptPayload };
}
