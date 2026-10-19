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

/** Blurs a container and remembers why, unless the person already revealed it. */
export function blurContainer(container: Element, reason: TermMatch): void {
  if (container.classList.contains(revealedClassName)) return;
  blurReasonByContainer.set(container, reason);
  container.classList.remove(clearClassName);
  container.classList.add(blurClassName);
}

/** Returns why a container is blurred, from the isolated world's memory, or undefined. */
export function blurReasonOf(container: Element): TermMatch | undefined {
  return blurReasonByContainer.get(container);
}

/** Clears a container's blur when its text does not match; an adapter card is also marked clear. */
export function clearContainer(container: Element, marksClear: boolean): void {
  blurReasonByContainer.delete(container);
  // Removing an absent class still rewrites the attribute, and every rewrite costs a restyle.
  if (container.classList.contains(blurClassName)) container.classList.remove(blurClassName);
  if (marksClear && !container.classList.contains(clearClassName)) {
    container.classList.add(clearClassName);
  }
}

/** Reveals one blurred container, for this view of the page. */
export function revealContainer(container: Element): void {
  blurReasonByContainer.delete(container);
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
    markedElement.classList.remove(...markedClassNames);
  }
}
