/**
 * The community list of spoiler pictures (docs/ARCHITECTURE.md, "The image add-on"): the
 * fingerprint of a shrunk picture, the distance between two, the match rule, the payload's checks,
 * and the check every fingerprint file passes on the packs repository and again before signing.
 */
import { describe, expect, test } from "vitest";
import {
  checkFingerprintFiles,
  fingerprintFileProblems,
} from "../../pipeline/meme_fingerprints.ts";
import {
  bestFingerprintMatch,
  bitDistanceOf,
  fingerprintHeightPixels,
  fingerprintOfShrunkPixels,
  fingerprintWidthPixels,
  isMemeFingerprintsPayload,
  isSpecificFingerprint,
  matchingBitDistanceLimit,
  setBitCountOf,
} from "../../src/addon/meme-fingerprints.ts";

/** Returns RGBA bytes of a 9 by 8 grey picture whose grey at each pixel is given. */
function shrunkPixelsOf(
  greyAt: (columnIndex: number, rowIndex: number) => number,
): Uint8ClampedArray {
  const rgbaBytes = new Uint8ClampedArray(fingerprintWidthPixels * fingerprintHeightPixels * 4);
  for (let rowIndex = 0; rowIndex < fingerprintHeightPixels; rowIndex += 1) {
    for (let columnIndex = 0; columnIndex < fingerprintWidthPixels; columnIndex += 1) {
      const byteIndex = (rowIndex * fingerprintWidthPixels + columnIndex) * 4;
      const grey = greyAt(columnIndex, rowIndex);
      rgbaBytes.set([grey, grey, grey, 255], byteIndex);
    }
  }
  return rgbaBytes;
}

describe("the fingerprint", () => {
  test("a picture that darkens to the right sets every bit; one that brightens sets none", () => {
    expect(fingerprintOfShrunkPixels(shrunkPixelsOf((column) => 250 - column * 20))).toBe(
      "ffffffffffffffff",
    );
    expect(fingerprintOfShrunkPixels(shrunkPixelsOf((column) => column * 20))).toBe(
      "0000000000000000",
    );
  });

  test("each row gives eight bits, read from the left", () => {
    const firstRowDarkensOnlyAtTheStart = shrunkPixelsOf((column, row) =>
      row === 0 && column === 0 ? 200 : 100,
    );
    expect(fingerprintOfShrunkPixels(firstRowDarkensOnlyAtTheStart)).toBe("8000000000000000");
  });

  test("a small change of brightness moves few bits", () => {
    const pictureGrey = (column: number, row: number): number => (column * 37 + row * 53) % 200;
    const original = fingerprintOfShrunkPixels(shrunkPixelsOf(pictureGrey));
    const brightened = fingerprintOfShrunkPixels(
      shrunkPixelsOf((column, row) => pictureGrey(column, row) + 30),
    );
    expect(bitDistanceOf(original, brightened)).toBe(0);
  });

  test("bits are counted and compared", () => {
    expect(setBitCountOf("0f00000000000001")).toBe(5);
    expect(bitDistanceOf("ffff000000000000", "fff0000000000001")).toBe(5);
  });

  test("a nearly flat or nearly full fingerprint is too plain to list", () => {
    expect(isSpecificFingerprint("0000000000000000")).toBe(false);
    expect(isSpecificFingerprint("ffffffffffffffff")).toBe(false);
    expect(isSpecificFingerprint("a5c3e19b0f72d846")).toBe(true);
    expect(isSpecificFingerprint("A5C3E19B0F72D846")).toBe(false);
  });
});

describe("the match rule", () => {
  const listed = "a5c3e19b0f72d846";
  const titles = [{ packId: "game-of-thrones", fingerprints: [listed] }];

  test("a copy within the limit matches its title; one past it does not", () => {
    const nearCopy = "a5c3e19b0f72d841"; // differs in the last digit's three low bits
    expect(bitDistanceOf(listed, nearCopy)).toBeLessThanOrEqual(matchingBitDistanceLimit);
    expect(bestFingerprintMatch(nearCopy, titles)).toEqual({
      packId: "game-of-thrones",
      bitDistance: 3,
    });
    const farPicture = "5a3c1e64f08d27b9"; // every bit flipped
    expect(bestFingerprintMatch(farPicture, titles)).toBeUndefined();
  });

  test("of two titles, the closer listed picture wins", () => {
    const twoTitles = [
      { packId: "far", fingerprints: ["a5c3e19b0f72d8b9"] },
      { packId: "near", fingerprints: ["a5c3e19b0f72d847"] },
    ];
    expect(bestFingerprintMatch(listed, twoTitles)?.packId).toBe("near");
  });
});

describe("the signed list's payload", () => {
  test("a well-formed list passes; a plain fingerprint or a bad id is refused", () => {
    const goodList = {
      format_version: 1,
      sequence: 20261218,
      for_date: "2026-12-18",
      titles: [{ pack_id: "game-of-thrones", fingerprints: ["a5c3e19b0f72d846"] }],
    };
    expect(isMemeFingerprintsPayload(goodList)).toBe(true);
    expect(
      isMemeFingerprintsPayload({
        ...goodList,
        titles: [{ pack_id: "game-of-thrones", fingerprints: ["0000000000000000"] }],
      }),
    ).toBe(false);
    expect(
      isMemeFingerprintsPayload({
        ...goodList,
        titles: [{ pack_id: "Game Of Thrones", fingerprints: [] }],
      }),
    ).toBe(false);
  });
});

describe("the check of a fingerprint file", () => {
  const knownPackIds = ["game-of-thrones"];
  const goodFile = {
    fileName: "game-of-thrones.json",
    text: JSON.stringify({
      pack_id: "game-of-thrones",
      credit: "A reviewer",
      pictures: [
        { fingerprint: "a5c3e19b0f72d846", description: "Wedding feast meme, top caption" },
      ],
    }),
  };

  test("a well-formed file passes and gives its fingerprints", () => {
    expect(fingerprintFileProblems(goodFile, knownPackIds)).toEqual([]);
    expect(checkFingerprintFiles([goodFile], knownPackIds).accepted).toEqual([
      { pack_id: "game-of-thrones", fingerprints: ["a5c3e19b0f72d846"] },
    ]);
  });

  test("an unknown pack, a missing credit, a plain or doubled fingerprint, or a link is refused", () => {
    const badFile = {
      fileName: "harbor-lights.json",
      text: JSON.stringify({
        pack_id: "harbor-lights",
        pictures: [
          { fingerprint: "0000000000000000", description: "see https://example.com/x" },
          { fingerprint: "a5c3e19b0f72d846", description: "" },
          { fingerprint: "a5c3e19b0f72d846", description: "again" },
        ],
      }),
    };
    const problems = fingerprintFileProblems(badFile, knownPackIds);
    expect(problems.join(" | ")).toMatch(/no pack has the id harbor-lights/);
    expect(problems.join(" | ")).toMatch(/credit/);
    expect(problems.join(" | ")).toMatch(/too plain/);
    expect(problems.join(" | ")).toMatch(/listed twice/);
    expect(problems.join(" | ")).toMatch(/link or markup/);
    expect(problems.join(" | ")).toMatch(/needs a description/);
    expect(checkFingerprintFiles([badFile], knownPackIds).refusals).toHaveLength(1);
  });

  test("a file must be named after its pack and be JSON", () => {
    expect(
      fingerprintFileProblems({ ...goodFile, fileName: "got.json" }, knownPackIds).join(),
    ).toMatch(/named after its pack_id/);
    expect(fingerprintFileProblems({ fileName: "x.json", text: "{" }, knownPackIds)).toEqual([
      "the file is not JSON",
    ]);
  });
});
