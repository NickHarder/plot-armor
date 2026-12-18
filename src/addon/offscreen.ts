/**
 * The image add-on's offscreen document (docs/ARCHITECTURE.md, "The image add-on"): it fetches a
 * picture, scales it, reads the text in it with Tesseract (bundled with the add-on: the engine, its
 * WebAssembly and the English model, so nothing is downloaded while browsing) and matches that text
 * with Plot Armor's own matcher. One picture is read at a time; each address is read once and its
 * text remembered for the rest of the session, so a picture seen again costs only a match.
 */
import { createWorker, OEM, type Worker as TesseractWorker } from "tesseract.js";
import { buildMatcher, type Matcher } from "../matcher/matcher.ts";
import type { ActiveTermSet } from "../packs/active-term-set.ts";
import {
  isReadableAddress,
  isWorthReading,
  largestReadBytes,
  readingSizeOf,
  tidyReadText,
} from "./image-rules.ts";
import { type ImageVerdict, isReadImageRequest } from "./messages.ts";

/** How many pictures' text is remembered; the oldest is forgotten first. */
const rememberedTextLimit = 2000;

const readTextByAddress = new Map<string, string>();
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
  if (!isReadableAddress(imageAddress)) return undefined;
  const response = await fetch(imageAddress, { credentials: "omit", cache: "force-cache" });
  if (!response.ok) return undefined;
  const declaredBytes = Number(response.headers.get("content-length") ?? "0");
  if (declaredBytes > largestReadBytes) return undefined;
  const pictureBlob = await response.blob();
  if (pictureBlob.size > largestReadBytes || !pictureBlob.type.startsWith("image/"))
    return undefined;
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
  if (readTextByAddress.size > rememberedTextLimit) {
    const oldestAddress = readTextByAddress.keys().next().value;
    if (oldestAddress !== undefined) readTextByAddress.delete(oldestAddress);
  }
  return readText;
}

/** Reads a picture and matches its text: blur with the term and its title, or clear. */
async function verdictForPicture(
  imageAddress: string,
  activeTermSet: ActiveTermSet,
): Promise<ImageVerdict> {
  const readText = await rememberedTextOf(imageAddress);
  if (readText.length === 0) return { kind: "clear" };
  const firstMatch = matcherFor(activeTermSet).findMatches(readText)[0];
  if (firstMatch === undefined) return { kind: "clear" };
  const matchedPack = activeTermSet.packs.find(
    (packTerms) => packTerms.packId === firstMatch.packId,
  );
  return {
    kind: "blur",
    match: { ...firstMatch, title: matchedPack?.title ?? firstMatch.packId },
  };
}

chrome.runtime.onMessage.addListener((message: unknown, sender, sendResponse) => {
  if (sender.id !== chrome.runtime.id || !isReadImageRequest(message)) return false;
  void verdictForPicture(message.imageAddress, message.activeTermSet).then(sendResponse, () =>
    sendResponse({ kind: "clear" } satisfies ImageVerdict),
  );
  return true; // answered once the picture is read
});
