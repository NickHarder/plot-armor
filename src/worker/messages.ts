/** The messages a content script may send to the service worker (trust boundary TB-02). */

/** The content script failed open on this tab and the person must see that it is unprotected. */
export interface ProtectionFailedMessage {
  readonly type: "protection-failed";
}

/** Returns whether a received message is a well-formed ProtectionFailedMessage. */
export function isProtectionFailedMessage(message: unknown): message is ProtectionFailedMessage {
  return (
    typeof message === "object" &&
    message !== null &&
    (message as { type?: unknown }).type === "protection-failed" &&
    Object.keys(message).length === 1
  );
}
