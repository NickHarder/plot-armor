/**
 * What the popup shows of a blocked pack (the brief's "unknown shows"): its badge and term count
 * always, its terms only after the person confirms the reveal, because a term list can spoil by
 * itself (PK-03). Revealed terms are grouped by the season they first appear in, earliest first,
 * so a person can stop before the seasons they have not seen (PK-08).
 */
import { countPackTerms, type Pack } from "../packs/pack.ts";

/** One group of revealed terms. */
export interface TermGroup {
  readonly heading: string;
  readonly terms: readonly string[];
}

/** The popup's view of one pack. */
export interface PackDetailsView {
  readonly badgeLabel: "Curated" | "Auto" | "Community" | "Imported";
  readonly termCount: number;
  /** Empty until the reveal is confirmed. */
  readonly groups: readonly TermGroup[];
}

/** The heading of the terms whose first appearance is not known. */
export const unknownAppearanceHeading = "First appearance not known";

/** Returns an episode's season and number from "S2E5", or undefined. */
function seasonAndEpisode(episode: string | undefined): [number, number] | undefined {
  const parts = /^S(\d+)E(\d+)$/.exec(episode ?? "");
  return parts === null ? undefined : [Number(parts[1]), Number(parts[2])];
}

/** Returns the popup's view of a pack: terms only when the reveal is confirmed. */
export function packDetailsView(pack: Pack, confirmedReveal: boolean): PackDetailsView {
  const badgeLabel =
    pack.imported === true
      ? "Imported"
      : pack.quality === "auto"
        ? "Auto"
        : pack.quality === "community"
          ? "Community"
          : "Curated";
  const termCount = countPackTerms(pack);
  if (!confirmedReveal) return { badgeLabel, termCount, groups: [] };
  const terms = [...new Set([...pack.strong, ...pack.weak])];
  const withAppearances = terms.map((term) => ({
    term,
    appearance: seasonAndEpisode(pack.firstAppearance[term]),
  }));
  const placedTerms = withAppearances
    .flatMap(({ term, appearance }) => (appearance === undefined ? [] : [{ term, appearance }]))
    .sort(
      (left, right) =>
        left.appearance[0] - right.appearance[0] || left.appearance[1] - right.appearance[1],
    );
  const groups: TermGroup[] = [];
  for (const { term, appearance } of placedTerms) {
    const heading = `Season ${appearance[0]}`;
    const lastGroup = groups.at(-1);
    if (lastGroup?.heading === heading) {
      groups[groups.length - 1] = { heading, terms: [...lastGroup.terms, term] };
    } else {
      groups.push({ heading, terms: [term] });
    }
  }
  const unplacedTerms = withAppearances
    .filter((entry) => entry.appearance === undefined)
    .map((entry) => entry.term);
  if (unplacedTerms.length > 0) {
    groups.push({ heading: unknownAppearanceHeading, terms: unplacedTerms });
  }
  return { badgeLabel, termCount, groups };
}
