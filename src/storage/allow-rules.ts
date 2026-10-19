/**
 * "Not a spoiler" rules (UC-05, docs/ARCHITECTURE.md): a rule names the pack, the term and the
 * fingerprint of one block's text, and when it was made. It holds no address and no text, so it
 * frees that one post and keeps no record of the sites a person visits (CMP-05).
 */

/** One "Not a spoiler" rule. */
export interface AllowRule {
  readonly packId: string;
  readonly term: string;
  readonly fingerprint: string;
  readonly createdAt: string;
}

/** The most rules kept; the oldest go first, so storage stays small. */
export const allowRuleLimit = 1000;

const allowRuleFields = ["packId", "term", "fingerprint", "createdAt"];

/** Returns whether a value is one rule with exactly its four text fields. */
export function isAllowRule(value: unknown): value is AllowRule {
  if (typeof value !== "object" || value === null) return false;
  const fields = value as Record<string, unknown>;
  const fieldNames = Object.keys(fields);
  return (
    fieldNames.length === allowRuleFields.length &&
    allowRuleFields.every((fieldName) => typeof fields[fieldName] === "string") &&
    /^[0-9a-f]{8}$/.test(String(fields.fingerprint))
  );
}

/** Returns whether a value read from storage is a list of rules. */
export function isAllowRuleList(value: unknown): value is AllowRule[] {
  return Array.isArray(value) && value.every(isAllowRule);
}

/** Returns whether a block with this match and fingerprint was marked "Not a spoiler". */
export function isBlockAllowed(
  allowRules: readonly AllowRule[],
  blockMatch: { readonly packId: string; readonly term: string },
  blockFingerprint: string,
): boolean {
  return allowRules.some(
    (allowRule) =>
      allowRule.fingerprint === blockFingerprint &&
      allowRule.packId === blockMatch.packId &&
      allowRule.term === blockMatch.term,
  );
}
