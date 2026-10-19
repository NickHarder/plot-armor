/**
 * The generic fallback (docs/ARCHITECTURE.md, data flow step 7): the container of a node is its
 * nearest block ancestor by tag, found without computing any style. Site adapters arrive in
 * Phase 3. A container that is, holds or sits inside an editable field is never chosen: the
 * person's own typing is never blurred.
 */

/** The tags the generic fallback treats as one block of content. */
const blockContainerTags: ReadonlySet<string> = new Set([
  "ARTICLE",
  "LI",
  "P",
  "H1",
  "H2",
  "H3",
  "H4",
  "H5",
  "H6",
  "BLOCKQUOTE",
  "TD",
  "FIGCAPTION",
]);

/** A selector for every block container, used to scan a subtree at once. */
export const blockContainerSelector = [...blockContainerTags]
  .map((tag) => tag.toLowerCase())
  .join(",");

const editableSelector =
  "input, textarea, select, [contenteditable]:not([contenteditable='false'])";

/** Returns whether an element is editable, sits inside an editable element, or holds one. */
function touchesEditableContent(element: Element): boolean {
  return (
    element.closest(editableSelector) !== null || element.querySelector(editableSelector) !== null
  );
}

/** Returns the container a node belongs to, or undefined when it has none or must not be blurred. */
export function findContainer(node: Node): Element | undefined {
  const startingElement = node instanceof Element ? node : node.parentElement;
  let candidate: Element | null = startingElement; // climbs towards the root, one ancestor at a time
  while (candidate !== null && !blockContainerTags.has(candidate.tagName)) {
    candidate = candidate.parentElement;
  }
  if (candidate === null || touchesEditableContent(candidate)) return undefined;
  return candidate;
}
