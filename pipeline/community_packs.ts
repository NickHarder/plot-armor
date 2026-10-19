/**
 * Reviewed community packs (R-28): pack files submitted by pull request to the public packs
 * repository (github.com/NickHarder/shield-guard-packs, under CC BY-SA 4.0). The same check runs on
 * every pull request there (scripts/check_community_packs.ts) and again in the daily run, before
 * anything is signed: a file is named after its pack's id, the pack is marked community and
 * credits its authors, its id is no curated or generated pack's, and it passes every check a pack
 * must pass (pipeline/check_pack.ts). A file that fails is left out with its reason; the others
 * go into the daily file, which the extension shows with a Community badge.
 */
import { checkPackSubmission, type PackCheckContext } from "./check_pack.ts";

/** One file of the packs repository's packs/ folder. */
export interface CommunityPackFile {
  readonly fileName: string;
  readonly text: string;
}

/** What the community check reads besides the files. */
export interface CommunityCheckContext extends PackCheckContext {
  /** Ids a community pack may not take: the curated packs' and the day's generated packs'. */
  readonly takenPackIds: readonly string[];
}

/** The packs that passed, as raw pack data, and a sentence for each file that did not. */
export interface CommunityCheckResult {
  readonly accepted: readonly unknown[];
  readonly refusals: readonly string[];
}

/** Returns the problems of one community pack file; none means it may be published. */
function communityFileProblems(file: CommunityPackFile, context: CommunityCheckContext): string[] {
  let packData: unknown; // the parsed file; assigned inside the try, since parsing can throw
  try {
    packData = JSON.parse(file.text);
  } catch {
    return ["the file is not JSON"];
  }
  const fields =
    typeof packData === "object" && packData !== null ? (packData as Record<string, unknown>) : {};
  const ruleProblems = [
    ...(fields.quality === "community" ? [] : ['its quality must be "community"']),
    ...(typeof fields.credit === "string" && fields.credit.trim().length > 0
      ? []
      : ["it must credit its authors in credit, as CC BY-SA 4.0 requires"]),
    ...(file.fileName === `${String(fields.id)}.json`
      ? []
      : [`the file must be named after its id (${String(fields.id)}.json)`]),
    ...(context.takenPackIds.includes(String(fields.id))
      ? [`the id ${String(fields.id)} is a curated or generated pack's`]
      : []),
  ];
  return [...ruleProblems, ...checkPackSubmission(packData, context)];
}

/** Checks every file of the packs folder; the files are read in the order given. */
export function checkCommunityPackFiles(
  files: readonly CommunityPackFile[],
  context: CommunityCheckContext,
): CommunityCheckResult {
  const accepted: unknown[] = [];
  const refusals: string[] = [];
  const acceptedIds = new Set<string>();
  for (const file of files) {
    const problems = communityFileProblems(file, context);
    if (problems.length > 0) {
      refusals.push(`${file.fileName}: ${problems.join("; ")}`);
      continue;
    }
    const packData = JSON.parse(file.text) as { id: string };
    if (acceptedIds.has(packData.id)) {
      refusals.push(`${file.fileName}: the id ${packData.id} is taken by another community pack`);
      continue;
    }
    acceptedIds.add(packData.id);
    accepted.push(packData);
  }
  return { accepted, refusals };
}
