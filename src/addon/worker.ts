/**
 * The image add-on's service worker (docs/ARCHITECTURE.md, "The image add-on"). For each picture a
 * content script asks about, it asks Plot Armor for the active terms and the pause, skips a picture
 * the person marked "Not a spoiler", and hands the rest to the offscreen document, which reads the
 * picture's text on this device and matches it. With Plot Armor absent, paused or blocking
 * nothing, every page stands down. Nothing is sent anywhere but to Plot Armor, on this device.
 */
import { verifySignedFile } from "../download/daily-bundle.ts";
import type { ActiveTermSet } from "../packs/active-term-set.ts";

import { isPausedOn } from "../storage/pause.ts";
import { isActiveTermsAnswer } from "../worker/companion.ts";
import {
  type ImageVerdict,
  isAllowImageRequest,
  isCheckImageRequest,
  isImageVerdict,
  type ReadImageRequest,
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
  matchPicturesStorageKey,
  pictureReferencesStorageKey,
  readTextInImagesStorageKey,
  withAllowedImage,
} from "./settings.ts";

declare const PLOT_ARMOR_EXTENSION_ID: string;
/** The daily file's public key, compiled in by scripts/build_addon.ts; null in a build without one. */
declare const DAILY_SIGNING_PUBLIC_KEY: JsonWebKey | null;

/** The alarm that starts the download of the picture references. */
const referencesDownloadAlarmName = "picture-references-download";

const offscreenDocumentPath = "offscreen.html";
let offscreenDocumentCreation: Promise<void> | undefined; // set while the document is being made

/** Makes the offscreen document that reads pictures, once; later calls wait for the first. */
async function ensureOffscreenDocument(): Promise<void> {
  const existingContexts = await chrome.runtime.getContexts({
    contextTypes: [chrome.runtime.ContextType.OFFSCREEN_DOCUMENT],
  });
  if (existingContexts.length > 0) return;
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

/** Downloads, checks and stores the picture references; any failure keeps the last good ones. */
async function downloadPictureReferences(): Promise<void> {
  if (DAILY_SIGNING_PUBLIC_KEY === null) return;
  const storedItems = await chrome.storage.local.get(pictureReferencesStorageKey);
  const storedReferences: unknown = storedItems[pictureReferencesStorageKey];
  const lastGoodSequence = isPictureReferencesPayload(storedReferences)
    ? storedReferences.sequence
    : 0;
  let fileText = ""; // stays empty when the host cannot be reached
  try {
    const response = await fetch(pictureReferencesAddress, {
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
  if (!isPictureReferencesPayload(payload) || payload.sequence <= lastGoodSequence) return;
  await chrome.storage.local.set({ [pictureReferencesStorageKey]: payload });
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

/** Decides one picture: stand down, clear, or blur with the term read in it. */
async function verdictFor(imageAddress: string, pageHostname: string): Promise<ImageVerdict> {
  const storedItems = await chrome.storage.local.get([
    readTextInImagesStorageKey,
    matchPicturesStorageKey,
    pictureReferencesStorageKey,
    allowedImagesStorageKey,
  ]);
  const readsText = storedItems[readTextInImagesStorageKey] !== false;
  const matchesPictures = storedItems[matchPicturesStorageKey] === true;
  if (!readsText && !matchesPictures) return { kind: "stand-down" };
  const plotArmorAnswer = await askPlotArmor();
  if (!isActiveTermsAnswer(plotArmorAnswer)) {
    await chrome.action.setBadgeText({ text: "!" });
    await chrome.action.setTitle({ title: "Plot Armor Images needs Plot Armor installed" });
    return { kind: "stand-down" };
  }
  await chrome.action.setBadgeText({ text: "" });
  await chrome.action.setTitle({ title: "Plot Armor Images" });
  const { activeTermSet, pauseState } = plotArmorAnswer;
  if (activeTermSet.packs.length === 0 || isPausedOn(pauseState, pageHostname)) {
    return { kind: "stand-down" };
  }
  if (allowedImagesFrom(storedItems).includes(imageAddress)) return { kind: "clear" };
  await ensureOffscreenDocument();
  const readRequest: ReadImageRequest = {
    kind: "pai/read-image",
    imageAddress,
    // With text reading off, the terms are left out, so only the picture match can blur.
    activeTermSet: readsText ? activeTermSet : { formatVersion: 1, packs: [] },
    titleReferences: referencesForBlockedTitles(storedItems, activeTermSet),
  };
  const offscreenAnswer: unknown = await chrome.runtime.sendMessage(readRequest);
  const verdict: ImageVerdict = isImageVerdict(offscreenAnswer)
    ? offscreenAnswer
    : { kind: "clear" };
  await addToCounts(verdict.kind === "blur");
  return verdict;
}

chrome.runtime.onMessage.addListener((message: unknown, sender, sendResponse) => {
  // Only this add-on's own content scripts are answered; the offscreen document answers itself.
  if (sender.id !== chrome.runtime.id || sender.tab === undefined) return false;
  if (isCheckImageRequest(message)) {
    void verdictFor(message.imageAddress, message.pageHostname).then(sendResponse, () =>
      sendResponse({ kind: "stand-down" } satisfies ImageVerdict),
    );
    return true; // answered once the picture is read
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
  if (alarm.name === referencesDownloadAlarmName) void downloadPictureReferences();
});
