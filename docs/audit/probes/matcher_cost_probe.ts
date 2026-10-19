/**
 * Audit probe, not product code: what matching costs on this machine at the sizes the plan names,
 * before any matcher is designed.
 *
 * It builds 20 synthetic packs of 300 terms each (6,000 terms, from a fixed seed, so every run sees
 * the same input), and a page text of 30,155 characters, the light-DOM text the site probe counted on
 * a Reddit subreddit page. It times three ways of finding the terms: one combined regular expression
 * with word boundaries, one `indexOf` per term, and the normalization pass (NFKD, lowercase, quotes
 * and dashes) every way needs first. It prints the median and p95 of 50 runs of each. Run:
 *
 *     node docs/audit/probes/matcher_cost_probe.ts
 *
 * Finding PERF-04 cites its output. The numbers are this machine's; a phone-class laptop is slower.
 */

/** A small deterministic generator (mulberry32), so the synthetic input is the same on every run. */
function createSeededRandom(seed: number): () => number {
  let generatorState: number = seed >>> 0; // the generator's state must change between calls
  return (): number => {
    generatorState = (generatorState + 0x6d2b79f5) >>> 0;
    let mixedValue: number = Math.imul(generatorState ^ (generatorState >>> 15), 1 | generatorState);
    mixedValue = (mixedValue + Math.imul(mixedValue ^ (mixedValue >>> 7), 61 | mixedValue)) ^ mixedValue;
    return ((mixedValue ^ (mixedValue >>> 14)) >>> 0) / 4294967296;
  };
}

const PACK_COUNT = 20;
const TERMS_PER_PACK = 300;
const PAGE_TEXT_CHARACTER_COUNT = 30155;
const RUN_COUNT = 50;
const SYLLABLES: string[] = ["ar", "ya", "stark", "lan", "nis", "ter", "dae", "ne", "rys", "wed", "ding", "hol", "mes", "the", "ra", "nos", "jon", "snow", "red", "kings", "lan", "ding", "cer", "sei"];

const seededRandom: () => number = createSeededRandom(20261019);

/** One pseudo-word of two to four syllables. */
function syntheticWord(): string {
  const syllableCount: number = 2 + Math.floor(seededRandom() * 3);
  const syllables: string[] = Array.from({ length: syllableCount }, () => SYLLABLES[Math.floor(seededRandom() * SYLLABLES.length)]);
  return syllables.join("");
}

const allTerms: string[] = Array.from({ length: PACK_COUNT * TERMS_PER_PACK }, () =>
  seededRandom() < 0.4 ? `${syntheticWord()} ${syntheticWord()}` : syntheticWord(),
);
const distinctTerms: string[] = [...new Set(allTerms)];

const pageWords: string[] = [];
let pageCharacterCount = 0; // grows until the page is as long as the measured one
while (pageCharacterCount < PAGE_TEXT_CHARACTER_COUNT) {
  const nextWord: string = seededRandom() < 0.002 ? distinctTerms[Math.floor(seededRandom() * distinctTerms.length)] : syntheticWord();
  pageWords.push(seededRandom() < 0.05 ? `“${nextWord.toUpperCase()}”—` : nextWord);
  pageCharacterCount += nextWord.length + 1;
}
const pageText: string = pageWords.join(" ").slice(0, PAGE_TEXT_CHARACTER_COUNT);

/** The normalization every matcher needs: NFKD without marks, lowercase, plain quotes and dashes. */
function normalizeText(rawText: string): string {
  const decomposedText: string = rawText.normalize("NFKD").replace(/\p{M}/gu, "");
  const lowercasedText: string = decomposedText.toLowerCase();
  return lowercasedText.replace(/[‘’‛′]/g, "'").replace(/[“”‟″]/g, '"').replace(/[‐-―−]/g, "-");
}

const escapedTerms: string[] = distinctTerms
  .slice()
  .sort((leftTerm, rightTerm) => rightTerm.length - leftTerm.length)
  .map((term) => term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
const combinedTermPattern = new RegExp(`\\b(?:${escapedTerms.join("|")})\\b`, "g");

/** Times a function RUN_COUNT times and returns its median and p95 in milliseconds. */
function timeRuns(runOnce: () => number): { medianMilliseconds: number; p95Milliseconds: number; resultOfLastRun: number } {
  const durations: number[] = [];
  let resultOfLastRun = 0; // the work's output, kept so the engine cannot skip the work
  for (let runIndex = 0; runIndex < RUN_COUNT; runIndex += 1) {
    const startedAt: number = performance.now();
    resultOfLastRun = runOnce();
    durations.push(performance.now() - startedAt);
  }
  const sortedDurations: number[] = durations.slice().sort((left, right) => left - right);
  return {
    medianMilliseconds: Number(sortedDurations[Math.floor(RUN_COUNT / 2)].toFixed(3)),
    p95Milliseconds: Number(sortedDurations[Math.floor(RUN_COUNT * 0.95)].toFixed(3)),
    resultOfLastRun,
  };
}

const normalizedPageText: string = normalizeText(pageText);
const probeReport = {
  nodeVersion: process.version,
  distinctTermCount: distinctTerms.length,
  pageTextCharacterCount: pageText.length,
  normalization: timeRuns(() => normalizeText(pageText).length),
  combinedRegularExpression: timeRuns(() => (normalizedPageText.match(combinedTermPattern) ?? []).length),
  indexOfPerTerm: timeRuns(() => distinctTerms.reduce((foundCount, term) => foundCount + (normalizedPageText.includes(term) ? 1 : 0), 0)),
};
console.log(JSON.stringify(probeReport, null, 2));
