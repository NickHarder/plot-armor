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

/** An element whose content the person edits. */
const editableRegionSelector = "[contenteditable]:not([contenteditable='false'])";

/** Tags whose own text the person types or picks. */
const editableTags: ReadonlySet<string> = new Set(["INPUT", "TEXTAREA", "SELECT", "OPTION"]);

const genericBlockSelector = [...blockContainerTags].map((tag) => tag.toLowerCase()).join(",");
const editableSelector =
  "input, textarea, select, [contenteditable]:not([contenteditable='false'])";

/** Finds containers on one page. */
export interface ContainerFinder {
  /** Returns the container a node belongs to, or undefined when it has none or must not be blurred. */
  findContainer(node: Node): Element | undefined;
  /**
   * Returns the distinct containers of many changed nodes at once: the same answer as findContainer
   * for each, with the page's editable fields looked up once for the whole batch (PF-01).
   */
  findContainersOf(changedNodes: Iterable<Node>): Set<Element>;
  /** Returns whether an element is one of the adapter's cards, which the stylesheet hides until marked. */
  isAdapterContainer(element: Element): boolean;
  /** A selector for every possible container, to scan an inserted subtree at once. */
  readonly scanSelector: string;
}

/** Creates the finder for a page, with its site's adapter or none. */
export function createContainerFinder(adapter: SiteAdapter | undefined): ContainerFinder {
  const adapterSelector = adapter === undefined ? "" : adapter.containerSelectors.join(",");
  const scanSelector =
    adapterSelector === "" ? genericBlockSelector : `${genericBlockSelector},${adapterSelector}`;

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
  function nearestBlockTag(startingElement: Element): Element | undefined {
    let candidate: Element | null = startingElement; // climbs towards the root
    while (candidate !== null && !blockContainerTags.has(candidate.tagName)) {
      candidate = candidate.parentElement;
    }
    return candidate ?? undefined;
  }

  /** Returns the nearest generic block around an element, unless it holds an editable field. */
  function nearestGenericBlock(startingElement: Element): Element | undefined {
    const candidate = nearestBlockTag(startingElement);
    if (candidate === undefined || candidate.querySelector(editableSelector) !== null) {
      return undefined;
    }
    return candidate;
  }

  /** Returns whether an element is a text field or inside an editable region; never a style read. */
  function isInsideEditable(element: Element): boolean {
    return editableTags.has(element.tagName) || element.closest(editableRegionSelector) !== null;
  }

  /** Returns an element's container: its outermost card, or its nearest block without a field. */
  function containerOf(element: Element): Element | undefined {
    const card = outermostCard(element);
    if (card !== undefined) return card;
    const block = nearestBlockTag(element);
    return block !== undefined && block.querySelector(editableSelector) === null
      ? block
      : undefined;
  }

  /** Returns the container of an element in a subtree known to hold no field. */
  function fieldFreeContainerOf(element: Element): Element | undefined {
    return outermostCard(element) ?? nearestBlockTag(element);
  }

  return {
    findContainer(node: Node): Element | undefined {
      const startingElement = node instanceof Element ? node : node.parentElement;
      if (startingElement === null || startingElement.closest(editableSelector) !== null)
        return undefined;
      return outermostCard(startingElement) ?? nearestGenericBlock(startingElement);
    },
    findContainersOf(changedNodes: Iterable<Node>): Set<Element> {
      // Only the topmost changed nodes are walked: a node whose parent changed in the same batch is
      // inside a subtree whose blocks are found once from its top. A parsed page arrives in a few
      // batches of thousands of nodes, so this is most of the saving (PF-01).
      const changedNodeSet = new Set(changedNodes);
      const containers = new Set<Element>();
      for (const changedNode of changedNodeSet) {
        // Whitespace between elements names nothing; skipping it keeps a parsed article from being
        // queued again for every line break between its children.
        if (
          changedNode.nodeType === Node.TEXT_NODE &&
          (changedNode.nodeValue ?? "").trim() === ""
        ) {
          continue;
        }
        const parentNode = changedNode.parentNode;
        if (parentNode !== null && changedNodeSet.has(parentNode)) continue;
        const topElement = changedNode instanceof Element ? changedNode : changedNode.parentElement;
        if (topElement === null || isInsideEditable(topElement)) continue;
        const ownContainer = containerOf(topElement);
        if (ownContainer !== undefined) containers.add(ownContainer);
        if (!(changedNode instanceof Element)) continue;
        // A field inside the subtree is rare; look for one once, not once per block.
        const holdsField = changedNode.querySelector(editableSelector) !== null;
        for (const innerBlock of changedNode.querySelectorAll(scanSelector)) {
          if (holdsField && isInsideEditable(innerBlock)) continue;
          const innerContainer = holdsField
            ? containerOf(innerBlock)
            : fieldFreeContainerOf(innerBlock);
          if (innerContainer !== undefined) containers.add(innerContainer);
        }
      }
      return containers;
    },
    isAdapterContainer(element: Element): boolean {
      return adapterSelector !== "" && element.matches(adapterSelector);
    },
    scanSelector,
  };
}
