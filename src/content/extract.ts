/**
 * The text of a container the matcher reads: its visible text, the alt, title and aria-label of it
 * and its descendants, and the words of its links' last path segments ("hodor-holds-the-door").
 */

const describingAttributes = ["alt", "title", "aria-label"] as const;

/** Returns the words of a link's last path segment, or an empty string. */
function linkSlugWords(linkAddress: string): string {
  try {
    const pathSegments = new URL(linkAddress, document.baseURI).pathname.split("/");
    const lastSegment = pathSegments.filter((segment) => segment.length > 0).at(-1) ?? "";
    return decodeURIComponent(lastSegment).replace(/[-_+]+/g, " ");
  } catch {
    return "";
  }
}

/** Returns everything in a container that the matcher reads, one part per line. */
export function containerText(container: Element): string {
  const elementsInContainer = [container, ...container.querySelectorAll("*")];
  const attributeTexts = elementsInContainer.flatMap((element) =>
    describingAttributes
      .map((attributeName) => element.getAttribute(attributeName))
      .filter((attributeValue): attributeValue is string => attributeValue !== null),
  );
  const slugTexts = elementsInContainer
    .filter((element): element is HTMLAnchorElement => element instanceof HTMLAnchorElement)
    .map((linkElement) => linkSlugWords(linkElement.getAttribute("href") ?? ""));
  return [container.textContent ?? "", ...attributeTexts, ...slugTexts].join("\n");
}
