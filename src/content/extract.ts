/**
 * The text of a container the matcher reads: its visible text, the alt, title and aria-label of it
 * and its descendants, any attribute its site's adapter names (Reddit's post-title), and the words
 * of its links' last path segments ("hodor-holds-the-door").
 */

const describingAttributes = ["alt", "title", "aria-label"] as const;

/**
 * Returns the words of a link's last path segment, or an empty string. Read from the address as
 * written, without building a URL for every link (PF-01): the query and fragment are dropped, and
 * so is the host of an absolute address.
 */
function linkSlugWords(linkAddress: string): string {
  const withoutQuery = linkAddress.split(/[?#]/, 1)[0] ?? "";
  const path = withoutQuery.replace(/^[a-z][a-z0-9+.-]*:\/\/[^/]*/i, "");
  const lastSegment =
    path
      .split("/")
      .filter((segment) => segment.length > 0)
      .at(-1) ?? "";
  try {
    return decodeURIComponent(lastSegment).replace(/[-_+]+/g, " ");
  } catch {
    return lastSegment.replace(/[-_+]+/g, " ");
  }
}

/** Returns everything in a container that the matcher reads, one part per line. */
export function containerText(
  container: Element,
  adapterTextAttributes: readonly string[],
): string {
  const attributesToRead = [...describingAttributes, ...adapterTextAttributes];
  // The browser picks the few elements that carry one of the attributes or are links.
  const carrierSelector = [...attributesToRead.map((name) => `[${name}]`), "a[href]"].join(",");
  const carriers = [
    ...(container.matches(carrierSelector) ? [container] : []),
    ...container.querySelectorAll(carrierSelector),
  ];
  const attributeTexts = carriers.flatMap((element) =>
    attributesToRead
      .map((attributeName) => element.getAttribute(attributeName))
      .filter((attributeValue): attributeValue is string => attributeValue !== null),
  );
  const slugTexts = carriers
    .filter((element): element is HTMLAnchorElement => element instanceof HTMLAnchorElement)
    .map((linkElement) => linkSlugWords(linkElement.getAttribute("href") ?? ""));
  return [container.textContent ?? "", ...attributeTexts, ...slugTexts].join("\n");
}
