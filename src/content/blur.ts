/**
 * What the content script writes into the page: fixed class names only. Why a block is blurred
 * (its term and pack) stays in a WeakMap in the isolated world, where the page's scripts cannot
 * read it (SEC-01, trust boundary TB-01).
 */
import type { TermMatch } from "../matcher/matcher.ts";

/** The classes the page may see; nothing else is ever written. */
export const pendingClassName = "sg-pending";
export const blurClassName = "sg-blur";
export const revealedClassName = "sg-revealed";
export const clearClassName = "sg-clear";
/** On the root element once protection has stopped, so the stylesheet hides nothing. */
export const stoppedClassName = "sg-off";

/** Why each blurred container is blurred, kept out of the DOM. */
const blurReasonByContainer = new WeakMap<Element, TermMatch>();

/**
 * What a screen reader hears in place of a blurred block: fixed words, never the term or pack
 * (SEC-01). The blur is only visual, so without this a screen reader would read the spoiler aloud.
 */
export const spokenBlurLabel = "Spoiler blocked by Plot Armor. Press to show it.";

/** The attributes a blur takes over for screen readers, and gives back when it ends. */
const spokenAttributeNames = ["role", "tabindex", "aria-label"] as const;

/** A blurred container's own values of those attributes, and the children it made inert. */
interface SpokenState {
  readonly ownValues: ReadonlyMap<string, string | null>;
  readonly inertChildren: readonly HTMLElement[];
}
const spokenStateByContainer = new WeakMap<Element, SpokenState>();

/**
 * Has screen readers and the keyboard meet a blurred block as one button named by
 * spokenBlurLabel: its children become inert, so their text and links are neither read nor
 * focused, and Enter or Space on it reveals it (installKeyboardReveal).
 */
function hideFromScreenReaders(container: Element): void {
  if (spokenStateByContainer.has(container)) return;
  const ownValues = new Map(
    spokenAttributeNames.map((attributeName) => [
      attributeName,
      container.getAttribute(attributeName),
    ]),
  );
  const inertChildren: HTMLElement[] = [];
  for (const child of container.children) {
    if (child instanceof HTMLElement && !child.inert) {
      child.inert = true;
      inertChildren.push(child);
    }
  }
  spokenStateByContainer.set(container, { ownValues, inertChildren });
  container.setAttribute("role", "button");
  container.setAttribute("tabindex", "0");
  container.setAttribute("aria-label", spokenBlurLabel);
}

/** Gives a container back its own attributes and children, as the site wrote them. */
function restoreForScreenReaders(container: Element): void {
  const spokenState = spokenStateByContainer.get(container);
  if (spokenState === undefined) return;
  spokenStateByContainer.delete(container);
  for (const [attributeName, ownValue] of spokenState.ownValues) {
    if (ownValue === null) container.removeAttribute(attributeName);
    else container.setAttribute(attributeName, ownValue);
  }
  for (const child of spokenState.inertChildren) child.inert = false;
}

/** Blurs a container and remembers why, unless the person already revealed it. */
export function blurContainer(container: Element, reason: TermMatch): void {
  if (container.classList.contains(revealedClassName)) return;
  blurReasonByContainer.set(container, reason);
  container.classList.remove(clearClassName);
  container.classList.add(blurClassName);
  hideFromScreenReaders(container);
}

/** Returns why a container is blurred, from the isolated world's memory, or undefined. */
export function blurReasonOf(container: Element): TermMatch | undefined {
  return blurReasonByContainer.get(container);
}

/** Clears a container's blur when its text does not match; an adapter card is also marked clear. */
export function clearContainer(container: Element, marksClear: boolean): void {
  blurReasonByContainer.delete(container);
  restoreForScreenReaders(container);
  // Removing an absent class still rewrites the attribute, and every rewrite costs a restyle.
  if (container.classList.contains(blurClassName)) container.classList.remove(blurClassName);
  if (marksClear && !container.classList.contains(clearClassName)) {
    container.classList.add(clearClassName);
  }
}

/** Reveals one blurred container, for this view of the page. */
export function revealContainer(container: Element): void {
  blurReasonByContainer.delete(container);
  restoreForScreenReaders(container);
  container.classList.remove(blurClassName);
  container.classList.add(revealedClassName);
}

/**
 * Leaves the page as the site sent it: the root is marked stopped, so the stylesheet hides no card,
 * and every other class the extension wrote is removed.
 */
export function stopMarking(pageDocument: Document): void {
  pageDocument.documentElement.classList.add(stoppedClassName);
  const markedClassNames = [pendingClassName, blurClassName, revealedClassName, clearClassName];
  const markedSelector = markedClassNames.map((className) => `.${className}`).join(", ");
  for (const markedElement of pageDocument.querySelectorAll(markedSelector)) {
    restoreForScreenReaders(markedElement);
    markedElement.classList.remove(...markedClassNames);
  }
}
