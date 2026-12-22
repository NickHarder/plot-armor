/**
 * The messages a content script may send to the service worker (trust boundary TB-02). The worker
 * checks the sender and the exact shape of each before storing anything. The popup also asks the
 * open page's content script one question, how the page stands.
 */
import type { CountedEvent } from "../storage/weekly-counts.ts";

/** The content script failed open on this tab and the person must see that it is unprotected. */
export interface ProtectionFailedMessage {
  readonly type: "protection-failed";
}

/** The person marked a block "Not a spoiler": its match and fingerprint, never its text or site. */
export interface AddAllowRuleMessage {
  readonly type: "add-allow-rule";
  readonly packId: string;
  readonly term: string;
  readonly fingerprint: string;
}

/** Something to add to the person's week. */
export interface CountMessage {
  readonly type: "count";
  readonly countedEvent: CountedEvent;
  readonly amount: number;
}

/** The popup asks the content script of the open page how it stands. */
export interface PageStatusRequest {
  readonly type: "page-status";
}

/** How a page stands: how many of its blocks are blurred now, and whether protection failed. */
export interface PageStatus {
  readonly blurredCount: number;
  readonly hasFailed: boolean;
}

/** Returns whether a received message is the popup's question. */
export function isPageStatusRequest(message: unknown): message is PageStatusRequest {
  return (
    typeof message === "object" &&
    message !== null &&
    (message as { type?: unknown }).type === "page-status"
  );
}

/** Returns whether an answer is a page's status. */
export function isPageStatus(answer: unknown): answer is PageStatus {
  if (typeof answer !== "object" || answer === null) return false;
  const fields = answer as Record<string, unknown>;
  return typeof fields.blurredCount === "number" && typeof fields.hasFailed === "boolean";
}

/** Returns whether a message has exactly these keys. */
function hasExactKeys(message: object, keys: readonly string[]): boolean {
  const messageKeys = Object.keys(message);
  return messageKeys.length === keys.length && keys.every((key) => messageKeys.includes(key));
}

/** Returns whether a received message is a well-formed ProtectionFailedMessage. */
export function isProtectionFailedMessage(message: unknown): message is ProtectionFailedMessage {
  return (
    typeof message === "object" &&
    message !== null &&
    (message as { type?: unknown }).type === "protection-failed" &&
    hasExactKeys(message, ["type"])
  );
}

/** Returns whether a received message is a well-formed AddAllowRuleMessage. */
export function isAddAllowRuleMessage(message: unknown): message is AddAllowRuleMessage {
  if (typeof message !== "object" || message === null) return false;
  const fields = message as Record<string, unknown>;
  return (
    fields.type === "add-allow-rule" &&
    hasExactKeys(message, ["type", "packId", "term", "fingerprint"]) &&
    typeof fields.packId === "string" &&
    typeof fields.term === "string" &&
    fields.term.length <= 80 &&
    typeof fields.fingerprint === "string" &&
    /^[0-9a-f]{8}$/.test(fields.fingerprint)
  );
}

/** Returns whether a received message is a well-formed CountMessage. */
export function isCountMessage(message: unknown): message is CountMessage {
  if (typeof message !== "object" || message === null) return false;
  const fields = message as Record<string, unknown>;
  return (
    fields.type === "count" &&
    hasExactKeys(message, ["type", "countedEvent", "amount"]) &&
    (fields.countedEvent === "blurred" ||
      fields.countedEvent === "revealed" ||
      fields.countedEvent === "not-a-spoiler") &&
    Number.isInteger(fields.amount) &&
    Number(fields.amount) > 0 &&
    Number(fields.amount) <= 10_000
  );
}
