/**
 * The page reducer (docs/ARCHITECTURE.md, how the golden pages are made): run inside the browser
 * on a recorded page, it returns the page's HTML with its element structure and the structural
 * attributes adapters read (id, class, role, slot, data-testid and a few layout ones) kept, and
 * everything a person wrote or is identified by replaced: every text node and every other
 * attribute value become filler of the same length, links point nowhere, images lose their
 * addresses, and scripts, styles, frames and comments are dropped. A recorded page can then be
 * committed without a real post, name or link in it (docs/AUDIT.md, the test-data defense).
 *
 * The function is passed to page.evaluate, which sends its source to the page, so it uses nothing
 * defined outside its own body.
 */
export function reducePageInBrowser(): string {
  const structuralAttributes = new Set([
    "id",
    "class",
    "role",
    "slot",
    "data-testid",
    "type",
    "dir",
    "lang",
    "hidden",
    "part",
    "tabindex",
    "width",
    "height",
    "colspan",
    "rowspan",
  ]);
  const droppedElementSelector = "script, style, noscript, link, iframe, template, object, embed";
  const fillerWords = [
    "lorem",
    "ipsum",
    "dolor",
    "sit",
    "amet",
    "consectetur",
    "adipiscing",
    "elit",
    "sed",
    "tempor",
  ];
  const fillerState = { nextWordIndex: 0 };

  /** Returns filler text of exactly the given length, at least one character. */
  const fillerOfLength = (targetLength: number): string => {
    const fillerParts: string[] = [];
    let fillerLength = 0; // grows with each filler word until it reaches the target
    while (fillerLength < targetLength) {
      const fillerWord = fillerWords[fillerState.nextWordIndex % fillerWords.length] ?? "lorem";
      fillerState.nextWordIndex += 1;
      fillerParts.push(fillerWord);
      fillerLength += fillerWord.length + 1;
    }
    return fillerParts.join(" ").slice(0, Math.max(targetLength, 1));
  };

  const reducedRoot = document.documentElement.cloneNode(true);
  if (!(reducedRoot instanceof Element)) return "";
  for (const droppedElement of reducedRoot.querySelectorAll(droppedElementSelector))
    droppedElement.remove();
  for (const metaElement of reducedRoot.querySelectorAll("meta:not([charset])"))
    metaElement.remove();

  const nodeWalker = document.createTreeWalker(
    reducedRoot,
    NodeFilter.SHOW_TEXT | NodeFilter.SHOW_COMMENT,
  );
  const textNodes: Text[] = [];
  const commentNodes: Comment[] = [];
  for (
    let walkedNode = nodeWalker.nextNode();
    walkedNode !== null;
    walkedNode = nodeWalker.nextNode()
  ) {
    if (walkedNode instanceof Comment) commentNodes.push(walkedNode);
    if (walkedNode instanceof Text) textNodes.push(walkedNode);
  }
  for (const commentNode of commentNodes) commentNode.remove();
  for (const textNode of textNodes) {
    const originalText = textNode.data;
    const trimmedLength = originalText.trim().length;
    if (trimmedLength === 0) continue;
    const leadingSpace = /^\s*/.exec(originalText)?.[0] ?? "";
    const trailingSpace = /\s*$/.exec(originalText)?.[0] ?? "";
    textNode.data = `${leadingSpace}${fillerOfLength(trimmedLength)}${trailingSpace}`;
  }

  for (const element of [reducedRoot, ...reducedRoot.querySelectorAll("*")]) {
    for (const attributeName of element.getAttributeNames()) {
      if (structuralAttributes.has(attributeName)) continue;
      const isDropped =
        attributeName === "src" ||
        attributeName === "srcset" ||
        attributeName === "style" ||
        attributeName.startsWith("on");
      if (isDropped) {
        element.removeAttribute(attributeName);
      } else if (attributeName === "href") {
        element.setAttribute("href", "/reduced/link");
      } else {
        const originalValue = element.getAttribute(attributeName) ?? "";
        element.setAttribute(
          attributeName,
          originalValue.length === 0 ? "" : fillerOfLength(originalValue.length),
        );
      }
    }
  }
  return `<!doctype html>\n${reducedRoot.outerHTML}`;
}
