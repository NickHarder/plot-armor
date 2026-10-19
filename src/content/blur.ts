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

/** Why each blurred container is blurred, kept out of the DOM. */
const blurReasonByContainer = new WeakMap<Element, TermMatch>();

/** Blurs a container and remembers why, unless the person already revealed it. */
export function blurContainer(container: Element, reason: TermMatch): void {
  if (container.classList.contains(revealedClassName)) return;
  blurReasonByContainer.set(container, reason);
  container.classList.add(blurClassName);
}

/** Clears a container's blur, when its text no longer matches. */
export function clearContainer(container: Element): void {
  blurReasonByContainer.delete(container);
  container.classList.remove(blurClassName);
}

/** Reveals one blurred container, for this view of the page. */
export function revealContainer(container: Element): void {
  blurReasonByContainer.delete(container);
  container.classList.remove(blurClassName);
  container.classList.add(revealedClassName);
}

/** Removes every class the extension wrote, leaving the page as the site sent it. */
export function removeEveryMark(root: ParentNode): void {
  for (const markedElement of root.querySelectorAll(
    `.${pendingClassName}, .${blurClassName}, .${revealedClassName}`,
  )) {
    markedElement.classList.remove(pendingClassName, blurClassName, revealedClassName);
  }
}
