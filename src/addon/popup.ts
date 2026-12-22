/**
 * The image add-on's popup: whether Plot Armor answered, its three switches (read the text in
 * pictures; blur known spoiler pictures from the community list; match pictures by how they look,
 * the beta), whether Chrome's on-device AI can be asked from a blurred picture's hover card (with
 * a button that downloads it, on a click, where Chrome offers it), and how many pictures were read
 * and blurred. Text is written with textContent only.
 */
import { isActiveTermsAnswer } from "../worker/companion.ts";
import {
  languageModelOf,
  type OnDeviceAiAvailability,
  onDeviceAiAvailabilityOf,
  onDeviceAiOptions,
} from "./on-device-ai.ts";
import {
  imageCountsFrom,
  imageCountsStorageKey,
  matchFingerprintsStorageKey,
  matchPicturesStorageKey,
  readTextInImagesStorageKey,
} from "./settings.ts";

declare const PLOT_ARMOR_EXTENSION_ID: string;

/** Returns the element with this id, or throws: the page is built with every id it reads. */
function elementById<ElementType extends HTMLElement>(elementId: string): ElementType {
  const element = document.getElementById(elementId);
  if (element === null) throw new Error(`the popup has no #${elementId}`);
  return element as ElementType;
}

const statusLine = elementById<HTMLParagraphElement>("addon-status");
const getPlotArmorLine = elementById<HTMLParagraphElement>("get-plot-armor");
const readSwitch = elementById<HTMLInputElement>("read-text-in-images");
const matchSwitch = elementById<HTMLInputElement>("match-pictures");
const fingerprintsSwitch = elementById<HTMLInputElement>("match-fingerprints");
const countsLine = elementById<HTMLParagraphElement>("image-counts");
const onDeviceAiLine = elementById<HTMLParagraphElement>("on-device-ai");
const setUpOnDeviceAiButton = elementById<HTMLButtonElement>("set-up-on-device-ai");

/** What the popup says for each state of the on-device AI; nothing where it can never be used. */
const onDeviceAiLines: Readonly<Record<OnDeviceAiAvailability, string>> = {
  available: 'Chrome\'s own AI is ready: point at a blurred picture and choose "Ask AI".',
  downloadable:
    "Chrome's own AI can say whether a blurred picture spoils, in your browser. It is a large download (about 2 GB).",
  downloading: "Chrome is downloading its on-device AI.",
  unavailable: "",
  absent: "",
};

/** Says whether the on-device AI can be asked, and offers its download where Chrome allows it. */
async function showOnDeviceAi(): Promise<void> {
  const availability = await onDeviceAiAvailabilityOf(languageModelOf(globalThis));
  onDeviceAiLine.textContent = onDeviceAiLines[availability];
  setUpOnDeviceAiButton.hidden = availability !== "downloadable";
}

setUpOnDeviceAiButton.addEventListener("click", () => {
  const languageModel = languageModelOf(globalThis);
  if (languageModel === undefined) return;
  setUpOnDeviceAiButton.disabled = true;
  // The click is the user activation Chrome asks for before it downloads the model.
  void languageModel
    .create({
      ...onDeviceAiOptions,
      monitor: (downloadMonitor) => {
        downloadMonitor.addEventListener("downloadprogress", (progressEvent) => {
          const loadedShare = (progressEvent as Event & { loaded?: number }).loaded ?? 0;
          onDeviceAiLine.textContent = `Downloading the on-device AI: ${Math.round(loadedShare * 100)}%`;
        });
      },
    })
    .then((session) => session.destroy())
    .catch(() => undefined)
    .finally(() => {
      setUpOnDeviceAiButton.disabled = false;
      void showOnDeviceAi();
    });
});

/** Says whether Plot Armor is there and what it blocks. */
async function showStatus(): Promise<void> {
  const plotArmorAnswer: unknown = await chrome.runtime
    .sendMessage(PLOT_ARMOR_EXTENSION_ID, { kind: "plot-armor/active-terms" })
    .catch(() => undefined);
  getPlotArmorLine.hidden = isActiveTermsAnswer(plotArmorAnswer);
  if (!isActiveTermsAnswer(plotArmorAnswer)) {
    statusLine.textContent = "Install Plot Armor first: this add-on blurs what Plot Armor blocks.";
    return;
  }
  const titleCount = plotArmorAnswer.activeTermSet.packs.length;
  statusLine.textContent =
    titleCount === 0
      ? "Working with Plot Armor. Block a title there to start."
      : `Working with Plot Armor: ${titleCount} ${titleCount === 1 ? "title" : "titles"} blocked.`;
}

/** Shows the switch and the counts as stored. */
async function showSettings(): Promise<void> {
  const storedItems = await chrome.storage.local.get([
    readTextInImagesStorageKey,
    matchPicturesStorageKey,
    matchFingerprintsStorageKey,
    imageCountsStorageKey,
  ]);
  readSwitch.checked = storedItems[readTextInImagesStorageKey] !== false;
  matchSwitch.checked = storedItems[matchPicturesStorageKey] === true;
  fingerprintsSwitch.checked = storedItems[matchFingerprintsStorageKey] !== false;
  const counts = imageCountsFrom(storedItems);
  countsLine.textContent = `${counts.readCount} ${counts.readCount === 1 ? "picture" : "pictures"} read, ${counts.blurredCount} blurred.`;
}

readSwitch.addEventListener("change", () => {
  void chrome.storage.local.set({ [readTextInImagesStorageKey]: readSwitch.checked });
});

matchSwitch.addEventListener("change", () => {
  void chrome.storage.local.set({ [matchPicturesStorageKey]: matchSwitch.checked });
});

fingerprintsSwitch.addEventListener("change", () => {
  void chrome.storage.local.set({ [matchFingerprintsStorageKey]: fingerprintsSwitch.checked });
});

void showStatus();
void showOnDeviceAi();
void showSettings();
