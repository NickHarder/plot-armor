/**
 * The canary's check of one page (docs/ARCHITECTURE.md, verification design): classify it first,
 * so a refusal is never mistaken for a broken adapter (ARCH-05), then count the adapter's cards
 * that hold text. Shared by the CI run over recorded pages and the owner's live run.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { Page } from "@playwright/test";
import type { SiteAdapter } from "../../src/adapters/site-adapter.ts";
import type { PageClassification } from "./classify_page.ts";

/** One page the owner records and the canaries check. */
export interface RecordedPage {
  readonly site: string;
  readonly name: string;
  readonly address: string;
}

/** The canary's verdict on one page. */
export type CanaryVerdict =
  | "ok"
  | "no-adapter-yet"
  | `site-refused:${PageClassification}`
  | "adapter-broken";

/** Reads the list of pages to record and check (scripts/recording/pages.json). */
export function readRecordedPageList(): RecordedPage[] {
  const pageListPath = join(import.meta.dirname, "pages.json");
  const pageList: unknown = JSON.parse(readFileSync(pageListPath, "utf8"));
  const pages = (pageList as { pages?: unknown }).pages;
  if (!Array.isArray(pages)) throw new Error("scripts/recording/pages.json has no pages list");
  return pages.map((entry: unknown) => {
    const fields = entry as Record<string, unknown>;
    if (
      typeof fields.site !== "string" ||
      typeof fields.name !== "string" ||
      typeof fields.address !== "string"
    ) {
      throw new Error("each recorded page needs a site, a name and an address");
    }
    return { site: fields.site, name: fields.name, address: fields.address };
  });
}

/** Returns the file name a recorded page is saved under, in evals/pages/recorded/. */
export function recordedFileName(recordedPage: RecordedPage): string {
  return `${recordedPage.site}-${recordedPage.name}.html`;
}

/** Counts the adapter's cards on the page that hold any text, in the text or a text attribute. */
export async function countAdapterCardsWithText(page: Page, adapter: SiteAdapter): Promise<number> {
  return page.evaluate(
    ({ containerSelector, textAttributes }) =>
      [...document.querySelectorAll(containerSelector)].filter(
        (card) =>
          (card.textContent ?? "").trim().length > 0 ||
          textAttributes.some(
            (attributeName) => (card.getAttribute(attributeName) ?? "").trim().length > 0,
          ),
      ).length,
    {
      containerSelector: adapter.containerSelectors.join(","),
      textAttributes: [...adapter.textAttributes],
    },
  );
}

/** Returns the verdict for a page from its classification and its card count. */
export function canaryVerdict(
  classification: PageClassification,
  adapter: SiteAdapter | undefined,
  cardCount: number,
): CanaryVerdict {
  if (classification !== "expected") return `site-refused:${classification}`;
  if (adapter === undefined) return "no-adapter-yet";
  return cardCount > 0 ? "ok" : "adapter-broken";
}
