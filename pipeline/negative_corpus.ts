/**
 * Reads the negative corpus (evals/pages/negative/) as the blast-radius check needs it: the text of
 * each block, split where the content script's generic fallback would find a container (a
 * paragraph, a list item, a heading, a quote, a table cell or a caption). The pages are the
 * project's own hand-written HTML, so a plain split is enough.
 */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const blockPattern = /<(p|li|h[1-6]|blockquote|td|figcaption|dd|dt)\b[^>]*>([\s\S]*?)<\/\1>/gi;
const characterEntities: Readonly<Record<string, string>> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
};

/** Returns text without tags, with entities decoded and whitespace collapsed. */
function plainText(html: string): string {
  return html
    .replace(/<[^>]+>/g, " ")
    .replace(/&#x([0-9a-f]+);/gi, (_entity, hex: string) =>
      String.fromCodePoint(Number.parseInt(hex, 16)),
    )
    .replace(/&#([0-9]+);/g, (_entity, decimal: string) =>
      String.fromCodePoint(Number.parseInt(decimal, 10)),
    )
    .replace(/&([a-z]+);/gi, (entity, name: string) => characterEntities[name] ?? entity)
    .replace(/\s+/g, " ")
    .trim();
}

/** Returns the text of every block of every page in the directory, in file order. */
export function loadNegativeCorpusBlocks(corpusDirectory: string): string[] {
  return readdirSync(corpusDirectory)
    .filter((fileName) => fileName.endsWith(".html"))
    .sort()
    .flatMap((fileName) => {
      const pageHtml = readFileSync(join(corpusDirectory, fileName), "utf8").replace(
        /<!--[\s\S]*?-->/g,
        "",
      );
      return [...pageHtml.matchAll(blockPattern)]
        .map((blockMatch) => plainText(blockMatch[2] ?? ""))
        .filter((blockText) => blockText.length > 0);
    });
}
