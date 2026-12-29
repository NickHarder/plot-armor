/**
 * The image add-on's service worker (docs/ARCHITECTURE.md, "The image add-on"). For each picture a
 * content script asks about, it asks Plot Armor for the active terms and the pause, skips a picture
 * the person marked "Not a spoiler", and hands the rest to the offscreen document, which reads the
 * picture's text on this device and matches it. With Plot Armor absent, paused or blocking
 * nothing, every page stands down. Nothing is sent anywhere but to Plot Armor, on this device.
 * Once a day it downloads two signed files from Plot Armor's site, the community list of spoiler
 * pictures and the picture references, and keeps each only when it verifies (TB-10). A hover
 * card's "Ask AI" is passed on to the offscreen document, where Chrome's on-device model is.
 */
import { adapterForHostname } from "../adapters/site-adapter.ts";
import { isAllowListedAddress } from "../content/allow-list.ts";
import { verifySignedFile } from "../download/daily-bundle.ts";
import type { ActiveTermSet } from "../packs/active-term-set.ts";
import { isPausedOn } from "../storage/pause.ts";
import { isActiveTermsAnswer } from "../worker/companion.ts";
import {
  isMemeFingerprintsPayload,
  type MemeFingerprintsPayload,
  memeFingerprintsAddress,
} from "./meme-fingerprints.ts";
import {
  type AiAvailabilityRequest,
  type AskAiRequest,
  type ImageVerdict,
  isAiAvailabilityRequest,
  isAllowImageRequest,
  isAskAiRequest,
  isCheckImageRequest,
  isImageVerdict,
  isPageStateRequest,
  type PageState,
  type ReadImageRequest,
  type TitleFingerprintsForMatching,
  type TitleReferencesForMatching,
} from "./messages.ts";
import {
  isPictureReferencesPayload,
  type PictureReferencesPayload,
  pictureReferencesAddress,
} from "./picture-references.ts";
import {
  allowedImagesFrom,
  allowedImagesStorageKey,
  imageCountsFrom,
  imageCountsStorageKey,
  matchFingerprintsStorageKey,
  matchPicturesStorageKey,
  memeFingerprintsStorageKey,
  pictureReferencesStorageKey,
  readTextInImagesStorageKey,
  withAllowedImage,
} from "./settings.ts";

declare const PLOT_ARMOR_EXTENSION_ID: string;
/** The daily file's public key, compiled in by scripts/build_addon.ts; null in a build without one. */
declare const DAILY_SIGNING_PUBLIC_KEY: JsonWebKey | null;

/** The alarm that starts the daily download of the community list and the picture references. */
const referencesDownloadAlarmName = "picture-references-download";

const offscreenDocumentPath = "offscreen.html";
let offscreenDocumentCreation: Promise<void> | undefined; // set while the document is being made

/** Makes the offscreen document that reads pictures, once; later calls wait for the first. */
async function ensureOffscreenDocument(): Promise<void> {
  // While it is being made the browser lists it already, but it cannot hear yet: a picture sent to
  // it then went unread and was shown. So one being made is waited for, before and after asking.
  if (offscreenDocumentCreation === undefined) {
    const existingContexts = await chrome.runtime.getContexts({
      contextTypes: [chrome.runtime.ContextType.OFFSCREEN_DOCUMENT],
    });
    if (existingContexts.length > 0 && offscreenDocumentCreation === undefined) return;
  }
  offscreenDocumentCreation ??= chrome.offscreen
    .createDocument({
      url: offscreenDocumentPath,
      reasons: [chrome.offscreen.Reason.DOM_PARSER],
      justification: "Reads the text inside pictures on this device, to blur spoilers.",
    })
    .finally(() => {
      offscreenDocumentCreation = undefined;
    });
  await offscreenDocumentCreation;
}

/** Asks Plot Armor for the terms; undefined when it is not installed or does not answer. */
async function askPlotArmor(): Promise<unknown> {
  try {
    return await chrome.runtime.sendMessage(PLOT_ARMOR_EXTENSION_ID, {
      kind: "plot-armor/active-terms",
    });
  } catch {
    return undefined; // Plot Armor is not installed, or is turned off
  }
}

/** Adds to the counts the popup shows. */
async function addToCounts(isBlurred: boolean): Promise<void> {
  const storedItems = await chrome.storage.local.get(imageCountsStorageKey);
  const counts = imageCountsFrom(storedItems);
  await chrome.storage.local.set({
    [imageCountsStorageKey]: {
      readCount: counts.readCount + 1,
      blurredCount: counts.blurredCount + (isBlurred ? 1 : 0),
    },
  });
}

/**
 * Downloads, checks and stores one signed file of Plot Armor's site; any failure keeps the last
 * good one. A file is kept only when its signature verifies with the bundled key, its payload has
 * the right shape and its sequence is newer than the stored one's.
 */
async function downloadSignedFile(
  fileAddress: string,
  storageKey: string,
  isWellFormedPayload: (payload: unknown) => payload is { readonly sequence: number },
): Promise<void> {
  if (DAILY_SIGNING_PUBLIC_KEY === null) return;
  const storedItems = await chrome.storage.local.get(storageKey);
  const storedPayload: unknown = storedItems[storageKey];
  const lastGoodSequence = isWellFormedPayload(storedPayload) ? storedPayload.sequence : 0;
  let fileText = ""; // stays empty when the host cannot be reached
  try {
    const response = await fetch(fileAddress, {
      method: "GET",
      cache: "no-store",
      credentials: "omit",
      referrerPolicy: "no-referrer",
    });
    if (!response.ok) return;
    fileText = await response.text();
  } catch {
    return;
  }
  const signedFileVerdict = await verifySignedFile(fileText, DAILY_SIGNING_PUBLIC_KEY);
  if (!signedFileVerdict.verified) return;
  let payload: unknown; // the signed text, parsed only after the signature verified
  try {
    payload = JSON.parse(signedFileVerdict.payloadText);
  } catch {
    return;
  }
  if (!isWellFormedPayload(payload) || payload.sequence <= lastGoodSequence) return;
  await chrome.storage.local.set({ [storageKey]: payload });
}

/** Downloads both daily files, one after the other. */
async function downloadDailyFiles(): Promise<void> {
  await downloadSignedFile(
    memeFingerprintsAddress,
    memeFingerprintsStorageKey,
    isMemeFingerprintsPayload,
  );
  await downloadSignedFile(
    pictureReferencesAddress,
    pictureReferencesStorageKey,
    isPictureReferencesPayload,
  );
}

/** Returns the listed spoiler pictures of the blocked titles, when the community list is on. */
function fingerprintsForBlockedTitles(
  storedItems: Readonly<Record<string, unknown>>,
  activeTermSet: ActiveTermSet,
): TitleFingerprintsForMatching[] {
  if (storedItems[matchFingerprintsStorageKey] === false) return [];
  const storedList: unknown = storedItems[memeFingerprintsStorageKey];
  if (!isMemeFingerprintsPayload(storedList)) return [];
  const blockedPackIds = new Set(activeTermSet.packs.map((packTerms) => packTerms.packId));
  return (storedList as MemeFingerprintsPayload).titles
    .filter((titleFingerprints) => blockedPackIds.has(titleFingerprints.pack_id))
    .map((titleFingerprints) => ({
      packId: titleFingerprints.pack_id,
      fingerprints: titleFingerprints.fingerprints,
    }));
}

/** Returns the reference vectors of the blocked titles, when the picture match is on. */
function referencesForBlockedTitles(
  storedItems: Readonly<Record<string, unknown>>,
  activeTermSet: ActiveTermSet,
): TitleReferencesForMatching[] {
  if (storedItems[matchPicturesStorageKey] !== true) return [];
  const storedReferences: unknown = storedItems[pictureReferencesStorageKey];
  if (!isPictureReferencesPayload(storedReferences)) return [];
  const blockedPackIds = new Set(activeTermSet.packs.map((packTerms) => packTerms.packId));
  return (storedReferences as PictureReferencesPayload).titles
    .filter((titleReferences) => blockedPackIds.has(titleReferences.pack_id))
    .map((titleReferences) => ({
      packId: titleReferences.pack_id,
      vectors: titleReferences.vectors,
    }));
}

/** The keys that decide what a picture is judged by. */
const judgingStorageKeys = [
  readTextInImagesStorageKey,
  matchPicturesStorageKey,
  matchFingerprintsStorageKey,
  memeFingerprintsStorageKey,
  pictureReferencesStorageKey,
];

/** What Plot Armor blocks on a site, or undefined when pictures are not to be read there. */
async function activeTermsFor(
  storedItems: Readonly<Record<string, unknown>>,
  pageHostname: string,
): Promise<ActiveTermSet | undefined> {
  const readsText = storedItems[readTextInImagesStorageKey] !== false;
  const matchesPictures = storedItems[matchPicturesStorageKey] === true;
  const matchesFingerprints = storedItems[matchFingerprintsStorageKey] !== false;
  if (!readsText && !matchesPictures && !matchesFingerprints) return undefined;
  const plotArmorAnswer = await askPlotArmor();
  const hasPlotArmor = isActiveTermsAnswer(plotArmorAnswer);
  await chrome.action.setBadgeText({ text: hasPlotArmor ? "" : "!" });
  await chrome.action.setTitle({
    title: hasPlotArmor ? "Plot Armor Images" : "Plot Armor Images needs Plot Armor installed",
  });
  if (!hasPlotArmor) return undefined;
  const { activeTermSet, pauseState, sitesOnly } = plotArmorAnswer;
  const isLeftAlone =
    activeTermSet.packs.length === 0 ||
    isPausedOn(pauseState, pageHostname) ||
    (sitesOnly === true && adapterForHostname(pageHostname) === undefined);
  return isLeftAlone ? undefined : activeTermSet;
}

/** Returns whether pictures are read on a site, and a key of everything they are judged by. */
async function pageStateFor(pageHostname: string): Promise<PageState> {
  const storedItems = await chrome.storage.local.get(judgingStorageKeys);
  const activeTermSet = await activeTermsFor(storedItems, pageHostname);
  if (activeTermSet === undefined) {
    return { kind: "pai/page-state-answer", isActive: false, stateKey: "off" };
  }
  // The key goes to the content script, never to the page; a digest keeps it short.
  const judgedBy = JSON.stringify([
    activeTermSet,
    storedItems[readTextInImagesStorageKey] !== false,
    fingerprintsForBlockedTitles(storedItems, activeTermSet),
    referencesForBlockedTitles(storedItems, activeTermSet),
  ]);
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(judgedBy));
  const stateKey = [...new Uint8Array(digest)]
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
  return { kind: "pai/page-state-answer", isActive: true, stateKey };
}

/** Decides one picture: stand down, clear, or blur with the term read in it. */
async function verdictFor(imageAddress: string, pageHostname: string): Promise<ImageVerdict> {
  const storedItems = await chrome.storage.local.get([
    ...judgingStorageKeys,
    allowedImagesStorageKey,
  ]);
  const activeTermSet = await activeTermsFor(storedItems, pageHostname);
  if (activeTermSet === undefined) return { kind: "stand-down" };
  if (allowedImagesFrom(storedItems).includes(imageAddress)) return { kind: "clear" };
  await ensureOffscreenDocument();
  const readRequest: ReadImageRequest = {
    kind: "pai/read-image",
    imageAddress,
    // The terms always go, for the titles' names; with text reading off they are not read.
    activeTermSet,
    readsText: storedItems[readTextInImagesStorageKey] !== false,
    titleReferences: referencesForBlockedTitles(storedItems, activeTermSet),
    titleFingerprints: fingerprintsForBlockedTitles(storedItems, activeTermSet),
  };
  const offscreenAnswer: unknown = await chrome.runtime.sendMessage(readRequest);
  const verdict: ImageVerdict = isImageVerdict(offscreenAnswer)
    ? offscreenAnswer
    : { kind: "clear" };
  await addToCounts(verdict.kind === "blur");
  return verdict;
}

/**
 * Derives the authoritative tab hostname from the browser-supplied sender metadata rather than
 * trusting renderer-supplied message fields. Rejects missing, unparseable, non-web, or
 * allow-listed tab/frame URLs.
 */
export function authoritativeTabHostnameOf(
  sender: Pick<chrome.runtime.MessageSender, "tab" | "url">,
): string | undefined {
  const tabUrl = sender.tab?.url;
  if (typeof tabUrl !== "string" || tabUrl === "") return undefined;
  let parsedTabUrl: URL; // set only when sender.tab.url parses
  try {
    parsedTabUrl = new URL(tabUrl);
  } catch {
    return undefined;
  }
  if (
    (parsedTabUrl.protocol !== "http:" && parsedTabUrl.protocol !== "https:") ||
    parsedTabUrl.hostname === ""
  ) {
    return undefined;
  }
  if (isAllowListedAddress(tabUrl)) return undefined;
  if (typeof sender.url === "string" && sender.url !== "" && isAllowListedAddress(sender.url)) {
    return undefined;
  }
  return parsedTabUrl.hostname.toLowerCase();
}

if (typeof chrome !== "undefined" && chrome.runtime?.onMessage !== undefined) {
  chrome.runtime.onMessage.addListener((message: unknown, sender, sendResponse) => {
    // Only this add-on's own content scripts are answered; the offscreen document answers itself.
    if (sender.id !== chrome.runtime.id || sender.tab === undefined) return false;
    const tabHostname = authoritativeTabHostnameOf(sender);
    if (tabHostname === undefined) return false;
    if (isPageStateRequest(message)) {
      void pageStateFor(tabHostname).then(sendResponse, () => sendResponse(undefined));
      return true; // answered once Plot Armor has answered
    }
    if (isCheckImageRequest(message)) {
      // A picture that could not be judged is shown; the rest of the page goes on being read.
      void verdictFor(message.imageAddress, tabHostname).then(sendResponse, () =>
        sendResponse({ kind: "clear" } satisfies ImageVerdict),
      );
      return true; // answered once the picture is read
    }
    if (isAskAiRequest(message, "pai/ask-ai")) {
      const offscreenRequest: AskAiRequest = { ...message, kind: "pai/ask-ai-offscreen" };
      void ensureOffscreenDocument()
        .then(() => chrome.runtime.sendMessage(offscreenRequest))
        .then(sendResponse, () => sendResponse("unsure"));
      return true; // answered once the model has looked
    }
    if (isAiAvailabilityRequest(message, "pai/ai-availability")) {
      const offscreenRequest: AiAvailabilityRequest = { kind: "pai/ai-availability-offscreen" };
      void ensureOffscreenDocument()
        .then(() => chrome.runtime.sendMessage(offscreenRequest))
        .then(sendResponse, () => sendResponse("unavailable"));
      return true; // answered once the offscreen document has looked
    }
    if (isAllowImageRequest(message)) {
      void chrome.storage.local.get(allowedImagesStorageKey).then((storedItems) =>
        chrome.storage.local.set({
          [allowedImagesStorageKey]: withAllowedImage(
            allowedImagesFrom(storedItems),
            message.imageAddress,
          ),
        }),
      );
    }
    return false;
  });

  chrome.runtime.onInstalled.addListener(() => {
    void chrome.alarms.create(referencesDownloadAlarmName, {
      delayInMinutes: 1,
      periodInMinutes: 24 * 60,
    });
  });

  chrome.alarms.onAlarm.addListener((alarm) => {
    if (alarm.name === referencesDownloadAlarmName) void downloadDailyFiles();
  });
}
