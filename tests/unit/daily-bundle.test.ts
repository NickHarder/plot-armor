/**
 * PK-02: the daily download is one signed file. The service worker uses it only when the signature
 * verifies with the bundled public key, its sequence is newer than the last good one, and its
 * payload passes the schema; anything else is refused and the last good file stays (SEC-02).
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import { signDailyPayload } from "../../pipeline/sign.ts";
import { acceptDailyBundle, type DailyPayload } from "../../src/download/daily-bundle.ts";
import { loadEvalCase, numberField, stringListField } from "../support/eval-cases.ts";

const repositoryRoot = join(import.meta.dirname, "..", "..");
const downloadCase = loadEvalCase("PK-02");
const lastGoodSequence = numberField(downloadCase.input, "last_good_sequence");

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

/** A payload for a given sequence. */
function payloadFor(sequence: number): DailyPayload {
  return {
    format_version: 2,
    sequence,
    for_date: "2026-10-18",
    trending: [
      { title: "Game of Thrones", genre: "tv", pack: "game-of-thrones", wikidata_id: "Q23572" },
    ],
    packs: [],
  };
}

describe(`${downloadCase.id}: ${downloadCase.statement}`, () => {
  test("a newer, correctly signed bundle is accepted", async () => {
    const { privateKey, publicKey } = await makeKeyPair();
    const bundleText = await signDailyPayload(payloadFor(lastGoodSequence + 1), privateKey);
    const verdict = await acceptDailyBundle(bundleText, publicKey, lastGoodSequence);
    expect(verdict.accepted).toBe(true);
    expect(verdict.accepted && verdict.payload.sequence).toBe(lastGoodSequence + 1);
  });

  test("a tampered payload, a lowered sequence, a foreign key, a payload outside the schema and a pack that is not a valid auto pack are refused", async () => {
    const { privateKey, publicKey } = await makeKeyPair();
    const foreignKeys = await makeKeyPair();
    const goodBundle = JSON.parse(
      await signDailyPayload(payloadFor(lastGoodSequence + 1), privateKey),
    ) as {
      payload: string;
      signature: string;
    };
    const tamperedBundle = JSON.stringify({
      ...goodBundle,
      payload: goodBundle.payload.replace("Game of Thrones", "Anything"),
    });
    const lowerBundle = await signDailyPayload(payloadFor(lastGoodSequence - 1), privateKey);
    const sameBundle = await signDailyPayload(payloadFor(lastGoodSequence), privateKey);
    const foreignBundle = await signDailyPayload(
      payloadFor(lastGoodSequence + 1),
      foreignKeys.privateKey,
    );
    const leakyPayload = {
      ...payloadFor(lastGoodSequence + 1),
      trending: [{ ...payloadFor(0).trending[0], summary: "plot text" }],
    };
    const leakyBundle = await signDailyPayload(leakyPayload as unknown as DailyPayload, privateKey);
    const curatedPackData = JSON.parse(
      readFileSync(join(repositoryRoot, "packs/breaking-bad.json"), "utf8"),
    ) as Record<string, unknown>;
    const badPackBundle = await signDailyPayload(
      {
        ...payloadFor(lastGoodSequence + 1),
        packs: [
          { ...curatedPackData, id: "not-auto" },
          { ...curatedPackData, quality: "auto", code: "x" },
        ],
      },
      privateKey,
    );
    const verdicts = await Promise.all(
      [
        tamperedBundle,
        lowerBundle,
        sameBundle,
        foreignBundle,
        leakyBundle,
        badPackBundle,
        "not json",
      ].map((bundleText) => acceptDailyBundle(bundleText, publicKey, lastGoodSequence)),
    );
    expect(verdicts.map((verdict) => verdict.accepted)).toEqual([
      false,
      false,
      false,
      false,
      false,
      false,
      false,
    ]);
    expect(downloadCase.expect.tampered_file_used).toBe(false);
    expect(numberField(downloadCase.expect, "accepted_sequence")).toBe(lastGoodSequence);
  });

  test("without a public key nothing is accepted", async () => {
    const { privateKey } = await makeKeyPair();
    const bundleText = await signDailyPayload(payloadFor(lastGoodSequence + 1), privateKey);
    expect((await acceptDailyBundle(bundleText, undefined, 0)).accepted).toBe(false);
  });

  test("the committed test bundle verifies with the committed test key, so the golden fixture cannot go stale", async () => {
    const testPublicKey = JSON.parse(
      readFileSync(join(repositoryRoot, "tests/fixtures/test-signing-public-key.json"), "utf8"),
    ) as JsonWebKey;
    const bundleText = readFileSync(
      join(repositoryRoot, "evals/fixtures/download/daily.json"),
      "utf8",
    );
    expect((await acceptDailyBundle(bundleText, testPublicKey, 0)).accepted).toBe(true);
  });
});

const laterReleaseCase = loadEvalCase("RL-07");

describe(`${laterReleaseCase.id}: ${laterReleaseCase.statement}`, () => {
  test("a signed file with top-level keys this version does not know is accepted whole", async () => {
    const { privateKey, publicKey } = await makeKeyPair();
    const laterPayload: Record<string, unknown> = { ...payloadFor(lastGoodSequence + 1) };
    for (const extraKey of stringListField(laterReleaseCase.input, "extra_top_level_keys")) {
      laterPayload[extraKey] = { state: "on", anything: [1, 2, 3] };
    }
    const bundleText = await signDailyPayload(laterPayload as unknown as DailyPayload, privateKey);
    const verdict = await acceptDailyBundle(bundleText, publicKey, lastGoodSequence);
    expect(verdict.accepted).toBe(laterReleaseCase.expect.accepted);
    expect(verdict.accepted && verdict.payload.trending.length).toBe(
      numberField(laterReleaseCase.expect, "trending_titles_kept"),
    );
  });
});
