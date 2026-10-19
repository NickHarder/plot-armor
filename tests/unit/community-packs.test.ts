/**
 * Reviewed community packs (PK-14, R-28): the check every pull request to the packs repository
 * and every daily run apply, and the badge the extension shows.
 */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import { checkCommunityPackFiles } from "../../pipeline/community_packs.ts";
import { loadNegativeCorpusBlocks } from "../../pipeline/negative_corpus.ts";
import { loadPackWordLists } from "../../pipeline/word_lists.ts";
import { availablePacksFrom } from "../../src/packs/available-packs.ts";
import { bundledPacks } from "../../src/packs/bundled-packs.ts";
import { packDetailsView } from "../../src/popup/pack-details.ts";
import { loadEvalCase, stringField, stringListField } from "../support/eval-cases.ts";

const repositoryRoot = join(import.meta.dirname, "..", "..");
const communityCase = loadEvalCase("PK-14");
const communityDirectory = join(
  repositoryRoot,
  stringField(communityCase.input, "community_packs"),
);
const packFiles = readdirSync(communityDirectory)
  .filter((fileName) => fileName.endsWith(".json"))
  .sort()
  .map((fileName) => ({
    fileName,
    text: readFileSync(join(communityDirectory, fileName), "utf8"),
  }))
  // A file that is not JSON at all; kept inline, since the repository's formatter reads every .json.
  .concat([{ fileName: "not-json.json", text: "{ this is not json" }]);
const checkContext = {
  wordLists: loadPackWordLists(),
  corpusBlocks: loadNegativeCorpusBlocks(join(repositoryRoot, "evals/pages/negative")),
  previousPacks: [],
  takenPackIds: bundledPacks.map((pack) => pack.id),
};

describe(`${communityCase.id}: ${communityCase.statement}`, () => {
  const result = checkCommunityPackFiles(packFiles, checkContext);

  test("only the pack that passes every rule is accepted", () => {
    expect(result.accepted.map((packData) => (packData as { id: string }).id)).toEqual(
      stringListField(communityCase.expect, "accepted"),
    );
  });

  test("every other file is refused, each with a reason naming it", () => {
    for (const fileName of stringListField(communityCase.expect, "refused_files")) {
      expect(
        result.refusals.some((refusal) => refusal.startsWith(`${fileName}:`)),
        fileName,
      ).toBe(true);
    }
  });

  test("the extension offers an accepted pack with the Community badge", () => {
    const communityPack = availablePacksFrom(undefined, result.accepted).find(
      (pack) => pack.id === "harbor-lights",
    );
    if (communityPack === undefined) throw new Error("the community pack is not offered");
    expect(packDetailsView(communityPack, false).badgeLabel).toBe(
      stringField(communityCase.expect, "badge"),
    );
  });
});
