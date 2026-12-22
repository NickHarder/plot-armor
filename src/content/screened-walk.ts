/**
 * The first walk of a page (docs/ARCHITECTURE.md, data flow step 7; PF-01). Nothing is marked yet
 * and most of a page names no term, so its texts, links and labels are first looked over where they
 * stand, without working out which block owns them. Only the parts where a term could begin, and
 * every adapter card, which has to be marked read, are then walked in full (src/content/walker.ts).
 * The look may ask for too much, never too little: what it passes over could not have matched.
 */

import type { TextScreen } from "../matcher/word-index.ts";
import {
  backgroundFileNameWords,
  breaksWords,
  createPageWalk,
  describingAttributes,
  fileNameWordsOf,
  imageFileNameWords,
  linkSlugWords,
  type OwnedText,
  type OwnerRules,
  type PageWalk,
  walkRootOf,
} from "./walker.ts";

/** How many texts are looked over between looks at the clock. */
const textsBetweenClockReads = 32;
/** Finds every custom element inside the browser itself: its name holds a dash. Made once. */
let customElementPath: XPathExpression | undefined;
/** What holds words in an address: links, pictures, videos and background pictures. */
const mediaSelector = "a[href], img, video, [style*='url(']";
const wordStartPattern = /^[a-z0-9]/i;

/** Returns whether the page shows two texts that follow each other as one word: "<b>N</b>ed". */
function areJoined(earlierText: Node, laterText: Node): boolean {
  let earlierBranch: Node = earlierText; // climbs to the child of the element that holds both texts
  while (earlierBranch.nextSibling === null) {
    const parentNode = earlierBranch.parentNode;
    if (parentNode === null || breaksWords(parentNode.nodeName)) return false;
    earlierBranch = parentNode;
  }
  const sharedParent = earlierBranch.parentNode;
  if (sharedParent?.nodeName === "BODY") return false; // no block holds both, so none joins them
  let laterBranch: Node = laterText; // climbs to the same height
  while (laterBranch.parentNode !== sharedParent) {
    const parentNode = laterBranch.parentNode;
    if (parentNode === null || breaksWords(parentNode.nodeName)) return false;
    laterBranch = parentNode;
  }
  for (
    let between: Node | null = earlierBranch.nextSibling;
    between !== null && between !== laterBranch;
    between = between.nextSibling
  ) {
    if (between.nodeType === Node.ELEMENT_NODE && breaksWords(between.nodeName)) return false;
  }
  return true;
}

/** Starts the first walk of a page. Nothing under its root may carry a mark yet. */
export function createScreenedWalk(
  root: Element,
  rules: OwnerRules,
  textScreen: TextScreen,
  cardSelector: string,
): PageWalk {
  const textWalker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const nodesToRead = new Set<Node>(); // where a term could begin
  let previousText: Text | undefined; // the last text looked at that was not blank
  let hasSeenTexts = false;
  let waitingWalks: PageWalk[] | undefined; // set once the whole page has been looked over

  /** Looks at the page's next text; returns false when there is none. */
  function lookAtNextText(): boolean {
    const text = textWalker.nextNode() as Text | null;
    if (text === null) return false;
    const { data } = text;
    // A script's text is not on the page, and can be long.
    if (data.length > 200 && /^(SCRIPT|STYLE|NOSCRIPT)$/.test(text.parentNode?.nodeName ?? "")) {
      return true;
    }
    const continuesWord =
      previousText !== undefined &&
      textScreen.endsInWord() &&
      wordStartPattern.test(data) &&
      areJoined(previousText, text);
    const answer = textScreen.read(data, continuesWord);
    if (answer !== "nothing") nodesToRead.add(text);
    if (answer === "since-previous" && previousText !== undefined) nodesToRead.add(previousText);
    if (data.trim() !== "") previousText = text; // the space between two blocks belongs to neither
    return true;
  }

  /** Looks at everything of the page that is not text, and finds its cards and components. */
  function lookAtElements(): void {
    const attributeNames = [...describingAttributes, ...rules.textAttributes];
    const wordHolders = attributeNames.map((attributeName) => `[${attributeName}]`).join(", ");
    const selector = `${wordHolders}, ${mediaSelector}`;
    const isWorthReading = (words: string | null): boolean =>
      words !== null && words !== "" && textScreen.read(words, false) !== "nothing";
    const holdsOpening = (element: Element): boolean => {
      if (attributeNames.some((name) => isWorthReading(element.getAttribute(name)))) return true;
      const tagName = element.tagName;
      if (tagName === "A" && isWorthReading(linkSlugWords(element.getAttribute("href") ?? ""))) {
        return true;
      }
      if (tagName === "IMG" || tagName === "VIDEO") {
        if (isWorthReading(imageFileNameWords(element))) return true;
        const poster = element.getAttribute("poster");
        if (poster !== null && isWorthReading(fileNameWordsOf(poster))) return true;
      }
      return isWorthReading(backgroundFileNameWords(element) ?? null);
    };
    if (root.matches(selector) && holdsOpening(root)) nodesToRead.add(root);
    for (const element of root.querySelectorAll(selector)) {
      if (!holdsOpening(element)) continue;
      nodesToRead.add(element);
      // An icon's tooltip is read by the text it stands beside: the icon itself owns nothing.
      const parentElement = element.parentElement;
      const isIcon = !/^(IMG|VIDEO)$/.test(element.tagName) && element.textContent?.trim() === "";
      if (isIcon && parentElement !== null && parentElement.tagName !== "BODY") {
        nodesToRead.add(parentElement);
      }
    }
    if (cardSelector !== "") {
      if (root.matches(cardSelector)) nodesToRead.add(root);
      for (const card of root.querySelectorAll(cardSelector)) nodesToRead.add(card);
    }
    customElementPath ??= document.createExpression(
      "descendant-or-self::*[contains(local-name(), '-')]",
    );
    const customElements = customElementPath.evaluate(root, XPathResult.ORDERED_NODE_SNAPSHOT_TYPE);
    for (let index = 0; index < customElements.snapshotLength; index += 1) {
      rules.onCustomElement?.(customElements.snapshotItem(index) as Element);
    }
  }

  return {
    root,
    advance(isPastDeadline: () => boolean): OwnedText[] {
      const T0 = performance.now();
      try {
        while (!hasSeenTexts) {
          for (let count = 0; count < textsBetweenClockReads && !hasSeenTexts; count += 1) {
            hasSeenTexts = !lookAtNextText();
          }
          if (isPastDeadline()) return [];
        }
        if (waitingWalks === undefined) {
          const T1 = performance.now();
          lookAtElements();
          console.log("ELS", (performance.now() - T1).toFixed(1), nodesToRead.size);
          const partsToWalk = new Set<Element>();
          for (const node of nodesToRead) {
            const partToWalk = walkRootOf(node, rules);
            if (partToWalk !== undefined) partsToWalk.add(partToWalk);
          }
          console.log(
            "PARTS",
            partsToWalk.size,
            (performance.now() - T1).toFixed(1),
            [...partsToWalk]
              .map((p) => p.tagName)
              .join()
              .slice(0, 300),
          );
          nodesToRead.clear();
          waitingWalks = [...partsToWalk].reverse().map((part) => createPageWalk(part, rules));
        }
        const finished: OwnedText[] = [];
        for (;;) {
          const nextWalk = waitingWalks.at(-1);
          if (nextWalk === undefined || isPastDeadline()) return finished;
          finished.push(...nextWalk.advance(isPastDeadline));
          if (nextWalk.isDone()) waitingWalks.pop();
        }
      } finally {
        console.log(
          "ADV",
          T0.toFixed(1),
          (performance.now() - T0).toFixed(1),
          "n",
          nodesToRead.size,
          "w",
          waitingWalks?.length,
        );
      }
    },
    isDone: () => waitingWalks?.length === 0,
    willReach(element: Element): boolean {
      if (hasSeenTexts || !root.contains(element)) return false;
      const place = textWalker.currentNode;
      if (place === root) return element !== root;
      if (element.contains(place)) return false;
      return (place.compareDocumentPosition(element) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0;
    },
  };
}
