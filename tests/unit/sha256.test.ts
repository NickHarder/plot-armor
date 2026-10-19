/** The linters' SHA-256, written to run synchronously in the browser, agrees with Node's. */
import { createHash } from "node:crypto";
import { expect, test } from "vitest";
import { sha256Hex } from "../../src/packs/sha256.ts";

test("sha256Hex matches node:crypto on empty, short, block-edge, long and non-ASCII text", () => {
  const samples = [
    "",
    "abc",
    "a".repeat(55),
    "a".repeat(56),
    "a".repeat(64),
    "x".repeat(1000),
    "Daenerys Targaryen",
    "Ótimo — 日本語 🙂",
  ];
  for (const sample of samples) {
    expect(sha256Hex(sample), sample.slice(0, 20)).toBe(
      createHash("sha256").update(sample, "utf8").digest("hex"),
    );
  }
});
