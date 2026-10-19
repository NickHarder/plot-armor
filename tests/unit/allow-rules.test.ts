/**
 * "Not a spoiler" (UC-05, CMP-05): a rule is a term and a fingerprint of the block's normalized
 * text, never an address. The same text with other spacing or casing keeps its rule; other text,
 * or the same text for another term, does not.
 */
import { describe, expect, test } from "vitest";
import { fingerprintText } from "../../src/content/fingerprint.ts";
import { type AllowRule, isAllowRuleList, isBlockAllowed } from "../../src/storage/allow-rules.ts";

describe("fingerprints", () => {
  test("the same text with other spacing, casing or quotes has the same fingerprint", () => {
    expect(fingerprintText("Daenerys deserved  a better “last” episode.")).toBe(
      fingerprintText('daenerys deserved a better "last" episode.'),
    );
  });

  test("different text has a different fingerprint, and a fingerprint holds none of the text", () => {
    const fingerprint = fingerprintText("Daenerys deserved a better last episode.");
    expect(fingerprint).not.toBe(fingerprintText("Daenerys deserved a better first episode."));
    expect(fingerprint).toMatch(/^[0-9a-f]{8}$/);
  });
});

describe("allow rules", () => {
  const blockText = "Daenerys deserved a better last episode.";
  const rules: AllowRule[] = [
    {
      packId: "game-of-thrones",
      term: "Daenerys",
      fingerprint: fingerprintText(blockText),
      createdAt: "2026-10-19T00:00:00Z",
    },
  ];

  test("a block is allowed only for the rule's term and fingerprint", () => {
    expect(
      isBlockAllowed(
        rules,
        { packId: "game-of-thrones", term: "Daenerys" },
        fingerprintText(blockText),
      ),
    ).toBe(true);
    expect(
      isBlockAllowed(
        rules,
        { packId: "game-of-thrones", term: "Hodor" },
        fingerprintText(blockText),
      ),
    ).toBe(false);
    expect(
      isBlockAllowed(
        rules,
        { packId: "game-of-thrones", term: "Daenerys" },
        fingerprintText("Daenerys again"),
      ),
    ).toBe(false);
  });

  test("a stored list is checked before use, and a rule with any other field is refused", () => {
    expect(isAllowRuleList(rules)).toBe(true);
    expect(isAllowRuleList([{ ...rules[0], hostname: "example.com" }])).toBe(false);
    expect(isAllowRuleList("not a list")).toBe(false);
  });
});
