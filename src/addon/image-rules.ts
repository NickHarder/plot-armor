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

/** Returns whether an IPv4 dotted-quad host is loopback, private, link-local, CGNAT or unspecified. */
function isPrivateOrReservedIpv4(hostname: string): boolean {
  const octets = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(hostname);
  if (octets === null) return false;
  const firstOctet = Number(octets[1]);
  const secondOctet = Number(octets[2]);
  const thirdOctet = Number(octets[3]);
  const fourthOctet = Number(octets[4]);
  if (firstOctet > 255 || secondOctet > 255 || thirdOctet > 255 || fourthOctet > 255) {
    return true;
  }
  return (
    firstOctet === 0 ||
    firstOctet === 10 ||
    firstOctet === 127 ||
    (firstOctet === 100 && secondOctet >= 64 && secondOctet <= 127) ||
    (firstOctet === 169 && secondOctet === 254) ||
    (firstOctet === 172 && secondOctet >= 16 && secondOctet <= 31) ||
    (firstOctet === 192 && secondOctet === 168)
  );
}

/** Parses an IPv6 address (without brackets) into its eight 16-bit groups, or undefined if malformed. */
function parseIpv6Hextets(rawAddress: string): readonly number[] | undefined {
  const withoutZone = rawAddress.split("%")[0] ?? "";
  const doubleColonParts = withoutZone.split("::");
  if (doubleColonParts.length > 2) return undefined;
  const parseGroupList = (section: string): number[] | undefined => {
    if (section === "") return [];
    const groups = section.split(":");
    const parsed: number[] = [];
    for (const group of groups) {
      if (!/^[0-9a-f]{1,4}$/i.test(group)) return undefined;
      parsed.push(Number.parseInt(group, 16));
    }
    return parsed;
  };
  const leftGroups = parseGroupList(doubleColonParts[0] ?? "");
  if (leftGroups === undefined) return undefined;
  if (doubleColonParts.length === 1) {
    return leftGroups.length === 8 ? leftGroups : undefined;
  }
  const rightGroups = parseGroupList(doubleColonParts[1] ?? "");
  if (rightGroups === undefined) return undefined;
  const missingZeroCount = 8 - (leftGroups.length + rightGroups.length);
  if (missingZeroCount < 1) return undefined;
  return [...leftGroups, ...Array<number>(missingZeroCount).fill(0), ...rightGroups];
}

/** Returns whether a bracketed IPv6 host is loopback, private, link-local, unspecified or IPv4-mapped. */
function isPrivateOrReservedIpv6(bracketedHost: string): boolean {
  const hextets = parseIpv6Hextets(bracketedHost.slice(1, -1));
  if (hextets === undefined) return true;
  const firstHextet = hextets[0] ?? 0;
  const isAllZeroPrefix7 = hextets.slice(0, 7).every((group) => group === 0);
  const lastHextet = hextets[7] ?? 0;
  const isUnspecified = isAllZeroPrefix7 && lastHextet === 0;
  const isLoopback = isAllZeroPrefix7 && lastHextet === 1;
  const isUniqueLocal = (firstHextet & 0xfe00) === 0xfc00;
  const isLinkLocal = (firstHextet & 0xffc0) === 0xfe80;
  const isMulticast = (firstHextet & 0xff00) === 0xff00;
  const isIpv4Mapped =
    hextets.slice(0, 5).every((group) => group === 0) && (hextets[5] ?? 0) === 0xffff;
  return isUnspecified || isLoopback || isUniqueLocal || isLinkLocal || isMulticast || isIpv4Mapped;
}

/** Returns whether a hostname points to loopback, link-local, private or local-network space. */
function isBlockedImageHost(rawHostname: string): boolean {
  const normalizedHost = rawHostname.toLowerCase().replace(/\.+$/, "");
  if (normalizedHost === "") return true;
  if (
    normalizedHost === "localhost" ||
    normalizedHost.endsWith(".localhost") ||
    normalizedHost.endsWith(".local")
  ) {
    return true;
  }
  if (normalizedHost.startsWith("[") && normalizedHost.endsWith("]")) {
    return isPrivateOrReservedIpv6(normalizedHost);
  }
  return isPrivateOrReservedIpv4(normalizedHost);
}

/**
 * Returns whether an address can be fetched to be read: public https only, refusing private,
 * loopback, link-local and unspecified hosts. The test build alone may allow 127.0.0.1.
 */
export function isReadableAddress(imageAddress: string, allowLoopback = false): boolean {
  if (imageAddress.length === 0 || imageAddress.length > longestImageAddressCharacters) {
    return false;
  }
  let parsedAddress: URL; // set only when the address parses
  try {
    parsedAddress = new URL(imageAddress);
  } catch {
    return false;
  }
  if (parsedAddress.username !== "" || parsedAddress.password !== "") return false;
  if (
    allowLoopback &&
    (parsedAddress.protocol === "http:" || parsedAddress.protocol === "https:") &&
    parsedAddress.hostname === "127.0.0.1"
  ) {
    return true;
  }
  if (parsedAddress.protocol !== "https:") return false;
  return !isBlockedImageHost(parsedAddress.hostname);
}

/** Options for reading a fetched image response with redirect and size guards. */
export interface BoundedImageResponseOptions {
  readonly maxBytes?: number;
  readonly allowLoopback?: boolean;
  readonly abortController?: AbortController;
}

/**
 * Re-validates the final URL of a fetched image response against isReadableAddress(), checks its
 * image content type and declared size, and stream-reads its body so an oversized transfer aborts
 * immediately instead of buffering unbounded memory.
 */
export async function readBoundedImageResponse(
  response: Response,
  options: BoundedImageResponseOptions = {},
): Promise<Blob | undefined> {
  const maxBytes = options.maxBytes ?? largestReadBytes;
  const allowLoopback = options.allowLoopback ?? false;
  const abortAndCancel = async (): Promise<void> => {
    options.abortController?.abort();
    await response.body?.cancel().catch(() => undefined);
  };
  if (!response.ok || !isReadableAddress(response.url, allowLoopback)) {
    await abortAndCancel();
    return undefined;
  }
  const contentType =
    response.headers.get("content-type")?.split(";")[0]?.trim().toLowerCase() ?? "";
  if (!contentType.startsWith("image/")) {
    await abortAndCancel();
    return undefined;
  }
  const contentLengthHeader = response.headers.get("content-length");
  const declaredBytes = contentLengthHeader === null ? 0 : Number(contentLengthHeader);
  if (Number.isFinite(declaredBytes) && declaredBytes > maxBytes) {
    await abortAndCancel();
    return undefined;
  }
  if (response.body === null) return undefined;
  const reader = response.body.getReader();
  const chunks: Uint8Array<ArrayBuffer>[] = [];
  let receivedBytes = 0;
  try {
    while (true) {
      const readStep = await reader.read();
      if (readStep.done) break;
      const chunk = readStep.value;
      receivedBytes += chunk.byteLength;
      if (receivedBytes > maxBytes) {
        options.abortController?.abort();
        await reader.cancel().catch(() => undefined);
        return undefined;
      }
      chunks.push(new Uint8Array(chunk));
    }
  } finally {
    reader.releaseLock();
  }
  return new Blob(chunks, { type: contentType });
}
