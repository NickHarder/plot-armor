/**
 * What the content script writes into the page: fixed class names only. Why a block is blurred
 * (its term and pack) stays in a WeakMap in the isolated world, where the page's scripts cannot
 * read it (SEC-01, trust boundary TB-01).
 */
import type { TermMatch } from "../matcher/matcher.ts";
import { createBlurStrength } from "./blur-strength.ts";

/** The classes the page may see; nothing else is ever written. */
export const pendingClassName = "sg-pending";
export const blurClassName = "sg-blur";
export const revealedClassName = "sg-revealed";
export const clearClassName = "sg-clear";
/** On the root element once protection has stopped, so the stylesheet hides nothing. */
export const stoppedClassName = "sg-off";

/** The marks a container can carry once it is read; one at a time. */
type ContainerMark = typeof blurClassName | typeof revealedClassName | typeof clearClassName;
const containerMarks: readonly ContainerMark[] = [blurClassName, revealedClassName, clearClassName];

/** The mark each container should carry, kept out of the page's reach. */
const markByContainer = new WeakMap<Element, ContainerMark>();
/** How often each container's mark was put back after the page rewrote its class. */
const markRepairsByContainer = new WeakMap<Element, number>();
/** A page that keeps removing a mark is let have its way after this many repairs. */
const mostMarkRepairs = 50;

/**
 * Puts a mark back when the page rewrites a marked container's class or label, as a framework does when it
 * draws a component again: the blur would otherwise vanish with the page's own change.
 */
const markKeeper = new MutationObserver((mutationRecords) => {
  for (const container of new Set(mutationRecords.map((record) => record.target as Element))) {
    const expectedMark = markByContainer.get(container);
    if (expectedMark === undefined) continue;
    const hasMark = container.classList.contains(expectedMark);
    const spokenState = spokenStateByContainer.get(container);
    const siteLabel = container.getAttribute("aria-label");
    const hasLabel = spokenState === undefined || siteLabel === spokenBlurLabel;
    if (hasMark && hasLabel) continue;
    const repairCount = markRepairsByContainer.get(container) ?? 0;
    if (repairCount >= mostMarkRepairs) continue;
    markRepairsByContainer.set(container, repairCount + 1);
    if (!hasMark) container.classList.add(expectedMark);
    if (!hasLabel) {
      // The site's new label is given back when the blur ends; until then it could spoil aloud.
      spokenState?.ownValues.set("aria-label", siteLabel);
      container.setAttribute("aria-label", spokenBlurLabel);
    }
  }
});

/** Gives a container one mark, or none; an unchanged class is not rewritten (it costs a restyle). */
function setMark(container: Element, mark: ContainerMark | undefined): void {
  // Most blocks are read, match nothing and never had a mark: nothing to take off, seen in one look.
  if (mark === undefined && !(container.getAttribute("class")?.includes("sg-") ?? false)) {
    markByContainer.delete(container);
    return;
  }
  for (const otherMark of containerMarks) {
    if (otherMark !== mark && container.classList.contains(otherMark)) {
      container.classList.remove(otherMark);
    }
  }
  if (mark === undefined) {
    markByContainer.delete(container);
    return;
  }
  if (!container.classList.contains(mark)) container.classList.add(mark);
  if (!markByContainer.has(container)) {
    markKeeper.observe(container, { attributes: true, attributeFilter: ["class", "aria-label"] });
  }
  markByContainer.set(container, mark);
}

/** Returns whether a container is blurred now, whatever classes the page wrote on it. */
export function isBlurred(container: Element): boolean {
  return markByContainer.get(container) === blurClassName;
}

const blurStrength = createBlurStrength(isBlurred);

/** Why each blurred container is blurred, kept out of the DOM. */
const blurReasonByContainer = new WeakMap<Element, TermMatch>();

/** The words each revealed container held when the person revealed it. */
const revealedWordsByContainer = new WeakMap<Element, ReadonlySet<string>>();

/** Returns a text's distinct words. */
function wordsOf(text: string): Set<string> {
  return new Set(text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []);
}

/**
 * Returns whether the person revealed this container and it still holds what they revealed: at
 * least half of its words. A like count that ticks or a "show more" keeps it revealed; a feed that
 * puts another post in the same element does not.
 */
export function isStillRevealed(container: Element, currentText: string): boolean {
  const revealedWords = revealedWordsByContainer.get(container);
  if (revealedWords === undefined) return false;
  const currentWords = wordsOf(currentText);
  const keptWordCount = [...revealedWords].filter((word) => currentWords.has(word)).length;
  if (keptWordCount * 2 >= revealedWords.size) {
    setMark(container, revealedClassName);
    return true;
  }
  revealedWordsByContainer.delete(container);
  return false;
}

/**
 * What a screen reader hears in place of a blurred block: fixed words, never the term or pack
 * (SEC-01). The blur is only visual, so without this a screen reader would read the spoiler aloud.
 */
export const spokenBlurLabel = "Spoiler blocked by Plot Armor. Press to show it.";

/** The attributes a blur takes over for screen readers, and gives back when it ends. */
const spokenAttributeNames = ["role", "tabindex", "aria-label", "title"] as const;

/** A blurred container's own values of those attributes, and the children it made inert. */
interface SpokenState {
  readonly ownValues: Map<string, string | null>;
  readonly inertChildren: Set<HTMLElement>;
}
const spokenStateByContainer = new WeakMap<Element, SpokenState>();

/**
 * Returns an attribute as the site wrote it, even while a blur has taken it over, so a block whose
 * own label names the term is still read by it.
 */
export function siteAttributeOf(element: Element, attributeName: string): string | null {
  const ownValues = spokenStateByContainer.get(element)?.ownValues;
  return ownValues?.has(attributeName) === true
    ? (ownValues.get(attributeName) ?? null)
    : element.getAttribute(attributeName);
}

/**
 * Has screen readers and the keyboard meet a blurred block as one button named by
 * spokenBlurLabel: its children become inert, so their text and links are neither read nor
 * focused, and Enter or Space on it reveals it (src/content/main.ts). Its own tooltip goes too,
 * since a title can hold the spoiler. Called again, it covers children added since.
 */
function hideFromScreenReaders(container: Element): void {
  let spokenState = spokenStateByContainer.get(container); // made on the first call
  if (spokenState === undefined) {
    const ownValues = new Map(
      spokenAttributeNames.map((attributeName) => [
        attributeName,
        container.getAttribute(attributeName),
      ]),
    );
    spokenState = { ownValues, inertChildren: new Set() };
    spokenStateByContainer.set(container, spokenState);
    container.setAttribute("role", "button");
    container.setAttribute("tabindex", "0");
    container.setAttribute("aria-label", spokenBlurLabel);
    container.removeAttribute("title");
  }
  for (const child of container.children) {
    if (child instanceof HTMLElement && !child.inert) {
      child.inert = true;
      spokenState.inertChildren.add(child);
    }
  }
}

/** Gives a container back its own attributes, styles and children, as the site wrote them. */
function restoreAsWritten(container: Element): void {
  blurStrength.restore(container);
  const spokenState = spokenStateByContainer.get(container);
  if (spokenState === undefined) return;
  spokenStateByContainer.delete(container);
  for (const [attributeName, ownValue] of spokenState.ownValues) {
    if (ownValue === null) container.removeAttribute(attributeName);
    else container.setAttribute(attributeName, ownValue);
  }
  for (const child of spokenState.inertChildren) child.inert = false;
}

/** Blurs a container and remembers why. */
export function blurContainer(container: Element, reason: TermMatch): void {
  blurReasonByContainer.set(container, reason);
  setMark(container, blurClassName);
  hideFromScreenReaders(container);
  blurStrength.ensure(container);
}

/**
 * Returns the blurred container a person's event is on, the innermost. The event's own path is read,
 * not its target: seen from the page, an event inside a web component is on the component.
 */
export function blurredContainerOf(
  personEvent: Event,
  className: string = blurClassName,
): Element | undefined {
  return personEvent
    .composedPath()
    .find(
      (target): target is Element =>
        target instanceof Element && target.classList.contains(className),
    );
}

/** Returns why a container is blurred, from the isolated world's memory, or undefined. */
export function blurReasonOf(container: Element): TermMatch | undefined {
  return blurReasonByContainer.get(container);
}

/** Clears a container's blur when its text does not match; an adapter card is also marked clear. */
export function clearContainer(container: Element, marksClear: boolean): void {
  blurReasonByContainer.delete(container);
  restoreAsWritten(container);
  setMark(container, marksClear ? clearClassName : undefined);
}

/** Reveals one blurred container, for as long as it holds this text. */
export function revealContainer(container: Element, ownText: string): void {
  blurReasonByContainer.delete(container);
  revealedWordsByContainer.set(container, wordsOf(ownText));
  restoreAsWritten(container);
  setMark(container, revealedClassName);
}

/**
 * Leaves the page as the site sent it: the root is marked stopped, so the stylesheet hides no card,
 * and every other class the extension wrote is removed, in the page and in its shadow roots.
 */
export function stopMarking(pageDocument: Document, shadowRoots: readonly ShadowRoot[]): void {
  pageDocument.documentElement.classList.add(stoppedClassName);
  const markedSelector = [pendingClassName, ...containerMarks]
    .map((className) => `.${className}`)
    .join(", ");
  const markedElements = [pageDocument, ...shadowRoots].flatMap((tree) => [
    ...tree.querySelectorAll(markedSelector),
  ]);
  for (const markedElement of markedElements) {
    blurReasonByContainer.delete(markedElement);
    restoreAsWritten(markedElement);
    setMark(markedElement, undefined);
    markedElement.classList.remove(pendingClassName);
  }
}

/** Lets the stylesheet hide unread cards again, once protection starts or resumes. */
export function startMarking(pageDocument: Document): void {
  if (pageDocument.documentElement.classList.contains(stoppedClassName)) {
    pageDocument.documentElement.classList.remove(stoppedClassName);
  }
}
