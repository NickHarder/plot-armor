/**
 * The report and pack-request links of the popup (PV-04). The extension has no telemetry, so the
 * only way the project hears that a spoiler got through, that something was blurred by mistake or
 * that a title needs a pack is the person telling it. Each link opens a new issue on the public
 * packs repository, prefilled with what the person typed or sees in the popup and the extension's
 * version; they read and edit it, and only their own submit sends it. No link ever holds a page
 * address or anything read from a page.
 */

/** Where reports and requests go: the public repository of community packs. */
const newIssueAddress = "https://github.com/NickHarder/plot-armor-packs/issues/new";
/** The longest typed title a request carries; anything longer is cut. */
const longestTypedTitle = 100;

/** Returns the address of a new issue with this title and body. */
function issueAddress(issueTitle: string, issueBody: string): string {
  const query = new URLSearchParams({ title: issueTitle, body: issueBody });
  return `${newIssueAddress}?${query.toString()}`;
}

/** Returns the link that asks for a pack for a title the popup found none for. */
export function packRequestAddress(typedTitle: string, extensionVersion: string): string {
  const requestedTitle = typedTitle.trim().slice(0, longestTypedTitle);
  return issueAddress(
    `Pack request: ${requestedTitle}`,
    [
      `Please add a pack for: ${requestedTitle}`,
      "",
      "Is it a show, a film, a game or a book? Anything that helps find the right one:",
      "",
      "",
      `Plot Armor ${extensionVersion}`,
    ].join("\n"),
  );
}

/** Returns the link that reports a spoiler the extension let through. */
export function missedSpoilerReportAddress(
  blockedTitles: readonly string[],
  extensionVersion: string,
): string {
  return issueAddress(
    "A spoiler got through",
    [
      "Which title was it about?",
      "",
      "Which name or words gave it away? (Leave out anything you would rather not share.)",
      "",
      "On which site?",
      "",
      `Blocked when it happened: ${blockedTitles.length > 0 ? blockedTitles.join(", ") : "nothing"}`,
      `Plot Armor ${extensionVersion}`,
    ].join("\n"),
  );
}

/** Returns the link that reports a block blurred by mistake. */
export function falseBlurReportAddress(extensionVersion: string): string {
  return issueAddress(
    "Blurred by mistake",
    [
      "Point at the blur: which term and pack does it name?",
      "",
      "What was the text about, if not the show?",
      "",
      "On which site?",
      "",
      `Plot Armor ${extensionVersion}`,
    ].join("\n"),
  );
}
