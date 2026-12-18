/**
 * The image add-on's content script (docs/ARCHITECTURE.md, "The image add-on"). It finds the
 * pictures of a page as they come near the viewport, asks the add-on's worker whether each may be
 * shown, and blurs one whose text names a blocked term, with the term on hover, as Plot Armor does
 * for text. On the sites Plot Armor has adapters for, every picture is blurred from the first
 * frame until it is cleared (images.css, injected before the page has any DOM), since a feed
 * paints faster than a picture can be read; elsewhere a picture is blurred once it is read.
 * Only fixed class names are written into the page; why a picture is blurred stays here. Where
 * Chrome's on-device model is ready, the hover card of a blurred picture offers "Ask AI".
 */
import { siteAdapters } from "../adapters/site-adapter.ts";
import { installHoverCard } from "../content/hover.ts";
import { isWorthReading } from "./image-rules.ts";
import {
  type AiAvailabilityRequest,
  type AllowImageRequest,
  type AskAiRequest,
  type CheckImageRequest,
  type ImageMatch,
  isImageVerdict,
} from "./messages.ts";
import { hoverLineOf, type OnDeviceAiAnswer } from "./on-device-ai.ts";

/** The classes the page may see. */
const blurredClassName = "pai-blur";
const clearedClassName = "pai-clear";
const revealedClassName = "pai-revealed";
const stoppedClassName = "pai-off";

/** How far outside the viewport a picture starts to be read, so it is ready when scrolled to. */
const readAheadMargin = "1200px 0px";
/** How long a hidden picture waits for its reading before it is shown blurred, with a reason. */
const longestHiddenWaitMilliseconds = 4000;
/** The reason a picture still being read gives on hover. */
const stillReadingReason = "Still reading this picture's text";

const hidesUntilRead = siteAdapters.some((siteAdapter) =>
  siteAdapter.hostnames.includes(location.hostname),
);
const blurReasonByPicture = new WeakMap<Element, string>();
const addressCheckedByPicture = new WeakMap<HTMLImageElement, string>();
const blurTitleByPicture = new WeakMap<Element, string>();
let hasStoodDown = false;
let isOnDeviceAiReady = false; // set once the worker says the model is ready, on the first blur
let onDeviceAiAsked = false; // the worker is asked once a page

/** Returns the address a picture shows: the source the browser chose, or its src. */
function addressOf(picture: HTMLImageElement): string {
  return picture.currentSrc !== "" ? picture.currentSrc : picture.src;
}

/** Leaves every picture as the site sent it: the stylesheet hides nothing more. */
function standDown(): void {
  hasStoodDown = true;
  document.documentElement.classList.add(stoppedClassName);
  nearViewportObserver.disconnect();
  pageObserver.disconnect();
}

/** Marks a picture with the verdict, unless the person already revealed it. */
function markPicture(picture: HTMLImageElement, match: ImageMatch | undefined): void {
  if (picture.classList.contains(revealedClassName)) return;
  if (match === undefined) {
    blurReasonByPicture.delete(picture);
    picture.classList.remove(blurredClassName);
    picture.classList.add(clearedClassName);
    return;
  }
  blurReasonByPicture.set(
    picture,
    match.by === "text"
      ? `Text in picture: "${match.term}" · ${match.title}`
      : match.by === "fingerprint"
        ? `Known spoiler picture · ${match.title}`
        : `Looks like ${match.title} (picture match, beta)`,
  );
  blurTitleByPicture.set(picture, match.title);
  picture.classList.remove(clearedClassName);
  picture.classList.add(blurredClassName);
  askOnceWhetherOnDeviceAiIsReady();
}

/** Asks the worker, once a page and only once a picture is blurred, whether the model is ready. */
function askOnceWhetherOnDeviceAiIsReady(): void {
  if (onDeviceAiAsked) return;
  onDeviceAiAsked = true;
  const request: AiAvailabilityRequest = { kind: "pai/ai-availability" };
  void chrome.runtime
    .sendMessage(request)
    .then((availability: unknown) => {
      isOnDeviceAiReady = availability === "available";
    })
    .catch(() => undefined);
}

/** Asks the on-device model, through the worker, whether a blurred picture spoils its title. */
async function askOnDeviceAi(picture: Element): Promise<string> {
  const title = blurTitleByPicture.get(picture) ?? "";
  if (!(picture instanceof HTMLImageElement) || title === "") return hoverLineOf("unsure", title);
  const request: AskAiRequest = { kind: "pai/ask-ai", imageAddress: addressOf(picture), title };
  const answer: unknown = await chrome.runtime.sendMessage(request).catch(() => "unsure");
  const knownAnswer: OnDeviceAiAnswer =
    answer === "spoiler" || answer === "safe" ? answer : "unsure";
  return hoverLineOf(knownAnswer, title);
}

/** Asks the worker about one picture and marks it with the answer. */
async function checkPicture(picture: HTMLImageElement): Promise<void> {
  const imageAddress = addressOf(picture);
  if (hasStoodDown || addressCheckedByPicture.get(picture) === imageAddress) return;
  addressCheckedByPicture.set(picture, imageAddress);
  if (!isWorthReading(picture.naturalWidth, picture.naturalHeight)) {
    markPicture(picture, undefined); // an icon or an avatar: never read
    return;
  }
  const hiddenWait = hidesUntilRead
    ? setTimeout(() => {
        if (picture.classList.contains(clearedClassName)) return;
        blurReasonByPicture.set(picture, stillReadingReason);
        picture.classList.add(blurredClassName);
      }, longestHiddenWaitMilliseconds)
    : undefined;
  const request: CheckImageRequest = {
    kind: "pai/check-image",
    imageAddress,
    pageHostname: location.hostname,
  };
  const verdict: unknown = await chrome.runtime.sendMessage(request).catch(() => undefined);
  clearTimeout(hiddenWait);
  if (addressCheckedByPicture.get(picture) !== imageAddress) return; // the picture changed since
  if (!isImageVerdict(verdict) || verdict.kind === "stand-down") {
    standDown();
    return;
  }
  markPicture(picture, verdict.kind === "blur" ? verdict.match : undefined);
}

/** Checks a picture once it has loaded, so its size and chosen source are known. */
function checkWhenLoaded(picture: HTMLImageElement): void {
  if (picture.complete && picture.naturalWidth > 0) {
    void checkPicture(picture);
  } else {
    picture.addEventListener("load", () => void checkPicture(picture), { once: true });
    picture.addEventListener("error", () => markPicture(picture, undefined), { once: true });
  }
}

const nearViewportObserver = new IntersectionObserver(
  (entries) => {
    for (const entry of entries) {
      if (!entry.isIntersecting || !(entry.target instanceof HTMLImageElement)) continue;
      nearViewportObserver.unobserve(entry.target);
      checkWhenLoaded(entry.target);
    }
  },
  { rootMargin: readAheadMargin },
);

/** Starts watching every picture in or under a node. */
function watchPicturesIn(node: Node): void {
  if (node instanceof HTMLImageElement) {
    nearViewportObserver.observe(node);
  } else if (node instanceof Element) {
    for (const picture of node.querySelectorAll("img")) nearViewportObserver.observe(picture);
  }
}

const pageObserver = new MutationObserver((mutationRecords) => {
  for (const mutationRecord of mutationRecords) {
    if (mutationRecord.type === "attributes" && mutationRecord.target instanceof HTMLImageElement) {
      // A picture given a new source is a new picture: it is hidden and read again.
      const picture = mutationRecord.target;
      if (addressCheckedByPicture.get(picture) === addressOf(picture)) continue;
      picture.classList.remove(clearedClassName, blurredClassName);
      nearViewportObserver.observe(picture);
      continue;
    }
    for (const addedNode of mutationRecord.addedNodes) watchPicturesIn(addedNode);
  }
});

/** Reveals one blurred picture, for this view of the page. */
function revealPicture(picture: Element): void {
  blurReasonByPicture.delete(picture);
  picture.classList.remove(blurredClassName);
  picture.classList.add(revealedClassName);
}

window.addEventListener(
  "click",
  (clickEvent) => {
    if (!(clickEvent.target instanceof Element)) return;
    const blurredPicture = clickEvent.target.closest(`.${blurredClassName}`);
    if (blurredPicture === null) return;
    // A click on a blurred picture reveals it, and does not follow a link around it.
    clickEvent.preventDefault();
    clickEvent.stopPropagation();
    revealPicture(blurredPicture);
  },
  { capture: true },
);

installHoverCard({
  blurredClassName,
  extraAction: {
    label: "Ask AI",
    pendingLine: "Asking the on-device AI…",
    isOffered: (picture) => isOnDeviceAiReady && blurTitleByPicture.has(picture),
    run: askOnDeviceAi,
  },
  reasonFor: (picture) => blurReasonByPicture.get(picture),
  onShow: revealPicture,
  onNotASpoiler: (picture) => {
    if (picture instanceof HTMLImageElement) {
      const request: AllowImageRequest = {
        kind: "pai/allow-image",
        imageAddress: addressOf(picture),
      };
      void chrome.runtime.sendMessage(request).catch(() => undefined);
    }
    revealPicture(picture);
  },
});

pageObserver.observe(document.documentElement, {
  childList: true,
  subtree: true,
  attributes: true,
  attributeFilter: ["src", "srcset"],
});
watchPicturesIn(document.documentElement);
