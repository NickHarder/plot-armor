/**
 * The image add-on's popup: whether Plot Armor answered, its two switches (read the text in
 * pictures; match pictures by how they look, the beta), and how many pictures were read and blurred. Text is written with textContent only.
 */
import { isActiveTermsAnswer } from "../worker/companion.ts";
import {
  imageCountsFrom,
  imageCountsStorageKey,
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
const readSwitch = elementById<HTMLInputElement>("read-text-in-images");
const matchSwitch = elementById<HTMLInputElement>("match-pictures");
const countsLine = elementById<HTMLParagraphElement>("image-counts");

/** Says whether Plot Armor is there and what it blocks. */
async function showStatus(): Promise<void> {
  const plotArmorAnswer: unknown = await chrome.runtime
    .sendMessage(PLOT_ARMOR_EXTENSION_ID, { kind: "plot-armor/active-terms" })
    .catch(() => undefined);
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
    imageCountsStorageKey,
  ]);
  readSwitch.checked = storedItems[readTextInImagesStorageKey] !== false;
  matchSwitch.checked = storedItems[matchPicturesStorageKey] === true;
  const counts = imageCountsFrom(storedItems);
  countsLine.textContent = `${counts.readCount} pictures read, ${counts.blurredCount} blurred.`;
}

readSwitch.addEventListener("change", () => {
  void chrome.storage.local.set({ [readTextInImagesStorageKey]: readSwitch.checked });
});

matchSwitch.addEventListener("change", () => {
  void chrome.storage.local.set({ [matchPicturesStorageKey]: matchSwitch.checked });
});

void showStatus();
void showSettings();
