/**
 * Wikipedia's cast lists (DQ-09): new films hold too few characters in Wikidata for a pack, but
 * their articles list the cast as bulleted "Actor as Character" lines. This reads the character
 * names of those lines from an article's wikitext: only the cast section (and its subsections),
 * only bulleted lines, and only the role between " as " and the first description, note or
 * reference. The prose around the list and every description are dropped, so no plot text is kept
 * (SEC-03). A pure function of the wikitext.
 */

/** A cast section's heading: "Cast", "Cast and characters", "Voice cast", "Starring" and the like. */
const castHeadingPattern = /^(={2,6})\s*(cast|cast and characters|voice cast|starring)\s*\1\s*$/i;
const anyHeadingPattern = /^(={2,6})[^=].*?\1\s*$/;
/** Where a role ends and its description, note or reference begins. */
const roleEndPattern = /\s*(?:[,;:(<{[]|\s[–—-]\s).*$/;
/** The most words a role keeps; more is a description that escaped the cut. */
const roleWordLimit = 5;
/**
 * First words that make a role no character of its own: a younger or older self of another role
 * ("Young Cal"), a real performer playing themselves ("Actress Kamna"), or a cameo note.
 */
const notACharacterFirstWords: ReadonlySet<string> = new Set([
  "young",
  "younger",
  "teenage",
  "teen",
  "adolescent",
  "child",
  "little",
  "old",
  "older",
  "elderly",
  "adult",
  "actor",
  "actress",
  "cameo",
]);
/** Abbreviated titles dropped from a role, so "Dr. Ivo Brandt" matches "Ivo Brandt" too. */
const abbreviatedTitlePattern = /^(dr|mr|mrs|ms|mx|prof)\.$/i;
/** A rank or office in capitals ("ACP", "IPS"), dropped from a role; a regnal number ("XIII") stays. */
const capitalizedRankPattern = /^(?![IVXLCDM]+$)\p{Lu}{2,}$/u;

/** Returns the lines of an article's cast section and its subsections, or none. */
function castSectionLines(wikitext: string): string[] {
  const lines = wikitext.split("\n");
  const headingIndex = lines.findIndex((line) => castHeadingPattern.test(line.trim()));
  if (headingIndex === -1) return [];
  const headingLevel = (lines[headingIndex]?.trim().match(/^=+/)?.[0] ?? "").length;
  const sectionLines: string[] = [];
  for (const line of lines.slice(headingIndex + 1)) {
    const heading = line.trim().match(anyHeadingPattern);
    // A deeper heading ("=== Main ===") stays in the section; one as high or higher ends it, and so
    // does a casting subsection, which is about production, not the cast.
    if (heading !== null && ((heading[1] ?? "").length <= headingLevel || /casting/i.test(line))) {
      break;
    }
    sectionLines.push(line);
  }
  return sectionLines;
}

/** Returns wikitext as plain text: links as their shown text, without references or comments. */
function plainTextOf(wikitext: string): string {
  return wikitext
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/<ref[^>]*\/>/gi, "")
    .replace(/<ref[^>]*>[\s\S]*?<\/ref>/gi, "")
    .replace(/\[\[(?:[^\]|]*\|)?([^\]]*)\]\]/g, "$1")
    .replace(/'{2,}/g, "");
}

/** Returns the character names one cast line credits, or none when it is not an "as" line. */
function rolesOfCastLine(line: string): string[] {
  const text = plainTextOf(line.replace(/^\*+\s*/, ""));
  const asIndex = text.indexOf(" as ");
  if (asIndex === -1) return [];
  const role = text
    .slice(asIndex + " as ".length)
    .replace(roleEndPattern, "")
    .replace(/["“][^"”]*["”]/g, " ");
  return role
    .split("/")
    .map((part) =>
      part
        .split(/\s+/)
        .filter(
          (word) =>
            word.length > 0 &&
            !abbreviatedTitlePattern.test(word) &&
            !capitalizedRankPattern.test(word),
        ),
    )
    .filter(
      (words) =>
        // A proper name starts with a capital: "the kidnapper", "young Ines" and "himself" do not.
        /^\p{Lu}/u.test(words[0] ?? "") &&
        !notACharacterFirstWords.has((words[0] ?? "").toLowerCase()) &&
        // "Harlan's henchman" describes someone through another role; it names no one.
        !/['’]s \p{Ll}/u.test(words.join(" ")) &&
        words.length <= roleWordLimit,
    )
    .map((words) => words.join(" "));
}

/** Returns the character names of an article's cast list, in its order, each once. */
export function castCharactersOfWikitext(wikitext: string): string[] {
  const names = castSectionLines(wikitext)
    .filter((line) => /^\*/.test(line.trim()))
    .flatMap((line) => rolesOfCastLine(line.trim()));
  return [...new Set(names)];
}
