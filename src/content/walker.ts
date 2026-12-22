/**
 * The scanner's walk (docs/ARCHITECTURE.md, data flow steps 7 and 8; PERF-05). A changed part of
 * the page is walked once, in document order, and every piece of text it holds is handed to its
 * owner: the outermost adapter card around it, or else its nearest block (a paragraph, a list
 * item, a heading, a figure...), or else, for text no block holds, the plain element around it
 * (GP-18, plainOwnerOf below), since many sites write their posts in bare divs. An owner reads its own text and the alt, title and aria-label of
 * its own elements, the words of its own links and the file names of its own images, never what a
 * nested block owns, so no text is read twice. An image that no card or block holds is its own
 * owner, and reads the link it sits in as well (GP-13): images are blurred for the words around
 * them, without looking at their pixels. An owner is finished, and handed back to be matched, once the walk has left it. The walk
 * can stop at any node and go on in a later slice.
 */

import { siteAttributeOf } from "./blur.ts";

/** The page's rules for owners, from its site adapter. */
export interface OwnerRules {
  /** Whether an element is one of the adapter's cards. */
  isCard(element: Element): boolean;
  /** Attributes the adapter names as text, read beside alt, title and aria-label. */
  readonly textAttributes: readonly string[];
  /** Whether an element is blurred now: it stays its own owner, so it can be cleared again. */
  isBlurred(element: Element): boolean;
  /** Told of each custom element the walk passes: it may hold text of its own, in a shadow root. */
  onCustomElement?(element: Element): void;
}

/** One finished owner: the element to blur or clear, and the text the matcher reads. */
export interface OwnedText {
  readonly owner: Element;
  readonly text: string;
  /** Whether a text field sits inside it; such an owner is never blurred (GP-04). */
  readonly holdsField: boolean;
  readonly isCard: boolean;
  /** Set for text loose in an element that also lays out other parts: blurred only when small. */
  readonly isLoose: boolean;
}

/** A walk over one part of the page, resumable between slices. */
export interface PageWalk {
  /** The element the walk covers. */
  readonly root: Element;
  /** Walks until the walk ends or the deadline says stop; returns the owners finished meanwhile. */
  advance(isPastDeadline: () => boolean): OwnedText[];
  /** Whether the walk has covered its whole root. */
  isDone(): boolean;
  /** Whether the walk has yet to read an element, all of it: it lies ahead of where the walk is. */
  willReach(element: Element): boolean;
}

/** The tags a block of content has: the generic fallback's containers. */
export const blockTags: ReadonlySet<string> = new Set([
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
  "FIGURE",
  "FIGCAPTION",
]);

/**
 * Returns whether an element owns its text as a block. A figure's caption is read with its figure,
 * so that a caption naming a term blurs the picture it describes, not the caption alone.
 */
export function isBlockOwner(element: Element, tagName: string = element.tagName): boolean {
  if (!blockTags.has(tagName)) return false;
  return !(tagName === "FIGCAPTION" && element.parentElement?.tagName === "FIGURE");
}

/** Tags that only style the words inside a line of text. */
const inlineTags: ReadonlySet<string> = new Set([
  ..."A ABBR B BDI BDO CITE CODE DATA DEL DFN EM FONT I INS KBD LABEL MARK Q RUBY S SAMP SMALL".split(
    " ",
  ),
  ..."SPAN STRONG SUB SUP TIME U VAR".split(" "),
]);

/**
 * Returns whether an element ends the word before it: a line break, a block, a component. The word
 * would otherwise run into the next line's first ("died<br>Ned" read as "diedNed").
 */
export function breaksWords(tagName: string): boolean {
  // A note's number is set against the word it follows: "the wedding<sup>1</sup>".
  if (tagName === "SUP" || tagName === "SUB") return true;
  return !inlineTags.has(tagName) && tagName !== "WBR";
}

/** What an element holds when it lays out parts of a page, rather than one text. */
const layoutSelector =
  "div, p, article, section, main, aside, nav, header, footer, form, ul, ol, dl, table, figure, blockquote, pre, h1, h2, h3, h4, h5, h6";
export const fieldSelector =
  "input, textarea, select, [contenteditable]:not([contenteditable='false'])";

/** The owner of a text that no card or block holds. */
interface PlainOwner {
  readonly element: Element;
  readonly isLoose: boolean;
}

/**
 * Returns the owner of text that no card or block holds, from the element the text is in: the
 * first element around it that is not inline (a div, a table header, a component), when that holds
 * this one text. When it lays out other parts too, blurring it would hide them, so the outermost
 * inline element around the text owns it; text loose in the layout itself is owned by the layout,
 * marked loose. Text straight in the body has no owner: blurring it would blur the whole page.
 */
function plainOwnerOf(
  textParent: Element,
  layoutAnswers: Map<Element, boolean>,
): PlainOwner | undefined {
  let outermostInline: Element | undefined; // the last inline element met while climbing
  let container: Element | null = textParent; // climbs to the first element that is not inline
  while (container !== null && inlineTags.has(container.tagName)) {
    outermostInline = container;
    container = container.parentElement;
  }
  const inlineOwner =
    outermostInline === undefined ? undefined : { element: outermostInline, isLoose: false };
  if (container === null || container.tagName === "BODY" || container.tagName === "HTML") {
    return inlineOwner;
  }
  let laysOutParts = layoutAnswers.get(container); // asked once an element in a walk
  if (laysOutParts === undefined) {
    laysOutParts = container.querySelector(layoutSelector) !== null;
    layoutAnswers.set(container, laysOutParts);
  }
  if (!laysOutParts) return { element: container, isLoose: false };
  return inlineOwner ?? { element: container, isLoose: true };
}

/** Tags whose text a person types or picks, or that hold no page text at all. */
const fieldTags: ReadonlySet<string> = new Set(["INPUT", "TEXTAREA", "SELECT", "OPTION"]);
const skippedTags: ReadonlySet<string> = new Set([
  "SCRIPT",
  "STYLE",
  "NOSCRIPT",
  "TEMPLATE",
  "TITLE",
]);
export const describingAttributes = ["alt", "title", "aria-label"] as const;
/** How many nodes the walk visits between looks at the clock. */
const nodesBetweenClockReads = 32;

/** Returns whether an element is a text field or an editable region. */
export function isField(element: Element, tagName: string = element.tagName): boolean {
  if (fieldTags.has(tagName)) return true;
  if (!element.hasAttribute("contenteditable")) return false;
  return element.getAttribute("contenteditable") !== "false";
}

/**
 * Returns the words of a link's last path segment that is more than a number, read from the address as written: the query
 * and fragment are dropped, and so is the host of an absolute address.
 */
export function linkSlugWords(linkAddress: string): string {
  const queryStart = linkAddress.search(/[?#]/);
  const withoutQuery = queryStart === -1 ? linkAddress : linkAddress.slice(0, queryStart);
  let path = withoutQuery.replace(/^[a-z][a-z0-9+.-]*:\/\/[^/]*/i, "");
  while (path.endsWith("/")) path = path.slice(0, -1);
  let lastSegment = path.slice(path.lastIndexOf("/") + 1);
  if (/^\d+$/.test(lastSegment)) {
    // Many sites end an address with the article's number: "/red-wedding/12345".
    const earlierPath = path.slice(0, -lastSegment.length - 1);
    lastSegment = earlierPath.slice(earlierPath.lastIndexOf("/") + 1);
  }
  let words = lastSegment; // decoded only when it holds characters written as codes
  if (lastSegment.includes("%")) {
    try {
      words = decodeURIComponent(lastSegment);
    } catch {
      // Not a real code: read as written.
    }
  }
  return words.replace(/[-_+]+/g, " ");
}

/**
 * Returns the words of an image's file name, from its src or else the first address of its srcset:
 * the query, fragment and file extension are dropped. An image written into its own address (a
 * data: or blob: address) has no file name, and gives no words.
 */
export function imageFileNameWords(image: Element): string {
  const sourceAddress = image.getAttribute("src");
  const firstSourceSetAddress = image.getAttribute("srcset")?.trim().split(/\s+/, 1)[0];
  const imageAddress =
    sourceAddress !== null && sourceAddress.trim().length > 0
      ? sourceAddress.trim()
      : (firstSourceSetAddress ?? "");
  return fileNameWordsOf(imageAddress);
}

/** Returns the words of a media file's name, from its address, without its extension. */
export function fileNameWordsOf(mediaAddress: string): string {
  if (/^(data|blob):/i.test(mediaAddress)) return "";
  return linkSlugWords(mediaAddress).replace(/\.[a-z0-9]{2,5}$/i, "");
}

/** The addresses in an element's own style: its background pictures. */
const styleAddressPattern = /url\(\s*["']?([^"')]+)/g;

/**
 * Returns the words of the file names of the pictures an element paints as its background, from its
 * style attribute; undefined when it paints none. One a stylesheet sets is not seen: asking for
 * every element's computed style would cost more than the whole walk.
 */
export function backgroundFileNameWords(element: Element): string | undefined {
  const ownStyle = element.getAttribute("style");
  if (ownStyle?.includes("url(") !== true) return undefined;
  return [...ownStyle.matchAll(styleAddressPattern)]
    .map((match) => fileNameWordsOf(match[1] ?? ""))
    .join("\n");
}

/** An owner the walk is inside. */
interface OpenOwner {
  readonly element: Element;
  readonly isCard: boolean;
  readonly isLoose: boolean;
  textParts: string[];
  readonly attributeParts: string[];
  holdsField: boolean;
}

/** Starts a walk over one element and everything inside it. */
export function createPageWalk(root: Element, rules: OwnerRules): PageWalk {
  const attributesToRead = [...describingAttributes, ...rules.textAttributes];
  const openOwners: OpenOwner[] = [];
  const layoutAnswers = new Map<Element, boolean>(); // whether an element lays out other parts
  let walkIsDone = false;
  // A plain depth-first walk over firstChild and nextSibling: leaving an element is a step up the
  // tree, so the walk knows when an owner ends without asking the page whether a node is inside it.
  let nextNodeToRead: Node | null = root.firstChild; // where the walk goes on; null at the end

  /** Reads an element's describing attributes and link words into the innermost owner. */
  function readAttributes(element: Element, tagName: string = element.tagName): void {
    const owner = openOwners.at(-1);
    if (owner === undefined || !element.hasAttributes()) return;
    for (const attributeName of attributesToRead) {
      // Read as the site wrote it: a blurred block's label is Plot Armor's words, not the page's.
      const attributeValue = siteAttributeOf(element, attributeName);
      if (attributeValue !== null) owner.attributeParts.push(attributeValue);
    }
    if (tagName === "A") {
      const linkAddress = element.getAttribute("href");
      if (linkAddress !== null) owner.attributeParts.push(linkSlugWords(linkAddress));
    }
    const backgroundWords = backgroundFileNameWords(element);
    if (backgroundWords !== undefined) owner.attributeParts.push(backgroundWords);
    const isMedia = tagName === "IMG" || tagName === "VIDEO";
    if (isMedia) owner.attributeParts.push(imageFileNameWords(element));
    if (tagName === "VIDEO") {
      owner.attributeParts.push(fileNameWordsOf(element.getAttribute("poster") ?? ""));
    }
    if (isMedia || backgroundWords !== undefined) {
      // A picture that owns itself reads the link around it, which no owner read before it.
      if (owner.element === element && !blockTags.has(tagName)) {
        const linkAddress = element.closest("a[href]")?.getAttribute("href");
        if (linkAddress !== undefined && linkAddress !== null) {
          owner.attributeParts.push(linkSlugWords(linkAddress));
        }
      }
    }
  }

  /**
   * Opens an owner for an element if it is one: a card, a block outside any card, or a picture or
   * video that no owner holds. A background behind other parts of the page is no such picture:
   * blurring it would blur them all.
   */
  function openOwnerFor(element: Element, tagName: string = element.tagName): void {
    if (openOwners[0]?.isCard === true) return; // the outermost card owns all inside it
    const elementIsCard = rules.isCard(element);
    const isUnheldImage =
      openOwners.length === 0 &&
      (tagName === "IMG" ||
        tagName === "VIDEO" ||
        (tagName !== "BODY" &&
          tagName !== "HTML" &&
          backgroundFileNameWords(element) !== undefined &&
          element.querySelector(layoutSelector) === null));
    const isBlurredPlainOwner = openOwners.length === 0 && rules.isBlurred(element);
    if (!elementIsCard && !isBlockOwner(element, tagName) && !isUnheldImage && !isBlurredPlainOwner)
      return;
    openOwners.push({
      element,
      isCard: elementIsCard,
      isLoose: false,
      textParts: [],
      attributeParts: [],
      holdsField: false,
    });
  }

  /**
   * Opens the plain owner of a text no owner holds, from the element the text is in, and reads the attributes of the elements
   * between the two, which the walk passed before the owner was known.
   */
  function openPlainOwnerOf(textParent: Element): void {
    const plainOwner = plainOwnerOf(textParent, layoutAnswers);
    if (plainOwner === undefined || !root.contains(plainOwner.element)) return;
    openOwners.push({
      element: plainOwner.element,
      isCard: false,
      isLoose: plainOwner.isLoose,
      textParts: [],
      attributeParts: [],
      holdsField: plainOwner.element.querySelector(fieldSelector) !== null,
    });
    for (
      let passed: Element | null = textParent;
      passed !== null;
      passed = passed === plainOwner.element ? null : passed.parentElement
    ) {
      readAttributes(passed);
    }
  }

  /**
   * Hands a text to the innermost owner, opening its plain owner when nothing holds it. The text
   * comes from a text node, or from an element that holds nothing else.
   */
  function readText(text: string, textNode: Node): void {
    if (openOwners.length === 0 && text.trim() !== "") {
      const textParent = textNode instanceof Element ? textNode : textNode.parentElement;
      if (textParent !== null) openPlainOwnerOf(textParent);
    }
    openOwners.at(-1)?.textParts.push(text);
  }

  /** Ends the word the innermost owner was reading. */
  function breakWord(): void {
    openOwners.at(-1)?.textParts.push("\n");
  }

  /** Closes an owner and returns what it read; its parent owner sees a break where it was. */
  function closeOwner(): OwnedText | undefined {
    const closing = openOwners.pop();
    if (closing === undefined) return undefined;
    const parent = openOwners.at(-1);
    if (parent !== undefined) parent.textParts.push("\n");
    return {
      owner: closing.element,
      text: [closing.textParts.join(""), ...closing.attributeParts].join("\n"),
      holdsField: closing.holdsField,
      isCard: closing.isCard,
      isLoose: closing.isLoose,
    };
  }

  /** Steps past a node: to its next sibling, or up, closing every owner the walk leaves. */
  function stepPast(node: Node, finished: OwnedText[]): Node | null {
    let currentNode: Node = node; // climbs until a next sibling exists, or the root is reached
    for (;;) {
      if (openOwners.at(-1)?.element === currentNode) {
        const closed = closeOwner();
        if (closed !== undefined) finished.push(closed);
      }
      if (currentNode === root) return null;
      const nextSibling = currentNode.nextSibling;
      if (nextSibling !== null) return nextSibling;
      const parentNode = currentNode.parentNode;
      if (parentNode === null) return null;
      currentNode = parentNode;
      if (openOwners.length > 0 && breaksWords(currentNode.nodeName)) breakWord();
    }
  }

  // The root may itself be an owner, inside an owner that is not walked (its text is the root's).
  // A script the page adds, or its new title, is a root of its own, and is no more read than below.
  if (
    skippedTags.has(root.tagName) ||
    isField(root) ||
    root.closest("[contenteditable]:not([contenteditable='false'])") !== null
  ) {
    walkIsDone = true;
  } else {
    if (root.tagName.includes("-")) rules.onCustomElement?.(root);
    openOwnerFor(root);
    readAttributes(root);
  }

  return {
    root,
    advance(isPastDeadline: () => boolean): OwnedText[] {
      const finished: OwnedText[] = [];
      if (walkIsDone) return finished;
      if (nextNodeToRead === null) {
        // An empty root: only its own owner is left to close.
        while (openOwners.length > 0) {
          const closed = closeOwner();
          if (closed !== undefined) finished.push(closed);
        }
        walkIsDone = true;
        return finished;
      }
      let visitedSinceClockRead = 0; // nodes visited since the deadline was last asked
      let node: Node | null = nextNodeToRead; // the node being read
      while (node !== null) {
        if (node.nodeType === Node.TEXT_NODE) {
          readText(node.nodeValue ?? "", node);
          node = stepPast(node, finished);
        } else if (node.nodeType === Node.ELEMENT_NODE) {
          const element = node as Element;
          const tagName = element.tagName; // read once: each read crosses into the browser
          const endsWord = breaksWords(tagName);
          if (endsWord) breakWord();
          if (skippedTags.has(tagName)) {
            node = stepPast(element, finished);
          } else if (isField(element, tagName)) {
            // The person's own typing is never read, and its owner is never blurred.
            const owner = openOwners.at(-1);
            if (owner !== undefined) owner.holdsField = true;
            node = stepPast(element, finished);
          } else {
            if (tagName.includes("-")) rules.onCustomElement?.(element);
            openOwnerFor(element, tagName);
            readAttributes(element, tagName);
            if (element.firstElementChild === null) {
              // Nothing but text inside, as in most elements: read at once, not node by node.
              readText(element.textContent ?? "", element);
              if (endsWord) breakWord();
              node = stepPast(element, finished);
            } else {
              node = element.firstChild;
            }
          }
        } else {
          node = stepPast(node, finished); // comments and other nodes hold nothing to read
        }
        visitedSinceClockRead += 1;
        if (visitedSinceClockRead >= nodesBetweenClockReads) {
          visitedSinceClockRead = 0;
          if (node !== null && isPastDeadline()) {
            nextNodeToRead = node;
            return finished;
          }
        }
      }
      while (openOwners.length > 0) {
        const closed = closeOwner();
        if (closed !== undefined) finished.push(closed);
      }
      nextNodeToRead = null;
      walkIsDone = true;
      return finished;
    },
    isDone(): boolean {
      return walkIsDone;
    },
    willReach(element: Element): boolean {
      if (walkIsDone || nextNodeToRead === null || !root.contains(element)) return false;
      if (nextNodeToRead === element || nextNodeToRead.contains(element)) return true;
      // An element around the walk's place has been partly read already.
      if (element.contains(nextNodeToRead)) return false;
      return (
        (nextNodeToRead.compareDocumentPosition(element) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0
      );
    },
  };
}

/** Returns the text one owner reads, by itself: for a "Not a spoiler" fingerprint. */
export function ownedTextOf(owner: Element, rules: OwnerRules): string {
  const walk = createPageWalk(owner, rules);
  const finished = walk.advance(() => false);
  return finished.find((owned) => owned.owner === owner)?.text ?? "";
}

/** Returns the element whose walk covers a changed node: its card, block or plain owner, or itself. */
export function walkRootOf(changedNode: Node, rules: OwnerRules): Element | undefined {
  const startingElement = changedNode instanceof Element ? changedNode : changedNode.parentElement;
  if (startingElement === null) return undefined;
  let outermostCard: Element | undefined; // the last card met while climbing
  let nearestBlock: Element | undefined; // the first block met while climbing
  let nearestBlurred: Element | undefined; // the first blurred element met while climbing
  for (
    let ancestor: Element | null = startingElement;
    ancestor !== null;
    ancestor = ancestor.parentElement
  ) {
    if (rules.isCard(ancestor)) outermostCard = ancestor;
    if (nearestBlock === undefined && isBlockOwner(ancestor)) nearestBlock = ancestor;
    if (nearestBlurred === undefined && rules.isBlurred(ancestor)) nearestBlurred = ancestor;
  }
  const isInText = changedNode !== startingElement || inlineTags.has(startingElement.tagName);
  return (
    outermostCard ??
    nearestBlock ??
    nearestBlurred ??
    (isInText ? plainOwnerOf(startingElement, new Map())?.element : undefined) ??
    startingElement
  );
}
