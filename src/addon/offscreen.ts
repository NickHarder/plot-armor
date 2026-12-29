/**
 * The image add-on's offscreen document (docs/ARCHITECTURE.md, "The image add-on"): it fetches a
 * picture, scales it, reads the text in it with Tesseract (bundled with the add-on: the engine, its
 * WebAssembly and the English model, so nothing is downloaded while browsing) and matches that text
 * with Plot Armor's own matcher. With the picture match on, a picture whose text names nothing is
 * also turned into a vector by CLIP's image encoder (bundled) and compared with the blocked titles'
 * reference vectors. Before either, a picture is checked against the blocked titles' listed
 * spoiler pictures (the community list) by its fingerprint. It is also where a hover card's
 * "Ask AI" reaches Chrome's on-device model, which a worker cannot reach. One picture is read at a time; each address is read once and its text and
 * vector remembered for the rest of the session, so a picture seen again costs only a match.
 */
import { createWorker, OEM, type Worker as TesseractWorker } from "tesseract.js";
import { buildMatcher, type Matcher } from "../matcher/matcher.ts";
import type { ActiveTermSet } from "../packs/active-term-set.ts";
import {
  isReadableAddress,
  isWorthReading,
  largestReadBytes,
  readBoundedImageResponse,
  readingSizeOf,
  tidyReadText,
} from "./image-rules.ts";
import { bestFingerprintMatch, fingerprintOfPicture } from "./meme-fingerprints.ts";
import {
  type ImageVerdict,
  isAiAvailabilityRequest,
  isAskAiRequest,
  isReadImageRequest,
  type TitleFingerprintsForMatching,
  type TitleReferencesForMatching,
} from "./messages.ts";
import {
  askWhetherPictureSpoils,
  languageModelOf,
  type OnDeviceAiAnswer,
  onDeviceAiAvailabilityOf,
} from "./on-device-ai.ts";
import { createPictureEmbedder, type PictureEmbedder } from "./picture-embedding.ts";
import {
  bestPictureMatch,
  type DecodedTitleReferences,
  decodeVector,
} from "./picture-references.ts";

/** Compiled in by scripts/build_addon.ts; true only in the local test build for 127.0.0.1 fixtures. */
declare const ALLOW_LOOPBACK_PICTURES: boolean;

const allowLoopbackPictures =
  typeof ALLOW_LOOPBACK_PICTURES === "boolean" && ALLOW_LOOPBACK_PICTURES;

/** How many pictures' text is remembered; the oldest is forgotten first. */
const rememberedTextLimit = 2000;

const readTextByAddress = new Map<string, string>();
const vectorByAddress = new Map<string, Float32Array | null>(); // null: not a readable picture
const fingerprintByAddress = new Map<string, string | null>(); // null: not a readable picture
const decodedReferencesByVectors = new Map<readonly string[], DecodedTitleReferences>();
let pictureEmbedder: Promise<PictureEmbedder> | undefined; // loaded on the first picture match
let tesseractWorker: Promise<TesseractWorker> | undefined; // made on the first picture
let readingQueue: Promise<unknown> = Promise.resolve(); // one picture is read at a time
let matcherTermSetText = ""; // the term set the current matcher was built from, as JSON
let currentMatcher: Matcher | undefined;

/** Returns the reader, making it the first time from the files bundled under ocr/. */
function readerOf(): Promise<TesseractWorker> {
  tesseractWorker ??= createWorker("eng", OEM.LSTM_ONLY, {
    workerPath: chrome.runtime.getURL("ocr/worker.min.js"),
    corePath: chrome.runtime.getURL("ocr/core"),
    langPath: chrome.runtime.getURL("ocr/lang"),
    workerBlobURL: false,
    cacheMethod: "none",
    gzip: true,
  });
  return tesseractWorker;
}

/** Returns the picture encoder, loading it the first time from the files bundled under picture/. */
function embedderOf(): Promise<PictureEmbedder> {
  pictureEmbedder ??= createPictureEmbedder(
    chrome.runtime.getURL("picture/encoder.onnx"),
    chrome.runtime.getURL("picture/"),
  );
  return pictureEmbedder;
}

/** Forgets the oldest entry of a map past a limit. */
function forgetOldestPast<Key, Value>(map: Map<Key, Value>, limit: number): void {
  if (map.size <= limit) return;
  const oldestKey = map.keys().next().value;
  if (oldestKey !== undefined) map.delete(oldestKey);
}

/** Returns the picture's vector, computed once per address; null when it cannot be read. */
async function rememberedVectorOf(imageAddress: string): Promise<Float32Array | null> {
  const rememberedVector = vectorByAddress.get(imageAddress);
  if (rememberedVector !== undefined) return rememberedVector;
  const embedding = readingQueue.then(async () => {
    const picture = await fetchPicture(imageAddress);
    if (picture === undefined) return null;
    const vector = await (await embedderOf()).embed(picture);
    picture.close();
    return vector;
  });
  readingQueue = embedding.catch(() => null);
  const vector = await embedding.catch(() => null);
  vectorByAddress.set(imageAddress, vector);
  forgetOldestPast(vectorByAddress, rememberedTextLimit);
  return vector;
}

/** Returns the picture's fingerprint, computed once per address; null when it cannot be read. */
async function rememberedFingerprintOf(imageAddress: string): Promise<string | null> {
  const rememberedFingerprint = fingerprintByAddress.get(imageAddress);
  if (rememberedFingerprint !== undefined) return rememberedFingerprint;
  const fingerprinting = readingQueue.then(async () => {
    const picture = await fetchPicture(imageAddress);
    if (picture === undefined) return null;
    const fingerprint = fingerprintOfPicture(picture) ?? null;
    picture.close();
    return fingerprint;
  });
  readingQueue = fingerprinting.catch(() => null);
  const fingerprint = await fingerprinting.catch(() => null);
  fingerprintByAddress.set(imageAddress, fingerprint);
  forgetOldestPast(fingerprintByAddress, rememberedTextLimit);
  return fingerprint;
}

/** Returns titles' references read back, decoding each title's vectors once. */
function decodedReferencesOf(
  titleReferences: readonly TitleReferencesForMatching[],
): DecodedTitleReferences[] {
  return titleReferences.map((oneTitle) => {
    const cacheKey = [...decodedReferencesByVectors.keys()].find(
      (vectors) => vectors.length === oneTitle.vectors.length && vectors[0] === oneTitle.vectors[0],
    );
    const cached = cacheKey === undefined ? undefined : decodedReferencesByVectors.get(cacheKey);
    if (cached !== undefined && cached.packId === oneTitle.packId) return cached;
    const decoded = { packId: oneTitle.packId, vectors: oneTitle.vectors.map(decodeVector) };
    decodedReferencesByVectors.set(oneTitle.vectors, decoded);
    forgetOldestPast(decodedReferencesByVectors, 200);
    return decoded;
  });
}

/** Returns a matcher for this term set, built again only when the set changed. */
function matcherFor(activeTermSet: ActiveTermSet): Matcher {
  const termSetText = JSON.stringify(activeTermSet);
  if (currentMatcher === undefined || termSetText !== matcherTermSetText) {
    matcherTermSetText = termSetText;
    currentMatcher = buildMatcher(activeTermSet);
  }
  return currentMatcher;
}

/** Fetches and decodes a picture; undefined when it cannot be fetched, is too large or too small. */
async function fetchPicture(imageAddress: string): Promise<ImageBitmap | undefined> {
  if (!isReadableAddress(imageAddress, allowLoopbackPictures)) return undefined;
  const abortController = new AbortController();
  const response = await fetch(imageAddress, {
    credentials: "omit",
    cache: "force-cache",
    signal: abortController.signal,
  });
  const pictureBlob = await readBoundedImageResponse(response, {
    maxBytes: largestReadBytes,
    allowLoopback: allowLoopbackPictures,
    abortController,
  });
  if (pictureBlob === undefined) return undefined;
  const picture = await createImageBitmap(pictureBlob);
  if (!isWorthReading(picture.width, picture.height)) {
    picture.close();
    return undefined;
  }
  return picture;
}

/** Reads the text in one picture, or "" when it has none or cannot be read. */
async function readPicture(imageAddress: string): Promise<string> {
  const picture = await fetchPicture(imageAddress);
  if (picture === undefined) return "";
  const readingSize = readingSizeOf({ widthPixels: picture.width, heightPixels: picture.height });
  const readingCanvas = document.createElement("canvas");
  readingCanvas.width = readingSize.widthPixels;
  readingCanvas.height = readingSize.heightPixels;
  const drawingContext = readingCanvas.getContext("2d");
  if (drawingContext === null) return "";
  drawingContext.drawImage(picture, 0, 0, readingSize.widthPixels, readingSize.heightPixels);
  picture.close();
  const reader = await readerOf();
  const recognition = await reader.recognize(readingCanvas);
  return tidyReadText(recognition.data.text);
}

/** Returns the picture's text, read once per address and then remembered. */
async function rememberedTextOf(imageAddress: string): Promise<string> {
  const rememberedText = readTextByAddress.get(imageAddress);
  if (rememberedText !== undefined) return rememberedText;
  const reading = readingQueue.then(() => readPicture(imageAddress).catch(() => ""));
  readingQueue = reading;
  const readText = await reading;
  readTextByAddress.set(imageAddress, readText);
  forgetOldestPast(readTextByAddress, rememberedTextLimit);
  return readText;
}

/**
 * Checks a picture against the listed spoiler pictures, then, when text reading is on, reads it and
 * matches its text, then,
 * with references given, how it looks: blur with the term (or the title it is a copy of, or looks
 * like) and its title, or clear.
 */
async function verdictForPicture(
  imageAddress: string,
  activeTermSet: ActiveTermSet,
  readsText: boolean,
  titleReferences: readonly TitleReferencesForMatching[],
  titleFingerprints: readonly TitleFingerprintsForMatching[],
): Promise<ImageVerdict> {
  const titleOf = (packId: string): string =>
    activeTermSet.packs.find((packTerms) => packTerms.packId === packId)?.title ?? packId;
  if (titleFingerprints.length > 0) {
    const pictureFingerprint = await rememberedFingerprintOf(imageAddress);
    const fingerprintMatch =
      pictureFingerprint === null
        ? undefined
        : bestFingerprintMatch(pictureFingerprint, titleFingerprints);
    if (fingerprintMatch !== undefined) {
      const listedTitle = titleOf(fingerprintMatch.packId);
      return {
        kind: "blur",
        match: {
          by: "fingerprint",
          term: listedTitle,
          packId: fingerprintMatch.packId,
          title: listedTitle,
        },
      };
    }
  }
  if (readsText && activeTermSet.packs.length > 0) {
    const readText = await rememberedTextOf(imageAddress);
    const firstMatch =
      readText.length === 0 ? undefined : matcherFor(activeTermSet).findFirstMatch(readText);
    if (firstMatch !== undefined) {
      return {
        kind: "blur",
        match: { by: "text", ...firstMatch, title: titleOf(firstMatch.packId) },
      };
    }
  }
  if (titleReferences.length === 0) return { kind: "clear" };
  const pictureVector = await rememberedVectorOf(imageAddress);
  if (pictureVector === null) return { kind: "clear" };
  const pictureMatch = bestPictureMatch(pictureVector, decodedReferencesOf(titleReferences));
  if (pictureMatch === undefined) return { kind: "clear" };
  const matchedTitle = titleOf(pictureMatch.packId);
  return {
    kind: "blur",
    match: { by: "look", term: matchedTitle, packId: pictureMatch.packId, title: matchedTitle },
  };
}

/** Fetches a picture as it is, for the on-device model; undefined when it cannot be fetched. */
async function fetchPictureBlob(imageAddress: string): Promise<Blob | undefined> {
  const picture = await fetchPicture(imageAddress);
  if (picture === undefined) return undefined;
  const pictureCanvas = new OffscreenCanvas(picture.width, picture.height);
  pictureCanvas.getContext("2d")?.drawImage(picture, 0, 0);
  picture.close();
  return pictureCanvas.convertToBlob({ type: "image/png" });
}

/** Asks the on-device model about a picture; unsure when the picture cannot be fetched. */
async function askAboutPicture(imageAddress: string, title: string): Promise<OnDeviceAiAnswer> {
  const pictureBlob = await fetchPictureBlob(imageAddress).catch(() => undefined);
  if (pictureBlob === undefined) return "unsure";
  return askWhetherPictureSpoils(languageModelOf(globalThis), pictureBlob, title);
}

chrome.runtime.onMessage.addListener((message: unknown, sender, sendResponse) => {
  // Only the add-on's worker is answered here: a content script's message comes from a tab.
  if (sender.id !== chrome.runtime.id || sender.tab !== undefined) return false;
  if (isAskAiRequest(message, "pai/ask-ai-offscreen")) {
    void askAboutPicture(message.imageAddress, message.title).then(sendResponse, () =>
      sendResponse("unsure" satisfies OnDeviceAiAnswer),
    );
    return true; // answered once the model has looked
  }
  if (isAiAvailabilityRequest(message, "pai/ai-availability-offscreen")) {
    void onDeviceAiAvailabilityOf(languageModelOf(globalThis)).then(sendResponse);
    return true; // answered once Chrome says
  }
  if (!isReadImageRequest(message)) return false;
  void verdictForPicture(
    message.imageAddress,
    message.activeTermSet,
    message.readsText,
    message.titleReferences,
    message.titleFingerprints,
  ).then(sendResponse, () => sendResponse({ kind: "clear" } satisfies ImageVerdict));
  return true; // answered once the picture is read
});
