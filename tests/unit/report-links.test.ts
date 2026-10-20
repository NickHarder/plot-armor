/**
 * PV-04: the report and pack-request links. With no telemetry, people tell the project what went
 * wrong by opening a prefilled issue they can read and edit; the link holds only what they typed or
 * see in the popup and the version, never a page address.
 */
import { describe, expect, test } from "vitest";
import {
  falseBlurReportAddress,
  missedSpoilerReportAddress,
  packRequestAddress,
} from "../../src/popup/report-links.ts";
import { loadEvalCase, numberField, stringField, stringListField } from "../support/eval-cases.ts";

const reportCase = loadEvalCase("PV-04");
const typedTitle = stringField(reportCase.input, "typed_title");
const blockedTitles = stringListField(reportCase.input, "blocked_titles");
const extensionVersion = stringField(reportCase.input, "extension_version");

/** Returns every address the popup can open, built from the case's inputs. */
function everyAddress(): URL[] {
  return [
    packRequestAddress(typedTitle, extensionVersion),
    missedSpoilerReportAddress(blockedTitles, extensionVersion),
    falseBlurReportAddress(extensionVersion),
  ].map((address) => new URL(address));
}

describe(`${reportCase.id}: ${reportCase.statement}`, () => {
  test("each link opens a new issue on the public packs repository, with only a title and a body", () => {
    for (const address of everyAddress()) {
      expect(address.protocol).toBe("https:");
      expect(address.host).toBe(stringField(reportCase.expect, "issue_host"));
      expect(address.pathname).toBe(stringField(reportCase.expect, "issue_path"));
      expect([...address.searchParams.keys()].sort()).toEqual(
        stringListField(reportCase.expect, "query_fields"),
      );
    }
  });

  test("the links carry what the person typed or sees, and the version", () => {
    const allText = everyAddress()
      .map((address) => `${address.searchParams.get("title")}\n${address.searchParams.get("body")}`)
      .join("\n");
    for (const carried of stringListField(reportCase.expect, "carries")) {
      expect(allText, carried).toContain(carried);
    }
  });

  test("a typed title is cut to its longest, and no link names a page address", () => {
    const longestTypedTitle = numberField(reportCase.expect, "longest_typed_title");
    const request = new URL(packRequestAddress("x".repeat(500), extensionVersion));
    const requestText = `${request.searchParams.get("title")}${request.searchParams.get("body")}`;
    expect(requestText).toContain("x".repeat(longestTypedTitle));
    expect(requestText).not.toContain("x".repeat(longestTypedTitle + 1));
    for (const address of everyAddress()) {
      const linkText = `${address.searchParams.get("title")}\n${address.searchParams.get("body")}`;
      expect(linkText).not.toMatch(/https?:\/\//);
    }
  });
});
