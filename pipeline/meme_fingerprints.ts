/**
 * The community list of spoiler pictures (docs/ARCHITECTURE.md, "The image add-on"): fingerprint
 * files submitted by pull request to the public packs repository's fingerprints/ folder, checked on
 * every pull request there (scripts/check_community_packs.ts) and again in the daily run before
 * anything is signed. A file names one pack, credits its authors, and lists pictures by their
 * fingerprint with a short description of what each shows, for the reviewer; only the fingerprints
 * are published. A file that fails is left out with its reason.
 */
import {
  isFingerprintText,
  isSpecificFingerprint,
  largestFingerprintCountPerTitle,
  type TitleFingerprints,
} from "../src/addon/meme-fingerprints.ts";

/** One file of the packs repository's fingerprints/ folder. */
export interface FingerprintFile {
  readonly fileName: string;
  readonly text: string;
}

/** The longest description of a listed picture. */
const longestDescriptionCharacters = 140;

/** The titles whose files passed, and a sentence for each file that did not. */
export interface FingerprintCheckResult {
  readonly accepted: readonly TitleFingerprints[];
  readonly refusals: readonly string[];
}

/** Returns the problems of one listed picture. */
function listedPictureProblems(listedPicture: unknown, position: number): string[] {
  if (typeof listedPicture !== "object" || listedPicture === null) {
    return [`picture ${position} is not an object with fingerprint and description`];
  }
  const { fingerprint, description } = listedPicture as Record<string, unknown>;
  const fingerprintProblems = !isFingerprintText(fingerprint)
    ? [`picture ${position}'s fingerprint is not 16 lower-case hexadecimal digits`]
    : isSpecificFingerprint(fingerprint)
      ? []
      : [`picture ${position}'s fingerprint is too plain: it would match many unrelated pictures`];
  const descriptionProblems =
    typeof description !== "string" || description.trim().length === 0
      ? [`picture ${position} needs a description of what it shows, for the reviewer`]
      : description.length > longestDescriptionCharacters
        ? [
            `picture ${position}'s description is longer than ${longestDescriptionCharacters} characters`,
          ]
        : /https?:|www\.|<|>/.test(description)
          ? [`picture ${position}'s description holds a link or markup`]
          : [];
  return [...fingerprintProblems, ...descriptionProblems];
}

/** Returns the problems of one fingerprint file; none means it may be published. */
export function fingerprintFileProblems(
  file: FingerprintFile,
  knownPackIds: readonly string[],
): string[] {
  let fileData: unknown; // the parsed file; assigned inside the try, since parsing can throw
  try {
    fileData = JSON.parse(file.text);
  } catch {
    return ["the file is not JSON"];
  }
  if (typeof fileData !== "object" || fileData === null) return ["the file is not an object"];
  const { pack_id: packId, credit, pictures } = fileData as Record<string, unknown>;
  const pictureList = Array.isArray(pictures) ? pictures : [];
  const listedFingerprints = pictureList.map((picture: unknown) =>
    typeof picture === "object" && picture !== null
      ? (picture as { fingerprint?: unknown }).fingerprint
      : undefined,
  );
  return [
    ...(typeof packId === "string" && /^[a-z0-9-]{1,100}$/.test(packId)
      ? []
      : ["pack_id must be a pack's id: lower-case words joined by hyphens"]),
    ...(file.fileName === `${String(packId)}.json`
      ? []
      : [`the file must be named after its pack_id (${String(packId)}.json)`]),
    ...(knownPackIds.includes(String(packId))
      ? []
      : [`no pack has the id ${String(packId)}; list pictures for a pack the extension carries`]),
    ...(typeof credit === "string" && credit.trim().length > 0
      ? []
      : ["it must credit its authors in credit, as CC BY-SA 4.0 requires"]),
    ...(Array.isArray(pictures) && pictures.length > 0
      ? []
      : ["pictures must list at least one picture"]),
    ...(pictureList.length > largestFingerprintCountPerTitle
      ? [`a pack may list at most ${largestFingerprintCountPerTitle} pictures`]
      : []),
    ...(new Set(listedFingerprints).size === listedFingerprints.length
      ? []
      : ["a fingerprint is listed twice"]),
    ...pictureList.flatMap((picture: unknown, index: number) =>
      listedPictureProblems(picture, index + 1),
    ),
  ];
}

/** Checks every fingerprint file; the files are read in the order given. */
export function checkFingerprintFiles(
  files: readonly FingerprintFile[],
  knownPackIds: readonly string[],
): FingerprintCheckResult {
  const accepted: TitleFingerprints[] = [];
  const refusals: string[] = [];
  for (const file of files) {
    const problems = fingerprintFileProblems(file, knownPackIds);
    if (problems.length > 0) {
      refusals.push(`${file.fileName}: ${problems.join("; ")}`);
      continue;
    }
    const fileData = JSON.parse(file.text) as {
      pack_id: string;
      pictures: { fingerprint: string }[];
    };
    accepted.push({
      pack_id: fileData.pack_id,
      fingerprints: fileData.pictures.map((picture) => picture.fingerprint),
    });
  }
  return { accepted, refusals };
}
