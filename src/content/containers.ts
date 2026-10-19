/**
 * Where a node's container is (docs/ARCHITECTURE.md, data flow step 7). On a site with an adapter,
 * it is the outermost card around the node, so the whole card blurs, thumbnail included. Elsewhere
 * the generic fallback picks the nearest block ancestor by tag, without computing any style. A
 * container inside an editable field is never chosen, and a generic block that holds one is not
 * either: the person's own typing is never blurred.
 */
import type { SiteAdapter } from "../adapters/site-adapter.ts";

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

const genericBlockSelector = [...blockContainerTags].map((tag) => tag.toLowerCase()).join(",");
const editableSelector =
  "input, textarea, select, [contenteditable]:not([contenteditable='false'])";

/** Finds containers on one page. */
export interface ContainerFinder {
  /** Returns the container a node belongs to, or undefined when it has none or must not be blurred. */
  findContainer(node: Node): Element | undefined;
  /** Returns whether an element is one of the adapter's cards, which the stylesheet hides until marked. */
  isAdapterContainer(element: Element): boolean;
  /** A selector for every possible container, to scan an inserted subtree at once. */
  readonly scanSelector: string;
}

/** Creates the finder for a page, with its site's adapter or none. */
export function createContainerFinder(adapter: SiteAdapter | undefined): ContainerFinder {
  const adapterSelector = adapter === undefined ? "" : adapter.containerSelectors.join(",");

  /** Returns the outermost adapter card around an element, or undefined. */
  function outermostCard(startingElement: Element): Element | undefined {
    if (adapterSelector === "") return undefined;
    let outermost: Element | undefined; // the last card met while climbing to the root
    for (
      let ancestor: Element | null = startingElement;
      ancestor !== null;
      ancestor = ancestor.parentElement
    ) {
      if (ancestor.matches(adapterSelector)) outermost = ancestor;
    }
    return outermost;
  }

  /** Returns the nearest generic block around an element, or undefined. */
  function nearestGenericBlock(startingElement: Element): Element | undefined {
    let candidate: Element | null = startingElement; // climbs towards the root
    while (candidate !== null && !blockContainerTags.has(candidate.tagName)) {
      candidate = candidate.parentElement;
    }
    if (candidate === null || candidate.querySelector(editableSelector) !== null) return undefined;
    return candidate;
  }

  return {
    findContainer(node: Node): Element | undefined {
      const startingElement = node instanceof Element ? node : node.parentElement;
      if (startingElement === null || startingElement.closest(editableSelector) !== null)
        return undefined;
      return outermostCard(startingElement) ?? nearestGenericBlock(startingElement);
    },
    isAdapterContainer(element: Element): boolean {
      return adapterSelector !== "" && element.matches(adapterSelector);
    },
    scanSelector:
      adapterSelector === "" ? genericBlockSelector : `${genericBlockSelector},${adapterSelector}`,
  };
}
