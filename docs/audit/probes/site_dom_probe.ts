/**
 * Audit probe, not product code: what the pages of YouTube, Reddit, X and Google look like to a
 * content script, rendered logged out in Playwright's Chromium from this machine.
 *
 * For each page it counts the candidate post containers the plan's adapters would target, the
 * elements, text nodes, text characters and open shadow roots, when the first container was
 * inserted relative to first contentful paint, and how many nodes a scroll adds. It prints one JSON
 * report. Run from the repository's root:
 *
 *     NODE_PATH=$(npm root -g) node docs/audit/probes/site_dom_probe.ts [site-name ...]
 *
 * The sites change without notice: the report is evidence of the day it was run, which it records.
 * Findings in docs/audit/architecture.md and docs/audit/performance.md cite its output.
 */
import { createRequire } from "node:module";

/** The few Playwright calls this probe makes, typed here because the package is global, not a dependency. */
interface ProbeResponse {
  status(): number;
  url(): string;
}
interface ProbePage {
  goto(url: string, options: { waitUntil: string; timeout: number }): Promise<ProbeResponse | null>;
  waitForTimeout(milliseconds: number): Promise<void>;
  evaluate<Result>(pageFunction: string): Promise<Result>;
  addInitScript(script: { content: string }): Promise<void>;
  mouse: { wheel(deltaX: number, deltaY: number): Promise<void> };
  click(selector: string, options: { timeout: number }): Promise<void>;
  url(): string;
  title(): Promise<string>;
  close(): Promise<void>;
}
interface ProbeBrowser {
  newContext(options: Record<string, unknown>): Promise<{ newPage(): Promise<ProbePage>; close(): Promise<void> }>;
  close(): Promise<void>;
}
interface PlaywrightModule {
  chromium: { launch(options: Record<string, unknown>): Promise<ProbeBrowser> };
}

/** One page to probe, with the selectors an adapter for it would start from. */
interface ProbeTarget {
  siteName: string;
  pageUrl: string;
  containerSelectors: string[];
  /** A link to click after the census, to see whether the site navigates without reloading. */
  navigationLinkSelector?: string;
}

const requireFromProbe = createRequire(import.meta.url);
const playwright: PlaywrightModule = requireFromProbe("playwright"); // global install, found through NODE_PATH

const probeTargets: ProbeTarget[] = [
  {
    siteName: "youtube-home",
    pageUrl: "https://www.youtube.com/",
    containerSelectors: ["ytd-rich-item-renderer", "yt-lockup-view-model", "ytd-video-renderer", "ytd-rich-grid-media"],
  },
  {
    siteName: "youtube-search",
    pageUrl: "https://www.youtube.com/results?search_query=game+of+thrones",
    containerSelectors: ["ytd-video-renderer", "yt-lockup-view-model", "ytd-rich-item-renderer", "ytd-shelf-renderer"],
    navigationLinkSelector: "ytd-video-renderer a#video-title",
  },
  {
    siteName: "youtube-watch",
    pageUrl: "https://www.youtube.com/watch?v=KPLWWIOCOOQ",
    containerSelectors: ["yt-lockup-view-model", "ytd-compact-video-renderer", "ytd-comment-thread-renderer", "ytd-rich-item-renderer"],
  },
  {
    siteName: "reddit-subreddit",
    pageUrl: "https://www.reddit.com/r/television/",
    containerSelectors: ["shreddit-post", "article", "faceplate-tracker"],
  },
  {
    siteName: "x-search",
    pageUrl: "https://x.com/search?q=got&f=live",
    containerSelectors: ['article[data-testid="tweet"]', '[data-testid="cellInnerDiv"]', "article"],
  },
  {
    siteName: "x-profile",
    pageUrl: "https://x.com/GameOfThrones",
    containerSelectors: ['article[data-testid="tweet"]', '[data-testid="cellInnerDiv"]', "article"],
  },
  {
    siteName: "google-search",
    pageUrl: "https://www.google.com/search?q=game+of+thrones+red+wedding&hl=en",
    containerSelectors: ["div.MjjYud", "div.g", "#rso > div", "#search a h3"],
  },
];

// Runs in the page's own world before any of its scripts: notes when the first candidate container
// is inserted and counts every element added, so the timing needs no extension.
const insertionTimingScript = `
window.__auditFirstContainerMilliseconds = null;
window.__auditAddedElementCount = 0;
window.__auditContainerSelector = null;
new MutationObserver((mutationRecords) => {
  for (const mutationRecord of mutationRecords) {
    for (const addedNode of mutationRecord.addedNodes) {
      if (addedNode.nodeType !== 1) continue;
      window.__auditAddedElementCount += 1;
      if (window.__auditFirstContainerMilliseconds === null && window.__auditContainerSelector !== null
          && (addedNode.matches(window.__auditContainerSelector) || addedNode.querySelector(window.__auditContainerSelector))) {
        window.__auditFirstContainerMilliseconds = performance.now();
      }
    }
  }
}).observe(document, { childList: true, subtree: true });
`;

/** The DOM census a content script would face on the page as it stands. */
function domCensusScript(containerSelectors: string[]): string {
  return `(() => {
    const containerCounts = {};
    for (const containerSelector of ${JSON.stringify(containerSelectors)}) {
      containerCounts[containerSelector] = document.querySelectorAll(containerSelector).length;
    }
    let textNodeCount = 0;
    let textCharacterCount = 0;
    let shadowTextCharacterCount = 0;
    const shadowTextHostCounts = {};
    const shadowTextSamples = [];
    let openShadowRootCount = 0;
    const pendingRoots = [document];
    while (pendingRoots.length > 0) {
      const currentRoot = pendingRoots.pop();
      const textWalker = document.createTreeWalker(currentRoot, NodeFilter.SHOW_TEXT);
      while (textWalker.nextNode()) {
        const parentTagName = textWalker.currentNode.parentNode && textWalker.currentNode.parentNode.nodeName;
        if (parentTagName === "SCRIPT" || parentTagName === "STYLE" || parentTagName === "NOSCRIPT") continue;
        const textValue = textWalker.currentNode.nodeValue || "";
        if (textValue.trim().length > 0) {
          textNodeCount += 1;
          textCharacterCount += textValue.length;
          if (currentRoot !== document) {
            shadowTextCharacterCount += textValue.length;
            const hostTagName = currentRoot.host.tagName.toLowerCase();
            shadowTextHostCounts[hostTagName] = (shadowTextHostCounts[hostTagName] || 0) + textValue.length;
            const trimmedSample = textValue.replace(/\\s+/g, " ").trim().slice(0, 60);
            if (shadowTextSamples.length < 15 && !shadowTextSamples.includes(trimmedSample)) shadowTextSamples.push(trimmedSample);
          }
        }
      }
      for (const element of currentRoot.querySelectorAll("*")) {
        if (element.shadowRoot) { openShadowRootCount += 1; pendingRoots.push(element.shadowRoot); }
      }
    }
    // The first container of the first selector that matched: what an adapter would read from it.
    let firstContainerAnatomy = null;
    for (const containerSelector of ${JSON.stringify(containerSelectors)}) {
      const firstContainer = document.querySelector(containerSelector);
      if (firstContainer === null) continue;
      const descendantTestIds = [...new Set([...firstContainer.querySelectorAll("[data-testid]")].map((element) => element.getAttribute("data-testid")))];
      firstContainerAnatomy = {
        matchedSelector: containerSelector,
        tagName: firstContainer.tagName.toLowerCase(),
        attributeNames: firstContainer.getAttributeNames(),
        titleLikeAttributes: Object.fromEntries(firstContainer.getAttributeNames().filter((attributeName) => /title|label|permalink|href/i.test(attributeName)).map((attributeName) => [attributeName, (firstContainer.getAttribute(attributeName) || "").slice(0, 120)])),
        lightDomTextLength: (firstContainer.textContent || "").replace(/\\s+/g, " ").trim().length,
        lightDomTextStart: (firstContainer.textContent || "").replace(/\\s+/g, " ").trim().slice(0, 160),
        renderedTextStart: (firstContainer.innerText || "").replace(/\\s+/g, " ").trim().slice(0, 160),
        hasOpenShadowRoot: firstContainer.shadowRoot !== null,
        shadowRootTextLength: firstContainer.shadowRoot === null ? 0 : (firstContainer.shadowRoot.textContent || "").replace(/\\s+/g, " ").trim().length,
        slotNames: [...new Set([...firstContainer.querySelectorAll("[slot]")].map((element) => element.getAttribute("slot")))].slice(0, 20),
        descendantTestIds: descendantTestIds.slice(0, 20),
        imageAltStart: [...firstContainer.querySelectorAll("img[alt]")].map((image) => image.alt.slice(0, 60)).filter((altText) => altText.length > 0).slice(0, 3),
      };
      break;
    }
    const paintEntry = performance.getEntriesByName("first-contentful-paint")[0];
    return {
      containerCounts,
      elementCount: document.querySelectorAll("*").length,
      textNodeCount,
      textCharacterCount,
      shadowTextCharacterCount,
      shadowTextHostCounts,
      shadowTextSamples,
      openShadowRootCount,
      firstContentfulPaintMilliseconds: paintEntry ? Math.round(paintEntry.startTime) : null,
      firstContainerInsertedMilliseconds: window.__auditFirstContainerMilliseconds === null ? null : Math.round(window.__auditFirstContainerMilliseconds),
      addedElementCountSoFar: window.__auditAddedElementCount,
      firstContainerAnatomy,
      bodyTextStart: (document.body ? document.body.innerText : "").replace(/\\s+/g, " ").slice(0, 160),
    };
  })()`;
}

// A real Chrome user agent: the default one says "HeadlessChrome", which sites treat differently.
const desktopChromeUserAgent =
  "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Safari/537.36";

const probeBrowser: ProbeBrowser = await playwright.chromium.launch({ headless: true, channel: "chromium" });
const probeResults: Record<string, unknown>[] = [];
// Site names given on the command line narrow the run, so one site can be probed again on its own.
const requestedSiteNames: string[] = process.argv.slice(2);
const selectedTargets: ProbeTarget[] = requestedSiteNames.length === 0
  ? probeTargets
  : probeTargets.filter((probeTarget) => requestedSiteNames.includes(probeTarget.siteName));
for (const probeTarget of selectedTargets) {
  const browserContext = await probeBrowser.newContext({ userAgent: desktopChromeUserAgent, locale: "en-US", viewport: { width: 1366, height: 900 } });
  const probePage: ProbePage = await browserContext.newPage();
  const firstSelector: string = probeTarget.containerSelectors[0];
  await probePage.addInitScript({ content: `${insertionTimingScript}\nwindow.__auditContainerSelector = ${JSON.stringify(firstSelector)};` });
  try {
    const navigationResponse = await probePage.goto(probeTarget.pageUrl, { waitUntil: "domcontentloaded", timeout: 45000 });
    await probePage.waitForTimeout(6000);
    const censusBeforeScroll = await probePage.evaluate<Record<string, unknown>>(domCensusScript(probeTarget.containerSelectors));
    const addedBeforeScroll = censusBeforeScroll.addedElementCountSoFar as number;
    const scrollStepCount = 10;
    for (let scrollStepIndex = 0; scrollStepIndex < scrollStepCount; scrollStepIndex += 1) {
      await probePage.mouse.wheel(0, 1200);
      await probePage.waitForTimeout(700);
    }
    const censusAfterScroll = await probePage.evaluate<Record<string, unknown>>(domCensusScript(probeTarget.containerSelectors));
    // A marker in the page's own world survives an in-site navigation and is lost on a reload.
    let inSiteNavigation: Record<string, unknown> | null = null;
    if (probeTarget.navigationLinkSelector !== undefined) {
      const urlBeforeClick: string = probePage.url();
      await probePage.evaluate<void>("window.__auditNavigationMarker = 'still here'");
      await probePage.click(probeTarget.navigationLinkSelector, { timeout: 10000 });
      await probePage.waitForTimeout(5000);
      inSiteNavigation = {
        urlBeforeClick,
        urlAfterClick: probePage.url(),
        markerAfterClick: await probePage.evaluate<string | null>("window.__auditNavigationMarker ?? null"),
      };
    }
    probeResults.push({
      siteName: probeTarget.siteName,
      requestedUrl: probeTarget.pageUrl,
      inSiteNavigation,
      finalUrl: probePage.url(),
      httpStatus: navigationResponse === null ? null : navigationResponse.status(),
      pageTitle: await probePage.title(),
      censusBeforeScroll,
      elementsAddedOverTenScrolls: (censusAfterScroll.addedElementCountSoFar as number) - addedBeforeScroll,
      containerCountsAfterScroll: censusAfterScroll.containerCounts,
    });
  } catch (probeError) {
    probeResults.push({ siteName: probeTarget.siteName, requestedUrl: probeTarget.pageUrl, error: String(probeError) });
  }
  await browserContext.close();
}
await probeBrowser.close();
console.log(JSON.stringify({ probedAt: new Date().toISOString(), probeResults }, null, 2));
