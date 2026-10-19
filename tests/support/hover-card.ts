/**
 * The hover card lives in a closed shadow root, which the page and Playwright's selectors cannot
 * enter (SEC-01). Tests read its text through DevTools, which sees closed roots, and press its
 * buttons by position: "Show" on the left half of its lower row, "Not a spoiler" on the right.
 */
import { expect, type Page } from "@playwright/test";

/** The host element's tag; it carries no attribute and no text of its own. */
export const hoverCardTag = "sg-hover-card";

/** One node of DevTools' DOM tree, as far as these tests read it. */
interface DevToolsNode {
  readonly nodeName: string;
  readonly nodeType: number;
  readonly nodeValue?: string;
  readonly children?: DevToolsNode[];
  readonly shadowRoots?: DevToolsNode[];
}

/** Returns all the text under a DevTools node, shadow roots included. */
function textUnder(node: DevToolsNode): string {
  const ownText = node.nodeType === 3 ? (node.nodeValue ?? "") : "";
  const childNodes = [...(node.shadowRoots ?? []), ...(node.children ?? [])];
  return ownText + childNodes.map(textUnder).join(" ");
}

/** Returns the first node with this name, searching shadow roots too. */
function findNode(node: DevToolsNode, nodeName: string): DevToolsNode | undefined {
  if (node.nodeName === nodeName) return node;
  for (const childNode of [...(node.shadowRoots ?? []), ...(node.children ?? [])]) {
    const found = findNode(childNode, nodeName);
    if (found !== undefined) return found;
  }
  return undefined;
}

/** Reads the hover card's text through DevTools, closed shadow root included. */
export async function readHoverCardTextThroughDevTools(page: Page): Promise<string> {
  const devToolsSession = await page.context().newCDPSession(page);
  const { root } = (await devToolsSession.send("DOM.getDocument", { depth: -1, pierce: true })) as {
    root: DevToolsNode;
  };
  await devToolsSession.detach();
  const hoverCardNode = findNode(root, hoverCardTag.toUpperCase());
  return hoverCardNode === undefined ? "" : textUnder(hoverCardNode).replace(/\s+/g, " ").trim();
}

/** Hovers a labelled block and waits for its card. */
export async function hoverLabel(page: Page, label: string): Promise<void> {
  await page.hover(`[data-eval-label="${label}"]`);
  await expect(page.locator(hoverCardTag)).toHaveCount(1);
}

/** Presses one of the hover card's two buttons by its position. */
export async function pressHoverCardButton(
  page: Page,
  button: "show" | "not-a-spoiler",
): Promise<void> {
  const cardBox = await page.locator(hoverCardTag).boundingBox();
  if (cardBox === null) throw new Error("no hover card on the page");
  const horizontalShare = button === "show" ? 0.25 : 0.75;
  await page.mouse.click(
    cardBox.x + cardBox.width * horizontalShare,
    cardBox.y + cardBox.height * 0.75,
  );
}
