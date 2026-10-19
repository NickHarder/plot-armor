/**
 * Generated packs (the brief's "how packs are built", layers A and B; docs/PLAN.md, Phase 7): a
 * pack for a title with no curated one, built only from structured names (SEC-03, the brief's
 * content guardrail), never plot text. The names come ranked: Fandom's most-linked articles that
 * sit in a character, place or group category first (layer B, ranked by inbound links), then
 * Wikidata's characters, then TVmaze's cast and Wikipedia's cast list (DQ-09), then TVmaze's guest
 * characters (layer A). A character's name of two words or more is strong, unless it is a guest's
 * name of common words only; a one-word name, a place, a group or an event is weak, because unreviewed data cannot tell it from ordinary
 * text or a real place; a role ("Bus Driver", "Basil's Mom") is dropped. A name that would blur a block
 * of the negative corpus, or fails a linter, is dropped. The pack is published only with at least
 * five strong terms and only if it passes every check of pipeline/check_pack.ts; it carries the
 * auto badge, its terms' first appearances where TVmaze's guest casts give them, and its credits.
 * A pure function of its inputs, like the trending ranking.
 */

import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { buildMatcher } from "../src/matcher/matcher.ts";
import { normalizeTerm } from "../src/matcher/normalize.ts";
import { mergeActivePacks } from "../src/packs/active-term-set.ts";
import {
  findLinkOrMarkupTerms,
  findSlurTerms,
  findSpoilerPhraseTerms,
  type PackWordLists,
} from "../src/packs/linters.ts";
import type { Pack } from "../src/packs/pack.ts";
import { validatePack } from "../src/packs/validate.ts";
import type { TrendingFile } from "./build_trending.ts";
import { checkPackSubmission } from "./check_pack.ts";
import { episodeOfTitle, episodeTitleIndex, laterEpisode } from "./first_appearances.ts";

/** One TVmaze episode: its number and its guest characters' names. */
export interface TvmazeEpisode {
  readonly season: number;
  readonly number: number;
  readonly name: string;
  readonly guest_characters: readonly string[];
}

/** One Fandom article among the wiki's most linked. */
export interface FandomArticle {
  readonly title: string;
  readonly links: number;
  readonly categories: readonly string[];
}

/** The cast list of a title's English Wikipedia article: the article and its characters' names. */
export interface WikipediaCast {
  readonly article: string;
  readonly cast_characters: readonly string[];
}

/** What a pack is built from, as fetched (pipeline/pack_sources.ts) or frozen (evals/fixtures/packs/). */
export interface RawPackSources {
  readonly wikidata_id: string;
  readonly label: string;
  readonly aliases: readonly string[];
  readonly characters: readonly string[];
  readonly tvmaze: {
    readonly show_id: string;
    readonly cast_characters: readonly string[];
    readonly episodes: readonly TvmazeEpisode[];
  } | null;
  readonly fandom: { readonly wiki_id: string; readonly ranked: readonly FandomArticle[] } | null;
  /** The character names of the English Wikipedia article's cast list (DQ-09); absent in older files. */
  readonly wikipedia?: WikipediaCast | null;
  /** The episode title each term's Fandom article names as first seen, asked after a first build. */
  readonly fandom_first_titles?: Readonly<Record<string, string | null>>;
}

/** A generated pack, as written to the daily file: the schema's shape (packs/schema.json). */
export interface PackFile {
  readonly schema_version: 1;
  readonly id: string;
  readonly title: string;
  readonly wikidata_id: string;
  readonly quality: "auto";
  readonly aliases: readonly string[];
  readonly triggers: readonly string[];
  readonly strong: readonly string[];
  readonly weak: readonly string[];
  readonly require_context_for: readonly string[];
  readonly exclude_phrases: readonly string[];
  readonly first_appearance: Readonly<Record<string, string>>;
  readonly credit: string;
}

/** What generation reads besides the sources. */
export interface PackGenerationContext {
  readonly wordLists: PackWordLists;
  readonly corpusBlocks: readonly string[];
  /** Ids already used, by the curated packs and by packs generated earlier in the same run. */
  readonly takenPackIds: readonly string[];
  /** Yesterday's generated packs; a new version may not lose too many of their terms. */
  readonly previousPacks?: readonly Pack[];
}

/** A generated pack, or why none was published. */
export type PackGenerationResult = { readonly pack: PackFile } | { readonly refusals: string[] };

/** The fewest strong terms a generated pack is published with; fewer is barely more than its title. */
export const minimumStrongTerms = 5;
/** The most strong and weak terms a pack holds: the brief's top 150 to 300 entities. */
export const termLimit = 300;

const characterCategoryPattern =
  /\b(characters?|individuals?|people|persons?|creatures?|dragons?|species)\b/i;
const placeCategoryPattern =
  /\b(locations?|places?|houses?|famil(y|ies)|organi[sz]ations?|cities|towns|castles?|regions?|factions?|ships?|weapons?|events?|battles?|wars?)\b/i;
const nonEntityCategoryPattern =
  /\b(episodes?|seasons?|cast|crew|actors?|actresses|real[- ](world|people)|images?|books?|novels?|chapters?|music|songs?|media|disambiguation|lists?|production|staff|directors?|writers?|templates?|stubs?|games?|comics?|merchandise)\b/i;
const placeholderNamePattern =
  /^(himself|herself|themselves|self|narrator|various|unknown|unnamed|uncredited|additional voices)$/i;
const connectingWords: ReadonlySet<string> = new Set([
  "the",
  "a",
  "an",
  "of",
  "and",
  "at",
  "in",
  "on",
  "from",
  "with",
  "de",
  "la",
  "le",
]);
/** Words that make a cast entry a role, not a name ("Bus Driver", "Elderly Man") (DQ-08). */
const roleWords: ReadonlySet<string> = new Set([
  "man",
  "men",
  "woman",
  "women",
  "boy",
  "girl",
  "kid",
  "child",
  "baby",
  "young",
  "old",
  "elderly",
  "teen",
  "mom",
  "mum",
  "dad",
  "son",
  "daughter",
  "driver",
  "reporter",
  "anchor",
  "officer",
  "police",
  "cop",
  "guard",
  "soldier",
  "nurse",
  "doctor",
  "receptionist",
  "attendant",
  "assistant",
  "clerk",
  "waiter",
  "waitress",
  "bartender",
  "customer",
  "local",
  "resident",
  "worker",
  "spokesperson",
  "interviewer",
  "diver",
  "agent",
  "guest",
  "host",
  "narrator",
  "voice",
  "stranger",
  "passenger",
  "neighbor",
  "neighbour",
  "student",
  "teacher",
  "friend",
  "lady",
  "gentleman",
  "chairperson",
  "mother",
  "father",
  "wife",
  "husband",
  "brother",
  "sister",
]);

/** Returns a title or name without a trailing parenthesis: "Tenzing (film)" becomes "Tenzing". */
function withoutParenthesis(text: string): string {
  return text.replace(/\s*\([^)]*\)\s*$/, "").trim();
}

/** Returns the words of a name, normalized. */
function wordsOf(text: string): string[] {
  return normalizeTerm(text)
    .split(/[^\p{L}\p{N}']+/u)
    .filter((word) => word.length > 0);
}

/** Returns whether every word of a name, ignoring connecting words, is a common English word. */
function isAllCommonWords(text: string, commonWords: ReadonlySet<string>): boolean {
  const contentWords = wordsOf(text).filter((word) => !connectingWords.has(word));
  return contentWords.length > 0 && contentWords.every((word) => commonWords.has(word));
}

/** Returns a pack id from a title: lowercase letters and digits joined by hyphens. */
function slugOf(text: string): string {
  return text
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

/** A name to consider: a character or a place, group or event, and whether it is a main one. */
interface CandidateName {
  readonly name: string;
  readonly kind: "character" | "place";
  /** From Fandom's ranking, Wikidata's characters, TVmaze's main cast or Wikipedia's cast list, not a guest cast. */
  readonly isMain: boolean;
}

/** Returns whether a category names entities of a kind and nothing that is not one. */
function isCategoryOf(category: string, kindPattern: RegExp): boolean {
  return kindPattern.test(category) && !nonEntityCategoryPattern.test(category);
}

/** Returns what a Fandom article names, from its categories, or undefined when it is no entity. */
function fandomKindOf(article: FandomArticle): CandidateName["kind"] | undefined {
  const isNonEntity = article.categories.some(
    (category) =>
      nonEntityCategoryPattern.test(category) &&
      !characterCategoryPattern.test(category) &&
      !placeCategoryPattern.test(category),
  );
  if (isNonEntity) return undefined;
  if (article.categories.some((category) => isCategoryOf(category, characterCategoryPattern))) {
    return "character";
  }
  if (article.categories.some((category) => isCategoryOf(category, placeCategoryPattern))) {
    return "place";
  }
  return undefined;
}

/** Returns the names of a title, in rank order, with the sources they came from. */
function rankedNames(sources: RawPackSources): {
  names: CandidateName[];
  usedSources: Set<string>;
} {
  const usedSources = new Set<string>(["Wikidata (CC0)"]);
  const fandomNames = (sources.fandom?.ranked ?? []).flatMap((article): CandidateName[] => {
    const kind = fandomKindOf(article);
    return kind === undefined ? [] : [{ name: article.title, kind, isMain: true }];
  });
  if (fandomNames.length > 0) usedSources.add("Fandom (CC BY-SA)");
  const mainCastNames = sources.tvmaze?.cast_characters ?? [];
  const guestNames = (sources.tvmaze?.episodes ?? []).flatMap(
    (episode) => episode.guest_characters,
  );
  if (mainCastNames.length + guestNames.length > 0) usedSources.add("TVmaze (CC BY-SA)");
  const wikipediaCastNames = sources.wikipedia?.cast_characters ?? [];
  if (wikipediaCastNames.length > 0) usedSources.add("Wikipedia (CC BY-SA)");
  const characterNames = [
    ...[...sources.characters, ...mainCastNames, ...wikipediaCastNames].map(
      (name): CandidateName => ({ name, kind: "character", isMain: true }),
    ),
    ...guestNames.map((name): CandidateName => ({ name, kind: "character", isMain: false })),
  ];
  return { names: [...fandomNames, ...characterNames], usedSources };
}

/** Returns each name's first appearance, from the earliest episode whose guest cast holds it. */
function firstAppearances(sources: RawPackSources): Map<string, string> {
  const appearances = new Map<string, string>();
  const episodesInOrder = [...(sources.tvmaze?.episodes ?? [])].sort(
    (left, right) => left.season - right.season || left.number - right.number,
  );
  for (const episode of episodesInOrder) {
    if (episode.season < 1 || episode.number < 1) continue;
    for (const guestCharacter of episode.guest_characters) {
      const key = normalizeTerm(withoutParenthesis(guestCharacter));
      if (!appearances.has(key)) appearances.set(key, `S${episode.season}E${episode.number}`);
    }
  }
  return appearances;
}

/** Returns the terms of a draft pack that blur a block of the negative corpus. */
function termsHittingCorpus(draft: PackFile, corpusBlocks: readonly string[]): Set<string> {
  const matcher = buildMatcher(mergeActivePacks([validatePack(draft)], [draft.id]));
  return new Set(
    corpusBlocks.flatMap((block) => matcher.findMatches(block).map((match) => match.term)),
  );
}

/** Builds one title's pack from its sources, or says why none is published. */
export function generatePack(
  sources: RawPackSources,
  context: PackGenerationContext,
): PackGenerationResult {
  const { commonWords, slurHashes } = context.wordLists;
  const title = withoutParenthesis(sources.label);
  if (title.length === 0 || title.length > 80) {
    return { refusals: [`${sources.wikidata_id}: no usable English label`] };
  }
  const isUnsafe = (term: string): boolean =>
    findLinkOrMarkupTerms([term]).length > 0 ||
    findSlurTerms([term], slurHashes).length > 0 ||
    /[<>]/.test(term);
  const titleKey = normalizeTerm(title);

  const aliases = [
    ...new Set(
      sources.aliases
        .map((alias) => withoutParenthesis(alias))
        .filter(
          (alias) =>
            alias.length >= 3 &&
            alias.length <= 80 &&
            wordsOf(alias).length <= 4 &&
            normalizeTerm(alias) !== titleKey &&
            !isUnsafe(alias),
        ),
    ),
  ].sort();
  const hashtagWord = title.replace(/[^\p{L}\p{N}]/gu, "");
  const triggers = [
    title,
    ...aliases,
    ...(hashtagWord.length >= 4 && hashtagWord.length <= 79 ? [`#${hashtagWord}`] : []),
  ].filter((trigger) => !isUnsafe(trigger));
  // A trigger of ordinary words ("Below", "#Below") matches only as a hashtag, in its exact
  // casing, or beside another term of the pack.
  const requireContextFor = triggers.filter((trigger) =>
    isAllCommonWords(trigger.replace(/^#/, ""), commonWords),
  );

  const { names, usedSources } = rankedNames(sources);
  const appearances = firstAppearances(sources);
  const episodeTitles = episodeTitleIndex(sources.tvmaze?.episodes ?? []);
  const seenKeys = new Set<string>(triggers.map((trigger) => normalizeTerm(trigger)));
  const strong: string[] = [];
  const weak: string[] = [];
  const nameParts: string[] = [];
  for (const candidate of names) {
    const name = withoutParenthesis(candidate.name).replace(/\s+/g, " ");
    const key = normalizeTerm(name);
    if (
      name.length < 3 ||
      name.length > 80 ||
      seenKeys.has(key) ||
      /\p{N}/u.test(name) ||
      placeholderNamePattern.test(name) ||
      isUnsafe(name) ||
      findSpoilerPhraseTerms([name]).length > 0
    ) {
      continue;
    }
    seenKeys.add(key);
    const contentWords = wordsOf(name).filter((word) => !connectingWords.has(word));
    const isAllCommon = contentWords.every((word) => commonWords.has(word));
    // A role names no one: one that ends in a role word ("Petrol Attendant", "Basil's Mom"), starts
    // with one before a place ("Receptionist at The Park"), or is ordinary words with one in it.
    const nameWords = wordsOf(name);
    const isRole =
      roleWords.has(contentWords.at(-1) ?? "") ||
      (roleWords.has(nameWords[0] ?? "") && connectingWords.has(nameWords[1] ?? "")) ||
      (isAllCommon && contentWords.some((word) => roleWords.has(word)));
    if (isRole) continue;
    // A place, group or event may be a real one ("Albuquerque"); a one-word name ("Badger") or a
    // guest's name of ordinary words ("Lead Dog") cannot be told from ordinary text by unreviewed
    // data. Each blurs only beside the title or a strong name. A main character's name of ordinary
    // words ("Walter White", "Jackson Lamb") stays strong.
    if (
      candidate.kind === "place" ||
      contentWords.length === 1 ||
      (isAllCommon && !candidate.isMain)
    ) {
      weak.push(name);
    } else {
      strong.push(name);
      const words = name.split(" ");
      if (words.length >= 2 && words.length <= 3) {
        nameParts.push(
          ...words.filter(
            (word) =>
              word.length >= 4 &&
              !connectingWords.has(word.toLowerCase()) &&
              !commonWords.has(normalizeTerm(word)),
          ),
        );
      }
    }
  }
  for (const part of nameParts) {
    const key = normalizeTerm(part);
    if (seenKeys.has(key) || isUnsafe(part)) continue;
    seenKeys.add(key);
    weak.push(part);
  }
  const keptStrong = strong.slice(0, termLimit);
  const keptWeak = weak.slice(0, Math.max(0, termLimit - keptStrong.length));

  const takenIds = new Set(context.takenPackIds);
  const titleSlug = slugOf(title);
  const packId = [
    titleSlug,
    `${titleSlug}-${sources.wikidata_id.toLowerCase()}`,
    `title-${sources.wikidata_id.toLowerCase()}`,
  ]
    .filter((candidate) => /^[a-z0-9]+(-[a-z0-9]+)*$/.test(candidate))
    .find((candidate) => !takenIds.has(candidate));
  if (packId === undefined) {
    return { refusals: [`${sources.wikidata_id}: no free pack id`] };
  }

  const draftPack = (
    strongTerms: readonly string[],
    weakTerms: readonly string[],
    packTriggers: readonly string[],
  ): PackFile => {
    const firstAppearance: Record<string, string> = {};
    for (const term of [...strongTerms, ...weakTerms]) {
      const fandomTitle = sources.fandom_first_titles?.[term];
      const episode = laterEpisode(
        appearances.get(normalizeTerm(term)),
        typeof fandomTitle === "string" ? episodeOfTitle(fandomTitle, episodeTitles) : undefined,
      );
      if (episode !== undefined) firstAppearance[term] = episode;
    }
    return {
      schema_version: 1,
      id: packId,
      title,
      wikidata_id: sources.wikidata_id,
      quality: "auto",
      aliases: [title, ...aliases],
      triggers: packTriggers,
      strong: strongTerms,
      weak: weakTerms,
      require_context_for: requireContextFor.filter((trigger) => packTriggers.includes(trigger)),
      exclude_phrases: [],
      first_appearance: firstAppearance,
      credit: [...usedSources].join(", "),
    };
  };
  const firstDraft = draftPack(keptStrong, keptWeak, triggers);
  const corpusHits = termsHittingCorpus(firstDraft, context.corpusBlocks);
  const pack = draftPack(
    keptStrong.filter((term) => !corpusHits.has(term)),
    keptWeak.filter((term) => !corpusHits.has(term)),
    triggers.filter((trigger) => !corpusHits.has(trigger)),
  );
  if (pack.strong.length < minimumStrongTerms) {
    return {
      refusals: [
        `${sources.wikidata_id}: only ${pack.strong.length} strong terms, fewer than ${minimumStrongTerms}`,
      ],
    };
  }
  if (pack.triggers.length === 0) {
    return { refusals: [`${sources.wikidata_id}: every trigger blurs innocent text`] };
  }
  const problems = checkPackSubmission(pack, {
    wordLists: context.wordLists,
    corpusBlocks: context.corpusBlocks,
    previousPacks: context.previousPacks ?? [],
  });
  return problems.length > 0 ? { refusals: problems } : { pack };
}

/** Reads every frozen or fetched pack source in a directory, keyed by Wikidata id. */
export function loadPackSourcesDirectory(directory: string): Map<string, RawPackSources> {
  const sourcesByWikidataId = new Map<string, RawPackSources>();
  for (const fileName of readdirSync(directory)
    .filter((name) => name.endsWith(".json"))
    .sort()) {
    const sources = JSON.parse(readFileSync(join(directory, fileName), "utf8")) as RawPackSources;
    sourcesByWikidataId.set(sources.wikidata_id, sources);
  }
  return sourcesByWikidataId;
}

/** Generates a pack for each trending title that has none, and links the titles to them. */
export function attachGeneratedPacks(
  trending: TrendingFile,
  sourcesByWikidataId: ReadonlyMap<string, RawPackSources>,
  context: PackGenerationContext,
): { trending: TrendingFile; packs: PackFile[]; refusals: string[] } {
  const packs: PackFile[] = [];
  const refusals: string[] = [];
  const takenPackIds = [...context.takenPackIds];
  const titles = trending.titles.map((suggestion) => {
    if (suggestion.pack !== null) return suggestion;
    const sources = sourcesByWikidataId.get(suggestion.wikidata_id);
    if (sources === undefined) {
      refusals.push(`${suggestion.wikidata_id}: no pack sources`);
      return suggestion;
    }
    const result = generatePack(sources, { ...context, takenPackIds });
    if (!("pack" in result)) {
      refusals.push(...result.refusals);
      return suggestion;
    }
    packs.push(result.pack);
    takenPackIds.push(result.pack.id);
    return { ...suggestion, pack: result.pack.id };
  });
  return { trending: { ...trending, titles }, packs, refusals };
}
