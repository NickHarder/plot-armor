/**
 * The text of a container the matcher reads: its visible text, the alt, title and aria-label of it
 * and its descendants, any attribute its site's adapter names (Reddit's post-title), and the words
 * of its links' last path segments ("hodor-holds-the-door").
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
export function containerText(
  container: Element,
  adapterTextAttributes: readonly string[],
): string {
  const elementsInContainer = [container, ...container.querySelectorAll("*")];
  const attributesToRead = [...describingAttributes, ...adapterTextAttributes];
  const attributeTexts = elementsInContainer.flatMap((element) =>
    attributesToRead
      .map((attributeName) => element.getAttribute(attributeName))
      .filter((attributeValue): attributeValue is string => attributeValue !== null),
  );
  const slugTexts = elementsInContainer
    .filter((element): element is HTMLAnchorElement => element instanceof HTMLAnchorElement)
    .map((linkElement) => linkSlugWords(linkElement.getAttribute("href") ?? ""));
  return [container.textContent ?? "", ...attributeTexts, ...slugTexts].join("\n");
}
