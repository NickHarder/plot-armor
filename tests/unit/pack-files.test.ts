/**
 * Packs shared as files (UC9 of the brief): the import check (PK-10), and the file format both ways.
 * A file is untrusted: it passes the schema and the linters a browser can run, and a file naming
 * a pack the extension already has blocks the person's own copy.
 */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import { loadPackWordLists } from "../../pipeline/word_lists.ts";
import { bundledPacks } from "../../src/packs/bundled-packs.ts";
import {
  checkPackFile,
  importedPacksFrom,
  largestPackFileBytes,
  packFileText,
  personalPackData,
} from "../../src/packs/pack-files.ts";
import { validatePack } from "../../src/packs/validate.ts";
import { loadEvalCase, numberField, stringField, stringListField } from "../support/eval-cases.ts";

const repositoryRoot = join(import.meta.dirname, "..", "..");
const importCase = loadEvalCase("PK-10");
const wordLists = loadPackWordLists();

/** One malicious submission as the fixture holds it. */
interface MaliciousSubmission {
  readonly category: string;
  readonly submission: unknown;
}

describe(`${importCase.id}: ${importCase.statement}`, () => {
  const checkedKinds = stringListField(importCase.input, "checked_kinds");
  const submissions = (
    JSON.parse(
      readFileSync(join(repositoryRoot, stringField(importCase.input, "submissions")), "utf8"),
    ) as MaliciousSubmission[]
  ).filter((submission) => checkedKinds.includes(submission.category));

  test("every submission of the checked kinds is refused", () => {
    const refusedCount = submissions.filter(
      (submission) =>
        checkPackFile(JSON.stringify(submission.submission), wordLists, bundledPacks).outcome ===
        "refused",
    ).length;
    expect(submissions.length).toBe(numberField(importCase.expect, "submissions_checked"));
    expect(refusedCount).toBe(numberField(importCase.expect, "refused"));
  });

  test("a file over the size limit, or not JSON, is refused", () => {
    const largestBytes = numberField(importCase.input, "largest_file_bytes");
    expect(largestPackFileBytes).toBe(largestBytes);
    expect(checkPackFile(" ".repeat(largestBytes + 1), wordLists, bundledPacks).outcome).toBe(
      "refused",
    );
    expect(checkPackFile("not json {", wordLists, bundledPacks).outcome).toBe("refused");
  });

  test("every curated pack's file is accepted under a new id", () => {
    const curatedFileNames = readdirSync(join(repositoryRoot, "packs")).filter(
      (fileName) => fileName.endsWith(".json") && fileName !== "schema.json",
    );
    const acceptedCount = curatedFileNames.filter((fileName) => {
      const packData = JSON.parse(
        readFileSync(join(repositoryRoot, "packs", fileName), "utf8"),
      ) as {
        id: string;
      };
      const renamed = { ...packData, id: `${packData.id}-shared` };
      return checkPackFile(JSON.stringify(renamed), wordLists, bundledPacks).outcome === "accepted";
    }).length;
    expect(acceptedCount).toBe(numberField(importCase.expect, "curated_files_accepted"));
  });

  test("a file with a known id blocks the person's own copy", () => {
    const knownPack = bundledPacks[0];
    if (knownPack === undefined) throw new Error("no bundled pack");
    const tamperedFile = JSON.stringify({
      ...JSON.parse(packFileText(knownPack)),
      strong: ["Somebody Else"],
      first_appearance: {},
    });
    const check = checkPackFile(tamperedFile, wordLists, bundledPacks);
    expect(check.outcome).toBe(stringField(importCase.expect, "known_id_outcome"));
    expect(check.outcome === "already-available" && check.packId).toBe(knownPack.id);
  });
});

describe("the pack file format", () => {
  test("every bundled pack survives a round trip through its file", () => {
    for (const pack of bundledPacks) {
      expect(validatePack(JSON.parse(packFileText(pack)))).toEqual(pack);
    }
  });

  test("a person's own terms become a pack named after its title", () => {
    const packData = personalPackData("Harbor Lights", ["Ottoline Varga", "Brannock Hale"]);
    const pack = validatePack(packData);
    expect(pack.id).toBe("harbor-lights");
    expect(pack.triggers).toEqual(["Harbor Lights"]);
    expect(pack.strong).toEqual(["Ottoline Varga", "Brannock Hale"]);
  });

  test("imported packs are read back marked imported, skipping ids already known", () => {
    const sharedPack = personalPackData("Harbor Lights", ["Ottoline Varga"]);
    const knownCopy = JSON.parse(packFileText(bundledPacks[0] ?? validatePack(sharedPack)));
    const importedPacks = importedPacksFrom([sharedPack, knownCopy, "not a pack"], bundledPacks);
    expect(importedPacks.map((pack) => pack.id)).toEqual(["harbor-lights"]);
    expect(importedPacks[0]?.imported).toBe(true);
  });
});
