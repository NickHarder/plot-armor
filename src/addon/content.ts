/**
 * The image add-on's content script (docs/ARCHITECTURE.md, "The image add-on"). It finds the
 * pictures of a page and of the frames in it (images, video posters, and pictures an element paints
 * as its own background) as they come near the viewport, asks the add-on's worker whether each may be
 * shown, and blurs one whose text names a blocked term, with the term on hover, as Plot Armor does
 * for text. On the sites Plot Armor has adapters for, every picture is blurred from the first
 * frame until it is cleared (images.css, injected before the page has any DOM), since a feed
 * paints faster than a picture can be read; elsewhere a picture is blurred once it is read.
 * Only fixed class names and one fixed label for screen readers are written into the page; why a
 * picture is blurred stays here. It never runs on banks, email or editors, and stands down while
 * Plot Armor is paused or blocks nothing, asking again whenever the person comes back to the page,
 * so a change in either popup shows without a reload. Where Chrome's on-device model is ready, the
 * hover card of a blurred picture offers "Ask AI".
 */
import { siteAdapters } from "../adapters/site-adapter.ts";
import { blurredContainerOf } from "../content/blur.ts";
import { createBlurStrength } from "../content/blur-strength.ts";
import { type HoverCard, installHoverCard } from "../content/hover.ts";
import { mayProtectHere, pageHostname, startOnceVisible } from "../content/page-context.ts";
import { isReadableAddress, isWorthReading, longestImageAddressCharacters } from "./image-rules.ts";
import {
  type AiAvailabilityRequest,
  type AllowImageRequest,
  type AskAiRequest,
  type CheckImageRequest,
  type ImageMatch,
  isImageVerdict,
  isPageState,
  type PageStateRequest,
} from "./messages.ts";
import { hoverLineOf, type OnDeviceAiAnswer } from "./on-device-ai.ts";

/** Compiled in by scripts/build_addon.ts; true only in the local test build for 127.0.0.1 fixtures. */
declare const ALLOW_LOOPBACK_PICTURES: boolean;

const allowLoopbackPictures =
  typeof ALLOW_LOOPBACK_PICTURES === "boolean" && ALLOW_LOOPBACK_PICTURES;

/** The classes the page may see. */
const blurredClassName = "pai-blur";
const clearedClassName = "pai-clear";
const revealedClassName = "pai-revealed";
const stoppedClassName = "pai-off";

/** The marks a picture can carry once it is read; one at a time. */
type PictureMark = typeof blurredClassName | typeof clearedClassName | typeof revealedClassName;
const pictureMarks: readonly PictureMark[] = [
  blurredClassName,
  clearedClassName,
  revealedClassName,
];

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
const addressCheckedByPicture = new WeakMap<Element, string>();
const blurTitleByPicture = new WeakMap<Element, string>();
/** The mark each read picture should carry, kept out of the page's reach. */
const markByPicture = new WeakMap<Element, PictureMark>();
/** How often a picture's mark was put back after the page rewrote its class. */
const markRepairsByPicture = new WeakMap<Element, number>();
/** A page that keeps removing a mark is let have its way after this many repairs. */
const mostMarkRepairs = 50;
let isWatchingPage = false; // whether pictures are found and read now
let currentStateKey = ""; // what the pictures were last judged by, from the worker
let hoverCard: HoverCard | undefined; // installed with the other listeners
let isOnDeviceAiReady = false; // set once the worker says the model is ready, on the first blur
let onDeviceAiAsked = false; // the worker is asked once a page

/** What may hold a picture: an image, a video with a poster, an element with its own background. */
const pictureSelector = 'img, video[poster], [style*="url("]';
/** The most text an element may hold and still count as a picture for its background. */
const longestTextOnPicture = 200;

/** Returns the address a picture shows: the source the browser chose, a poster, or a background. */
function addressOf(picture: Element): string {
  if (picture instanceof HTMLImageElement) {
    return picture.currentSrc !== "" ? picture.currentSrc : picture.src;
  }
  if (picture instanceof HTMLVideoElement) return picture.poster;
  const backgroundAddress = /url\("([^"]+)"\)/.exec(getComputedStyle(picture).backgroundImage)?.[1];
  return backgroundAddress ?? "";
}

/** Returns whether an element is a picture to read: a background behind a page's parts is not. */
function isPicture(element: Element): boolean {
  if (element instanceof HTMLImageElement) return true;
  if (element instanceof HTMLVideoElement) return element.poster !== "";
  if (element === document.body || element === document.documentElement) return false;
  const ownStyle = element.getAttribute("style") ?? "";
  return ownStyle.includes("url(") && (element.textContent ?? "").length <= longestTextOnPicture;
}

/** Returns the size a picture is judged by: an image's own, or the space another one fills. */
function sizeOf(picture: Element): { width: number; height: number } {
  return picture instanceof HTMLImageElement
    ? { width: picture.naturalWidth, height: picture.naturalHeight }
    : picture.getBoundingClientRect();
}

/** What a screen reader hears in place of a blurred picture: fixed words, never the reason. */
const spokenBlurLabel = "Picture blocked by Plot Armor Images. Press to show it.";
/** The attributes a blur takes over, and gives back when it ends. */
const spokenAttributeNames = ["role", "tabindex", "aria-label", "title"] as const;
/** Each blurred picture's own values of those attributes. */
const ownAttributesByPicture = new WeakMap<Element, Map<string, string | null>>();

/** Has the keyboard and screen readers meet a blurred picture as a button, not by its alt text. */
function speakAsBlurred(picture: Element): void {
  if (ownAttributesByPicture.has(picture)) return;
  ownAttributesByPicture.set(
    picture,
    new Map(spokenAttributeNames.map((name) => [name, picture.getAttribute(name)])),
  );
  picture.setAttribute("role", "button");
  picture.setAttribute("tabindex", "0");
  picture.setAttribute("aria-label", spokenBlurLabel);
  picture.removeAttribute("title");
}

/** Gives a picture its own attributes back. */
function speakAsBefore(picture: Element): void {
  const ownAttributes = ownAttributesByPicture.get(picture);
  if (ownAttributes === undefined) return;
  ownAttributesByPicture.delete(picture);
  for (const [name, ownValue] of ownAttributes) {
    if (ownValue === null) picture.removeAttribute(name);
    else picture.setAttribute(name, ownValue);
  }
}

const blurStrength = createBlurStrength(
  (picture) => markByPicture.get(picture) === blurredClassName,
);

/** Gives a picture one mark, or none. */
function setMark(picture: Element, mark: PictureMark | undefined): void {
  if (mark === undefined) markByPicture.delete(picture);
  else markByPicture.set(picture, mark);
  for (const otherMark of pictureMarks) {
    if (otherMark !== mark) picture.classList.remove(otherMark);
  }
  if (mark !== undefined) picture.classList.add(mark);
  if (mark === blurredClassName) {
    speakAsBlurred(picture);
    blurStrength.ensure(picture);
  } else {
    speakAsBefore(picture);
    blurStrength.restore(picture);
  }
}

/** Leaves every picture as the site sent it: the stylesheet hides nothing more. */
function standDown(): void {
  isWatchingPage = false;
  document.documentElement.classList.add(stoppedClassName);
  hoverCard?.hide();
  nearViewportObserver.disconnect();
  pageObserver.disconnect();
  forgetPictures();
}

/** Takes every mark off the page, so each picture is judged afresh. */
function forgetPictures(): void {
  for (const picture of document.querySelectorAll(
    pictureMarks.map((markName) => `.${markName}`).join(", "),
  )) {
    setMark(picture, undefined);
    blurReasonByPicture.delete(picture);
    addressCheckedByPicture.delete(picture);
  }
}

/** Starts finding and reading the page's pictures. */
function watchPage(): void {
  isWatchingPage = true;
  document.documentElement.classList.remove(stoppedClassName);
  pageObserver.observe(document.documentElement, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeOldValue: true,
    attributeFilter: ["src", "srcset", "class", "poster", "style"],
  });
  watchPicturesIn(document.documentElement);
}

/**
 * Asks the worker whether pictures are to be read here, and by what. A changed answer (a title
 * blocked, a pause, a switch in the popup) has every picture judged again; what was read in it is
 * remembered, so that costs a match, not a reading. No answer changes nothing.
 */
async function followPageState(): Promise<void> {
  const request: PageStateRequest = { kind: "pai/page-state", pageHostname: pageHostname() };
  const pageState: unknown = await chrome.runtime.sendMessage(request).catch(() => undefined);
  if (!isPageState(pageState)) {
    if (currentStateKey === "") standDown(); // never answered: hide nothing
    return;
  }
  if (pageState.stateKey === currentStateKey) return;
  currentStateKey = pageState.stateKey;
  standDown();
  if (pageState.isActive) watchPage();
}

/** Marks a picture with the verdict, unless the person already revealed it. */
function markPicture(picture: Element, match: ImageMatch | undefined): void {
  if (markByPicture.get(picture) === revealedClassName) return;
  if (match === undefined) {
    blurReasonByPicture.delete(picture);
    setMark(picture, clearedClassName);
    return;
  }
  blurReasonByPicture.set(
    picture,
    match.by === "text"
      ? `${match.term} · ${match.title}`
      : match.by === "fingerprint"
        ? `Known spoiler picture · ${match.title}`
        : `Looks like ${match.title} (picture match, beta)`,
  );
  blurTitleByPicture.set(picture, match.title);
  setMark(picture, blurredClassName);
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
  if (title === "") return hoverLineOf("unsure", title);
  const request: AskAiRequest = { kind: "pai/ask-ai", imageAddress: addressOf(picture), title };
  const answer: unknown = await chrome.runtime.sendMessage(request).catch(() => "unsure");
  const knownAnswer: OnDeviceAiAnswer =
    answer === "spoiler" || answer === "safe" ? answer : "unsure";
  return hoverLineOf(knownAnswer, title);
}

/** Asks the worker about one picture and marks it with the answer. */
async function checkPicture(picture: Element): Promise<void> {
  const imageAddress = addressOf(picture);
  if (!isWatchingPage || addressCheckedByPicture.get(picture) === imageAddress) return;
  addressCheckedByPicture.set(picture, imageAddress);
  const { width, height } = sizeOf(picture);
  if (
    !isWorthReading(width, height) ||
    !isReadableAddress(imageAddress, allowLoopbackPictures) ||
    imageAddress.length > longestImageAddressCharacters
  ) {
    // An icon or an avatar is never read; a picture held in its own address cannot be fetched.
    markPicture(picture, undefined);
    return;
  }
  // Only an image is hidden until it is read (hide-until-read.css), so only one can wait too long.
  const hiddenWait =
    hidesUntilRead && picture instanceof HTMLImageElement
      ? setTimeout(() => {
          if (markByPicture.has(picture) || !isWatchingPage) return;
          blurReasonByPicture.set(picture, stillReadingReason);
          setMark(picture, blurredClassName);
        }, longestHiddenWaitMilliseconds)
      : undefined;
  const request: CheckImageRequest = {
    kind: "pai/check-image",
    imageAddress,
    pageHostname: pageHostname(),
  };
  const verdict: unknown = await chrome.runtime.sendMessage(request).catch(() => undefined);
  clearTimeout(hiddenWait);
  if (addressCheckedByPicture.get(picture) !== imageAddress) return; // the picture changed since
  if (isImageVerdict(verdict) && verdict.kind === "stand-down") {
    // A pause or an empty block list since the page was asked about.
    void followPageState();
    return;
  }
  // A picture the worker could not judge is shown: one failure says nothing about the others.
  markPicture(
    picture,
    isImageVerdict(verdict) && verdict.kind === "blur" ? verdict.match : undefined,
  );
}

/** Checks a picture once its size and chosen source are known: an image's, once it has loaded. */
function checkWhenLoaded(picture: Element): void {
  if (!(picture instanceof HTMLImageElement)) {
    void checkPicture(picture);
  } else if (picture.complete && picture.naturalWidth > 0) {
    void checkPicture(picture);
  } else {
    picture.addEventListener("load", () => void checkPicture(picture), { once: true });
    picture.addEventListener("error", () => markPicture(picture, undefined), { once: true });
  }
}

const nearViewportObserver = new IntersectionObserver(
  (entries) => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      nearViewportObserver.unobserve(entry.target);
      checkWhenLoaded(entry.target);
    }
  },
  { rootMargin: readAheadMargin },
);

/** Starts watching every picture in or under a node. */
function watchPicturesIn(node: Node): void {
  if (!(node instanceof Element)) return;
  if (isPicture(node)) nearViewportObserver.observe(node);
  for (const picture of node.querySelectorAll(pictureSelector)) {
    if (isPicture(picture)) nearViewportObserver.observe(picture);
  }
}

/** Puts a picture's mark back when the page rewrites its class, as a framework does on a redraw. */
function keepMark(picture: Element): void {
  const expectedMark = markByPicture.get(picture);
  if (expectedMark === undefined || picture.classList.contains(expectedMark)) return;
  const repairCount = markRepairsByPicture.get(picture) ?? 0;
  if (repairCount >= mostMarkRepairs) return;
  markRepairsByPicture.set(picture, repairCount + 1);
  picture.classList.add(expectedMark);
}

const pageObserver = new MutationObserver((mutationRecords) => {
  for (const mutationRecord of mutationRecords) {
    if (mutationRecord.type === "attributes") {
      if (!(mutationRecord.target instanceof Element)) continue;
      const picture = mutationRecord.target;
      const attributeName = mutationRecord.attributeName ?? "";
      if (attributeName === "class") {
        keepMark(picture);
        continue;
      }
      if (picture.getAttribute(attributeName) === mutationRecord.oldValue) continue;
      if (!isPicture(picture)) continue;
      // A style changes for many reasons, some every frame: only another picture counts.
      const isSamePicture = (): boolean =>
        addressCheckedByPicture.get(picture) === addressOf(picture);
      if (attributeName === "style" && isSamePicture()) continue;
      // A picture given a new source is a new picture: it is hidden and read again.
      setMark(picture, undefined);
      addressCheckedByPicture.delete(picture);
      nearViewportObserver.observe(picture);
      continue;
    }
    for (const addedNode of mutationRecord.addedNodes) watchPicturesIn(addedNode);
  }
});

/** Reveals one blurred picture, for this view of the page. */
function revealPicture(picture: Element): void {
  blurReasonByPicture.delete(picture);
  setMark(picture, revealedClassName);
  hoverCard?.hide();
}

/** Returns the blurred picture a click or key is on, if the person made it. */
function blurredPictureOf(personEvent: Event): Element | undefined {
  if (!personEvent.isTrusted) return undefined;
  const picture = blurredContainerOf(personEvent, blurredClassName);
  return picture !== undefined && markByPicture.get(picture) === blurredClassName
    ? picture
    : undefined;
}

/** Installs the listeners and asks whether pictures are to be read here. */
function startProtecting(): void {
  // A click, or Enter or Space, on a blurred picture reveals it, and does not follow a link around it.
  const revealOnRequest = (personEvent: Event): void => {
    const blurredPicture = blurredPictureOf(personEvent);
    if (blurredPicture === undefined) return;
    personEvent.preventDefault();
    personEvent.stopImmediatePropagation();
    revealPicture(blurredPicture);
  };
  window.addEventListener("click", revealOnRequest, { capture: true });
  window.addEventListener(
    "keydown",
    (keyEvent) => {
      if (keyEvent.key === "Enter" || keyEvent.key === " ") revealOnRequest(keyEvent);
    },
    { capture: true },
  );

  hoverCard = installHoverCard({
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
      const request: AllowImageRequest = {
        kind: "pai/allow-image",
        imageAddress: addressOf(picture),
      };
      void chrome.runtime.sendMessage(request).catch(() => undefined);
      revealPicture(picture);
    },
  });

  // Closing a popup gives the page its focus back, and a tab shown again may be out of date.
  window.addEventListener("focus", () => void followPageState());
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") void followPageState();
  });
  void followPageState();
}

// The manifest leaves the allow-listed sites out (scripts/build_addon.ts); this is the second lock.
if (mayProtectHere()) startOnceVisible(startProtecting);
