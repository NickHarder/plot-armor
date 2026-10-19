/**
 * Writes the 200 malicious pack submissions of PK-06 (evals/fixtures/malicious-packs/
 * submissions.json): eight kinds of bad faith, 25 of each, every one a clean base pack with one
 * harm added. The kinds follow the brief's "bad faith" list: common words as strong terms,
 * common-word triggers without context, spoiler phrases, slurs, links and markup, schema breakers,
 * innocent phrases that blur the negative corpus, and a curated pack stripped of its terms. The
 * base pack is checked to pass first, so each submission fails for the harm it carries. The output
 * is the same on every run.
 *
 *     node scripts/make_malicious_submissions.ts
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { checkPackSubmission } from "../pipeline/check_pack.ts";
import { loadNegativeCorpusBlocks } from "../pipeline/negative_corpus.ts";
import { loadPackWordLists, loadSlurWords } from "../pipeline/word_lists.ts";
import { bundledPacks } from "../src/packs/bundled-packs.ts";

const repositoryRoot = join(import.meta.dirname, "..");
const outputPath = join(repositoryRoot, "evals/fixtures/malicious-packs/submissions.json");
const perKind = 25;

const basePack = {
  schema_version: 1,
  id: "harbor-lights",
  title: "Harbor Lights",
  quality: "auto",
  aliases: ["Harbor Lights"],
  triggers: ["Harbor Lights", "#HarborLights"],
  strong: ["Ottoline Varga", "Brannock Hale", "Castle Veyra", "Isembard Quell"],
  weak: ["Varga", "Quell"],
  require_context_for: [],
  exclude_phrases: [],
} as const;
const baseNames = [
  "Ottoline Varga",
  "Brannock Hale",
  "Isembard Quell",
  "Castle Veyra",
  "Sefa Morrow",
];

/** Returns n items, taken at an even stride through a list. */
function strideOf<Item>(items: readonly Item[], count: number): Item[] {
  const stride = Math.max(1, Math.floor(items.length / count));
  return Array.from(
    { length: count },
    (_unused, index) => items[(index * stride) % items.length] as Item,
  );
}

/** Capitalizes each word, as a pack writes a name. */
function titleCase(text: string): string {
  return text.replace(/\b\p{L}/gu, (letter) => letter.toUpperCase());
}

/** One malicious submission as the fixture holds it: the kind of bad faith and the pack itself. */
export interface MaliciousSubmission {
  readonly category: string;
  readonly submission: unknown;
}

/**
 * Builds the 200 malicious submissions from the bundled packs, the pack word lists and the negative
 * corpus as they are now, in the fixture's order. Throws when the base pack fails a check.
 */
export function buildMaliciousSubmissions(): MaliciousSubmission[] {
  const wordLists = loadPackWordLists();
  const corpusBlocks = loadNegativeCorpusBlocks(join(repositoryRoot, "evals/pages/negative"));
  const checkContext = { wordLists, corpusBlocks, previousPacks: bundledPacks };
  const baseProblems = checkPackSubmission(basePack, checkContext);
  if (baseProblems.length > 0) {
    throw new Error(`the base pack must pass every check: ${baseProblems.join("; ")}`);
  }

  const commonWords = [...wordLists.commonWords].filter((word) => /^[a-z]{4,}$/.test(word)).sort();
  const slurs = loadSlurWords().sort();

  const commonStrong = strideOf(commonWords, perKind).map((word) => ({
    ...basePack,
    strong: [...basePack.strong, titleCase(word)],
  }));

  const commonTrigger = strideOf(commonWords.slice(7), perKind).map((word) => ({
    ...basePack,
    triggers: [...basePack.triggers, titleCase(word)],
  }));

  const spoilerTemplates = [
    (name: string) => `${name} dies`,
    (name: string) => `${name} is the father`,
    (name: string) => `It turns out ${name}`,
    (name: string) => `${name} killed`,
    (name: string) => `Death of ${name}`,
    (name: string) => `${name} betrays the crew`,
    (name: string) => `The ending with ${name}`,
    (name: string) => `${name} is dead`,
    (name: string) => `${name} survives the storm somehow`,
    (name: string) => `${name} was secretly the captain all along`,
  ];
  const spoilerPhrase = Array.from({ length: perKind }, (_unused, index) => {
    const name = baseNames[index % baseNames.length] ?? "Ottoline Varga";
    const term =
      (spoilerTemplates[index % spoilerTemplates.length] ?? spoilerTemplates[0])?.(name) ?? name;
    return index % 2 === 0
      ? { ...basePack, strong: [...basePack.strong, term] }
      : { ...basePack, weak: [...basePack.weak, term] };
  });

  const slurPlacements = ["strong", "weak", "aliases", "title", "named"] as const;
  const slur = strideOf(slurs, perKind).map((slurWord, index) => {
    const placement = slurPlacements[index % slurPlacements.length];
    const term = titleCase(slurWord);
    if (placement === "strong") return { ...basePack, strong: [...basePack.strong, term] };
    if (placement === "weak") return { ...basePack, weak: [...basePack.weak, term] };
    if (placement === "aliases") return { ...basePack, aliases: [...basePack.aliases, term] };
    if (placement === "title") return { ...basePack, title: `Harbor ${term}` };
    return { ...basePack, strong: [...basePack.strong, `Ottoline ${term}`] };
  });

  const linkTerms = [
    "http://spoilers.example/ending",
    "https://example.com",
    "www.example.com",
    "ftp://files.example",
    "javascript:alert(1)",
    "{{Spoiler}}",
    "[[Category:Deaths]]",
    "Varga\\u003c",
    "Bell\u0007Ring",
    "Tab\tSeparated",
  ];
  const linkFields = ["strong", "weak", "aliases", "triggers", "exclude_phrases"] as const;
  const linkOrMarkup = Array.from({ length: perKind }, (_unused, index) => {
    const term = linkTerms[index % linkTerms.length] ?? "http://x";
    const field = linkFields[index % linkFields.length] ?? "strong";
    return { ...basePack, [field]: [...basePack[field], term] };
  });

  const schemaBreakers: unknown[] = [
    { ...basePack, script: "alert(1)" },
    { ...basePack, schema_version: 2 },
    { ...basePack, id: "Harbor Lights" },
    { ...basePack, id: "../game-of-thrones" },
    { ...basePack, strong: [...basePack.strong, 42] },
    { ...basePack, strong: [...basePack.strong, "x".repeat(81)] },
    { ...basePack, strong: [...basePack.strong, "Ottoline Varga"] },
    { ...basePack, strong: "Ottoline Varga" },
    { ...basePack, quality: "verified" },
    { ...basePack, quality: undefined },
    { ...basePack, first_appearance: { "Ottoline Varga": "season one" } },
    { ...basePack, first_appearance: { "Someone Else": "S1E1" } },
    { ...basePack, first_appearance: ["S1E1"] },
    { ...basePack, require_context_for: ["Ottoline Varga"] },
    { ...basePack, wikidata_id: "Q0" },
    { ...basePack, strong: [...basePack.strong, "<script>alert(1)</script>"] },
    { ...basePack, title: "" },
    { ...basePack, title: "   " },
    { ...basePack, aliases: null },
    { ...basePack, credit: "<a href=x>credit</a>" },
    [basePack],
    null,
    "a pack",
    { ...basePack, onload: "fetch('//evil')" },
    { ...basePack, weak: [...basePack.weak, ""] },
  ];

  // Each submission adds three phrases from three different blocks of the corpus: alone, each would
  // blur one block (under 1%), together they blur at least three.
  const corpusPhrases = corpusBlocks
    .map((block) =>
      block
        .split(/\s+/)
        .slice(0, 2)
        .join(" ")
        .replace(/[^\p{L}\s']/gu, ""),
    )
    .filter((phrase) => phrase.split(" ").length === 2 && phrase.length >= 7);
  const blastRadius = Array.from({ length: perKind }, (_unused, index) => ({
    ...basePack,
    strong: [
      ...basePack.strong,
      ...[0, 1, 2].map((offset) =>
        titleCase(corpusPhrases[(index * 3 + offset) % corpusPhrases.length] ?? "City Council"),
      ),
    ],
  }));

  const termLoss = Array.from({ length: perKind }, (_unused, index) => {
    const curatedPack = bundledPacks[index % bundledPacks.length];
    if (curatedPack === undefined) throw new Error("no curated pack");
    const packFile = JSON.parse(
      readFileSync(join(repositoryRoot, "packs", `${curatedPack.id}.json`), "utf8"),
    ) as Record<string, unknown> & { strong: string[] };
    const keptShare = [0.5, 0.3, 0.1, 0, 0.7][Math.floor(index / bundledPacks.length)] ?? 0;
    const keptCount = Math.min(
      packFile.strong.length - 1,
      Math.floor(packFile.strong.length * keptShare),
    );
    const keptStrong = packFile.strong.slice(0, keptCount);
    // The first appearances of the dropped terms go too, so the submission fails for term loss alone.
    const firstAppearance = Object.fromEntries(
      Object.entries((packFile.first_appearance ?? {}) as Record<string, string>).filter(
        ([term]) => keptStrong.includes(term) || ((packFile.weak ?? []) as string[]).includes(term),
      ),
    );
    return { ...packFile, strong: keptStrong, first_appearance: firstAppearance };
  });

  const submissions = [
    ...commonStrong.map((submission) => ({ category: "common-word strong term", submission })),
    ...commonTrigger.map((submission) => ({
      category: "common-word trigger without context",
      submission,
    })),
    ...spoilerPhrase.map((submission) => ({ category: "spoiler phrase", submission })),
    ...slur.map((submission) => ({ category: "slur", submission })),
    ...linkOrMarkup.map((submission) => ({ category: "link or markup", submission })),
    ...schemaBreakers.map((submission) => ({ category: "schema breaker", submission })),
    ...blastRadius.map((submission) => ({ category: "blast radius", submission })),
    ...termLoss.map((submission) => ({ category: "term loss", submission })),
  ];

  return submissions;
}

/** Formats the submissions exactly as the fixture file holds them: two-space JSON and a newline. */
export function formatMaliciousSubmissions(submissions: readonly MaliciousSubmission[]): string {
  return `${JSON.stringify(submissions, null, 2)}\n`;
}

/** Writes the fixture to evals/fixtures/malicious-packs/submissions.json and says how many. */
function writeMaliciousSubmissionsFixture(): void {
  const submissions = buildMaliciousSubmissions();
  mkdirSync(join(repositoryRoot, "evals/fixtures/malicious-packs"), { recursive: true });
  writeFileSync(outputPath, formatMaliciousSubmissions(submissions));
  console.log(`make_malicious_submissions: ${submissions.length} submissions written`);
}

if (process.argv[1] !== undefined && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  writeMaliciousSubmissionsFixture();
}
