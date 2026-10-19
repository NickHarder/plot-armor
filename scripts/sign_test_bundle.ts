/**
 * Signs the golden pages' daily file (evals/fixtures/download/daily.json) with the test key: one
 * trending title with a curated pack, one with a generated pack carried in the file (TR-05), and
 * one with none (TR-04, PV-02). The unit test
 * tests/unit/daily-bundle.test.ts checks it still verifies with the test public key.
 *
 *     node scripts/sign_test_bundle.ts
 */
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { signDailyPayload } from "../pipeline/sign.ts";

const repositoryRoot = join(import.meta.dirname, "..");
const { purpose: _purpose, ...testPrivateKey } = JSON.parse(
  readFileSync(join(repositoryRoot, "tests/fixtures/test-signing-private-key.json"), "utf8"),
) as JsonWebKey & { purpose?: string };
const dailyFile = await signDailyPayload(
  {
    format_version: 2,
    sequence: 20261018,
    for_date: "2026-10-18",
    trending: [
      { title: "Game of Thrones", genre: "tv", pack: "game-of-thrones", wikidata_id: "Q23572" },
      {
        title: "A Generated Show",
        genre: "tv",
        pack: "a-generated-show",
        wikidata_id: "Q999999998",
      },
      { title: "A Title Without A Pack", genre: "film", pack: null, wikidata_id: "Q999999999" },
    ],
    packs: [
      {
        schema_version: 1,
        id: "a-generated-show",
        title: "A Generated Show",
        wikidata_id: "Q999999998",
        quality: "auto",
        aliases: ["A Generated Show"],
        triggers: ["A Generated Show", "#AGeneratedShow"],
        strong: [
          "Marisol Quintavalle",
          "Teodor Brask",
          "Ilse Varnhagen",
          "Corvin Ashdown",
          "Persimmon Hall",
        ],
        weak: ["Quintavalle"],
        require_context_for: [],
        exclude_phrases: [],
        first_appearance: { "Marisol Quintavalle": "S1E1", "Corvin Ashdown": "S2E3" },
        credit: "Wikidata (CC0)",
      },
    ],
  },
  testPrivateKey,
);
writeFileSync(join(repositoryRoot, "evals/fixtures/download/daily.json"), dailyFile);
console.log("sign_test_bundle: evals/fixtures/download/daily.json written");
