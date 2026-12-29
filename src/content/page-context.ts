/**
 * Where a content script finds itself: in a page, or in a frame inside one (docs/ARCHITECTURE.md,
 * "Frames"). A frame follows the page the person sees: its pause, and the allow-list, which holds
 * when any page around the frame is a bank, an email site or an editor. A browser that does not
 * say what is around a frame (Firefox) has its frames left alone, since they may be in an email.
 */
import { isAllowListedAddress } from "./allow-list.ts";

/** Returns the origins of the pages around this frame, the nearest first; none in the top page. */
function originsAround(): readonly string[] | undefined {
  if (window.top === window) return [];
  const ancestorOrigins: DOMStringList | undefined = location.ancestorOrigins;
  return ancestorOrigins === undefined ? undefined : [...ancestorOrigins];
}

/** Returns whether protection may run here: no bank, email or editor is this page or around it. */
export function mayProtectHere(): boolean {
  const surroundingOrigins = originsAround();
  if (surroundingOrigins === undefined) return false;
  if (surroundingOrigins.some((origin) => origin === "null" || !URL.canParse(origin))) {
    return false;
  }
  return ![location.href, ...surroundingOrigins].some(isAllowListedAddress);
}

/** Returns the host name of the page the person sees, whose pause a frame follows. */
export function pageHostname(): string {
  const topOrigin = originsAround()?.at(-1);
  if (topOrigin === undefined || !URL.canParse(topOrigin)) return location.hostname;
  return new URL(topOrigin).hostname;
}

/**
 * Runs the start now in a page, and in a frame once it is large enough to hold a line of text: most
 * frames are a pixel wide, for counting visits, and would only cost time.
 */
export function startOnceVisible(start: () => void): void {
  const smallestFramePixels = 40;
  const isLargeEnough = (): boolean =>
    window.innerWidth >= smallestFramePixels && window.innerHeight >= smallestFramePixels;
  if (window.top === window || isLargeEnough()) {
    start();
    return;
  }
  const startWhenLarger = (): void => {
    if (!isLargeEnough()) return;
    window.removeEventListener("resize", startWhenLarger);
    start();
  };
  window.addEventListener("resize", startWhenLarger);
}
