/**
 * Site adapters (docs/ARCHITECTURE.md, components): for each site, the elements that are one card
 * of content, shipped as data (src/adapters/<site>/selectors.json) and compiled at build time into
 * the stylesheet that hides a card until it is scanned. A card is blurred whole, thumbnail
 * included (UC-06). Pages no adapter covers use the generic fallback (src/content/walker.ts).
 */
import redditSelectors from "./reddit/selectors.json" with { type: "json" };
import youtubeSelectors from "./youtube/selectors.json" with { type: "json" };

/** One site's cards. */
export interface SiteAdapter {
  readonly siteName: string;
  readonly hostnames: readonly string[];
  readonly containerSelectors: readonly string[];
  /** Attributes of a card that hold its text, such as Reddit's post-title (ARCH-03). */
  readonly textAttributes: readonly string[];
}

/** Thrown when an adapter's data is malformed: the build stops before shipping it. */
export class SiteAdapterError extends Error {
  override readonly name = "SiteAdapterError";
}

const elementNamePattern = /^[a-z][a-z0-9]*(-[a-z0-9]+)*$/;

/** Returns adapter data as a SiteAdapter; a selector may only be an element name. */
export function validateSiteAdapter(data: unknown): SiteAdapter {
  if (typeof data !== "object" || data === null)
    throw new SiteAdapterError("an adapter must be an object");
  const fields = data as Record<string, unknown>;
  const siteName = fields.siteName;
  const hostnames = fields.hostnames;
  const containerSelectors = fields.containerSelectors;
  const textAttributes = fields.textAttributes ?? [];
  if (typeof siteName !== "string" || !elementNamePattern.test(siteName)) {
    throw new SiteAdapterError("siteName must be lowercase words joined by hyphens");
  }
  if (!Array.isArray(hostnames) || !hostnames.every((hostname) => typeof hostname === "string")) {
    throw new SiteAdapterError(`${siteName}: hostnames must be a list of host names`);
  }
  if (
    !Array.isArray(containerSelectors) ||
    containerSelectors.length === 0 ||
    !containerSelectors.every(
      (selector) => typeof selector === "string" && elementNamePattern.test(selector),
    )
  ) {
    throw new SiteAdapterError(`${siteName}: containerSelectors must be element names`);
  }
  if (
    !Array.isArray(textAttributes) ||
    !textAttributes.every(
      (attributeName) =>
        typeof attributeName === "string" && elementNamePattern.test(attributeName),
    )
  ) {
    throw new SiteAdapterError(`${siteName}: textAttributes must be attribute names`);
  }
  return { siteName, hostnames, containerSelectors, textAttributes };
}

/** Every site adapter, validated. */
export const siteAdapters: readonly SiteAdapter[] = [youtubeSelectors, redditSelectors].map(
  (adapterData) => validateSiteAdapter(adapterData),
);

/** Returns the adapter for a page's host name, or undefined when the generic fallback applies. */
export function adapterForHostname(hostname: string): SiteAdapter | undefined {
  return siteAdapters.find((adapter) => adapter.hostnames.includes(hostname));
}

/**
 * Returns the stylesheet that hides an adapter's cards until the content script marks them: a
 * card with no mark, and no marked card or stopped page above it, is hidden from its first style
 * computation (ARCH-01), before any script runs. The hiding is an animation that ends by itself,
 * so a card shows after four seconds even on a page where the content script never ran (GP-20).
 */
export function hiddenUntilScannedStylesheet(adapter: SiteAdapter): string {
  const exemptions =
    ":not(.sg-clear, .sg-blur, .sg-revealed):not(:is(.sg-clear, .sg-blur, .sg-revealed, .sg-off) *)";
  const rules = adapter.containerSelectors.map(
    (selector) =>
      `${selector}${exemptions} {\n  animation: sg-hide-until-read 4s step-end !important;\n}`,
  );
  return `/* Generated from src/adapters/${adapter.siteName}/selectors.json by scripts/build_extension.ts. */\n@keyframes sg-hide-until-read {\n  from,\n  to {\n    visibility: hidden;\n  }\n}\n${rules.join("\n")}\n`;
}
