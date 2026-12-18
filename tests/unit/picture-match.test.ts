/**
 * The image add-on's picture match (docs/ARCHITECTURE.md, "The image add-on"): vectors carried as
 * signed bytes, the payload's checks, the match rule (enough references close enough), the
 * pipeline's choice of TVmaze pictures and titles, and the signed file shared with the daily file.
 */
import { describe, expect, test } from "vitest";
import {
  newTitlesPerRun,
  pictureAddressesFromTvmaze,
  picturesPerTitle,
  showIdOfSearchAnswer,
  titlesToReadAnew,
} from "../../pipeline/picture_references.ts";
import { signPayload } from "../../pipeline/sign.ts";
import { embeddingDimensionCount } from "../../src/addon/picture-embedding.ts";
import {
  bestPictureMatch,
  cosineOf,
  decodeVector,
  encodeVector,
  isPictureReferencesPayload,
  largestVectorCountPerTitle,
  matchingCosineThreshold,
} from "../../src/addon/picture-references.ts";
import { verifySignedFile } from "../../src/download/daily-bundle.ts";

/** Returns a unit vector pointing mostly along one axis, leaning a little along another. */
function unitVectorNear(mainAxis: number, leaningAxis: number, leaning: number): Float32Array {
  const vector = new Float32Array(embeddingDimensionCount);
  vector[mainAxis] = 1;
  vector[leaningAxis] = leaning;
  const length = Math.hypot(1, leaning);
  return vector.map((value) => value / length);
}

/** Makes a fresh ECDSA P-256 key pair, as JSON web keys. */
async function makeKeyPair(): Promise<{ privateKey: JsonWebKey; publicKey: JsonWebKey }> {
  const keyPair = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, [
    "sign",
    "verify",
  ]);
  return {
    privateKey: await crypto.subtle.exportKey("jwk", keyPair.privateKey),
    publicKey: await crypto.subtle.exportKey("jwk", keyPair.publicKey),
  };
}

describe("vectors as signed bytes", () => {
  test("a vector read back keeps its cosine with the original within 0.01", () => {
    const originalVector = unitVectorNear(3, 70, 0.4);
    const readBackVector = decodeVector(encodeVector(originalVector));
    expect(cosineOf(originalVector, readBackVector)).toBeGreaterThan(0.99);
    expect(encodeVector(originalVector)).toHaveLength(684);
  });
});

describe("the references payload", () => {
  const goodVector = encodeVector(unitVectorNear(1, 2, 0.1));
  const goodPayload = {
    format_version: 1,
    sequence: 20261218,
    for_date: "2026-12-18",
    titles: [{ pack_id: "severance", vectors: [goodVector] }],
  };

  test("a well-formed payload passes", () => {
    expect(isPictureReferencesPayload(goodPayload)).toBe(true);
  });

  test("a bad pack id, a short vector or too many vectors is refused", () => {
    const badPackId = { ...goodPayload, titles: [{ pack_id: "<b>", vectors: [goodVector] }] };
    const shortVector = { ...goodPayload, titles: [{ pack_id: "a", vectors: ["AAAA"] }] };
    const tooManyVectors = {
      ...goodPayload,
      titles: [
        {
          pack_id: "a",
          vectors: Array.from({ length: largestVectorCountPerTitle + 1 }, () => goodVector),
        },
      ],
    };
    expect(isPictureReferencesPayload(badPackId)).toBe(false);
    expect(isPictureReferencesPayload(shortVector)).toBe(false);
    expect(isPictureReferencesPayload(tooManyVectors)).toBe(false);
    expect(isPictureReferencesPayload({ ...goodPayload, format_version: 2 })).toBe(false);
  });
});

describe("the match rule", () => {
  const pictureVector = unitVectorNear(5, 6, 0.1);
  const closeReference = unitVectorNear(5, 7, 0.2);
  const farReference = unitVectorNear(9, 10, 0.1);

  test("the references used are close enough to count", () => {
    expect(cosineOf(pictureVector, closeReference)).toBeGreaterThan(matchingCosineThreshold);
    expect(cosineOf(pictureVector, farReference)).toBeLessThan(matchingCosineThreshold);
  });

  test("two close references match a title; one alone does not", () => {
    const oneCloseTitle = { packId: "one-close", vectors: [closeReference, farReference] };
    const twoCloseTitle = {
      packId: "two-close",
      vectors: [closeReference, closeReference, farReference],
    };
    expect(bestPictureMatch(pictureVector, [oneCloseTitle, twoCloseTitle])?.packId).toBe(
      "two-close",
    );
    expect(bestPictureMatch(pictureVector, [oneCloseTitle])).toBeUndefined();
  });

  test("a picture far from every reference matches nothing", () => {
    expect(
      bestPictureMatch(farReference, [{ packId: "x", vectors: [pictureVector, pictureVector] }]),
    ).toBeUndefined();
  });
});

describe("the pipeline's choice of pictures and titles", () => {
  test("backgrounds come first, then the newest episodes, then one poster, each once", () => {
    const imagesAnswer = [
      { type: "poster", resolutions: { medium: { url: "https://p/poster.jpg" } } },
      { type: "background", resolutions: { original: { url: "https://p/background.jpg" } } },
      { type: "banner", resolutions: { medium: { url: "https://p/banner.jpg" } } },
    ];
    const episodesAnswer = [
      { airdate: "2024-01-01", image: { medium: "https://p/old.jpg" } },
      { airdate: "2025-01-01", image: { medium: "https://p/new.jpg" } },
      { airdate: "2025-02-01", image: null },
      { airdate: "2025-03-01", image: { medium: "http://p/insecure.jpg" } },
    ];
    expect(pictureAddressesFromTvmaze(imagesAnswer, episodesAnswer)).toEqual([
      "https://p/background.jpg",
      "https://p/new.jpg",
      "https://p/old.jpg",
      "https://p/poster.jpg",
    ]);
  });

  test("no title carries more than picturesPerTitle pictures, and odd answers give none", () => {
    const manyEpisodes = Array.from({ length: 40 }, (_, index) => ({
      airdate: `2025-01-${String(index + 1).padStart(2, "0")}`,
      image: { medium: `https://p/${index}.jpg` },
    }));
    expect(pictureAddressesFromTvmaze([], manyEpisodes)).toHaveLength(picturesPerTitle);
    expect(pictureAddressesFromTvmaze({ error: 1 }, null)).toEqual([]);
  });

  test("a search answer counts only when it names the very title", () => {
    expect(showIdOfSearchAnswer({ id: 44933, name: "Severance" }, "severance")).toBe(44933);
    expect(showIdOfSearchAnswer({ id: 1, name: "Severance Pay" }, "Severance")).toBeUndefined();
    expect(showIdOfSearchAnswer(null, "Severance")).toBeUndefined();
  });

  test("titles the last file holds are kept; at most a few others are read anew", () => {
    const titles = Array.from({ length: newTitlesPerRun + 3 }, (_, index) => ({
      packId: `pack-${index}`,
      title: `Title ${index}`,
    }));
    const titlesRead = titlesToReadAnew(titles, [{ pack_id: "pack-0", vectors: [] }]);
    expect(titlesRead).toHaveLength(newTitlesPerRun);
    expect(titlesRead.map((title) => title.packId)).not.toContain("pack-0");
  });
});

describe("the signed file the references share with the daily file", () => {
  test("a file signed with the key verifies; one signed with another key is refused", async () => {
    const signingKeys = await makeKeyPair();
    const otherKeys = await makeKeyPair();
    const signedFile = await signPayload({ format_version: 1 }, signingKeys.privateKey);
    const verdict = await verifySignedFile(signedFile, signingKeys.publicKey);
    expect(verdict).toEqual({ verified: true, payloadText: '{"format_version":1}' });
    const refusal = await verifySignedFile(signedFile, otherKeys.publicKey);
    expect(refusal.verified).toBe(false);
  });

  test("a changed payload is refused", async () => {
    const signingKeys = await makeKeyPair();
    const signedFile = await signPayload({ format_version: 1 }, signingKeys.privateKey);
    const changedFile = signedFile.replace("format_version", "format_versioN");
    expect((await verifySignedFile(changedFile, signingKeys.publicKey)).verified).toBe(false);
  });
});
