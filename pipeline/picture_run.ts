/**
 * The weekly picture references (docs/ARCHITECTURE.md, "The image add-on", picture match), run by
 * .github/workflows/trending.yml after the daily file:
 *
 *     node pipeline/picture_run.ts --daily site/daily.json --previous old-references.json
 *         --addon dist-addon --out site/picture-references.json
 *
 * The titles are the bundled packs and the packs of the day's file. Titles the last published file
 * holds keep their vectors; at most newTitlesPerRun others are looked up on TVmaze, their pictures
 * fetched and turned into vectors by the add-on's own encoder in Chromium, and the whole is signed
 * with PLOT_ARMOR_SIGNING_KEY. A title TVmaze does not know by exactly its name (a film, mostly) is
 * left out. The sequence is the day as YYYYMMDD.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { parseArgs } from "node:util";
import {
  isPictureReferencesPayload,
  type PictureReferencesPayload,
  type TitlePictureReferences,
} from "../src/addon/picture-references.ts";
import { bundledPacks } from "../src/packs/bundled-packs.ts";
import { startPictureEncoder } from "./picture_encoder.ts";
import {
  pictureAddressesFromTvmaze,
  type ReferenceTitle,
  showIdOfSearchAnswer,
  titlesToReadAnew,
} from "./picture_references.ts";
import { signPayload } from "./sign.ts";
import { fetchJson, fetchPictureBytes } from "./sources.ts";

const { values: options } = parseArgs({
  options: {
    daily: { type: "string" },
    previous: { type: "string" },
    addon: { type: "string", default: "dist-addon" },
    out: { type: "string" },
  },
});

/** Reads the titles of a signed file's packs; none when it is missing or unreadable. */
function packTitlesOfDailyFile(dailyPath: string | undefined): ReferenceTitle[] {
  if (dailyPath === undefined || !existsSync(dailyPath)) return [];
  try {
    const published = JSON.parse(readFileSync(dailyPath, "utf8")) as { payload: string };
    const payload = JSON.parse(published.payload) as {
      packs?: { id?: unknown; title?: unknown }[];
    };
    return (payload.packs ?? []).flatMap((pack) =>
      typeof pack.id === "string" && typeof pack.title === "string"
        ? [{ packId: pack.id, title: pack.title }]
        : [],
    );
  } catch {
    return [];
  }
}

/** Reads the titles of the last published references; none when missing or unreadable. */
function previousTitleReferences(previousPath: string | undefined): TitlePictureReferences[] {
  if (previousPath === undefined || !existsSync(previousPath)) return [];
  try {
    const published = JSON.parse(readFileSync(previousPath, "utf8")) as { payload: string };
    const payload: unknown = JSON.parse(published.payload);
    return isPictureReferencesPayload(payload) ? [...payload.titles] : [];
  } catch {
    return [];
  }
}

if (options.out === undefined) throw new Error("--out is required");
const signingKeyText = process.env.PLOT_ARMOR_SIGNING_KEY;
if (signingKeyText === undefined || signingKeyText.trim() === "") {
  throw new Error("PLOT_ARMOR_SIGNING_KEY is not set; the references are never published unsigned");
}
const allTitles: ReferenceTitle[] = [
  ...bundledPacks.map((pack) => ({ packId: pack.id, title: pack.title })),
  ...packTitlesOfDailyFile(options.daily),
];
const currentPackIds = new Set(allTitles.map((title) => title.packId));
const keptTitles = previousTitleReferences(options.previous).filter((previous) =>
  currentPackIds.has(previous.pack_id),
);
const titlesToRead = titlesToReadAnew(allTitles, keptTitles);
const encoder = await startPictureEncoder(options.addon);
const readTitles: TitlePictureReferences[] = [];
try {
  for (const title of titlesToRead) {
    try {
      const searchAnswer = await fetchJson(
        `https://api.tvmaze.com/singlesearch/shows?q=${encodeURIComponent(title.title)}`,
      );
      const showId = showIdOfSearchAnswer(searchAnswer, title.title);
      if (showId === undefined) {
        console.log(`pictures: ${title.title}: not a show TVmaze knows by that name`);
        continue;
      }
      const imagesAnswer = await fetchJson(`https://api.tvmaze.com/shows/${showId}/images`);
      const episodesAnswer = await fetchJson(`https://api.tvmaze.com/shows/${showId}/episodes`);
      const vectors: string[] = [];
      for (const pictureAddress of pictureAddressesFromTvmaze(imagesAnswer, episodesAnswer)) {
        const pictureBytes = await fetchPictureBytes(pictureAddress);
        if (pictureBytes !== undefined) vectors.push(await encoder.encode(pictureBytes));
      }
      console.log(`pictures: ${title.title}: ${vectors.length} vectors`);
      if (vectors.length > 0) readTitles.push({ pack_id: title.packId, vectors });
    } catch (error) {
      console.log(`pictures: ${title.title}: left out this week: ${String(error)}`);
    }
  }
} finally {
  await encoder.close();
}
const today = new Date().toISOString().slice(0, 10);
const payload: PictureReferencesPayload = {
  format_version: 1,
  sequence: Number(today.replaceAll("-", "")),
  for_date: today,
  titles: [...keptTitles, ...readTitles],
};
if (!isPictureReferencesPayload(payload)) throw new Error("the references payload is malformed");
const signedFile = await signPayload(payload, JSON.parse(signingKeyText) as JsonWebKey);
mkdirSync(dirname(options.out), { recursive: true });
writeFileSync(options.out, signedFile);
console.log(
  `pictures: ${payload.titles.length} titles (${readTitles.length} new) written to ${options.out}`,
);
