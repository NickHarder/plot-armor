---
type: Audit Area
title: "Audit, performance: page sizes, mutation rates, card timing and matching cost"
description: The size and churn of the pages the content script must scan, when YouTube's cards arrive relative to first paint, and what matching 6,000 terms costs, measured before any matcher exists.
tags: [audit, performance]
status: stable
generated: { by: claude-code/claude-opus-5-5, at: 2026-10-19T03:25:36Z }
sources:
  - id: site-probe
    resource: probes/site_dom_probe.ts
    title: The site DOM probe
  - id: matcher-probe
    resource: probes/matcher_cost_probe.ts
    title: The matcher cost probe
  - id: brief
    resource: /references/brief.md
    title: "Spoiler Guard: the product brief"
verified:
  - { by: human:nickharder, at: 2026-10-19T13:31:07Z }
approved_sha256: eda8d24c4b6efb43df495eca28b0423b7d5c7dd1c84ce421bfc1ade5872719fc
---

# What this area covers

The product's latency is the content script's: nothing is fetched while browsing. What bounds it is
how much text a page holds, how fast the page adds more, when the containers arrive, and what one
scan costs. The brief's guardrails are an added main-thread time of at most 30 ms at p95 per load, no
scanner long task over 50 ms, scan slices under 8 ms, and viewport-only mode past 50,000 text
nodes.[^brief] The numbers below come from the site probe[^site-probe] (run of record
2026-10-19T03:15:36Z, logged out, 1366 × 900 viewport) and the matcher probe[^matcher-probe], on a
4-core Intel Xeon at 2.10 GHz. They are this machine's, not a user's laptop.

# Findings

### [PERF-01] The pages are small for a scanner: at most about 5,700 elements and 30,155 characters of visible text
- **Severity:** info
- **Location:** YouTube search, Reddit subreddit and X profile pages, as in [the architecture area](/audit/architecture.md)
- **Reproduction:** `NODE_PATH=$(npm root -g) node docs/audit/probes/site_dom_probe.ts`. Output, `censusBeforeScroll` (script and style text excluded): YouTube search 5,690 elements, 454 text nodes, 11,790 characters; Reddit 3,225 elements, 774 text nodes, 30,155 characters (3,507 of them in shadow roots); X profile 1,143 elements, 105 text nodes, 1,268 characters.
- **Impact on the project:** the brief's viewport-only threshold of 50,000 text nodes is two orders of magnitude above what these pages hold after first load. Viewport-only mode guards a case these sites do not produce at load; a very long scroll session is the only way to approach it.
- **Mitigation:** viewport-only mode stays third in the cut order and is not built until the performance eval shows a page near the threshold.

### [PERF-02] YouTube adds about 140 to 170 elements for each screen scrolled
- **Severity:** medium
- **Location:** `https://www.youtube.com/results?search_query=game+of+thrones`
- **Reproduction:** `NODE_PATH=$(npm root -g) node docs/audit/probes/site_dom_probe.ts youtube-search`. Output: `elementsAddedOverTenScrolls` was 1,401 (03:15:36Z), 1,700 (03:12:23Z) and 1,658 (03:23:42Z) for ten wheel steps of 1,200 px; `ytd-video-renderer` went from 16 to 30. Reddit added 48 elements over the same ten steps, and its post count fell from 27 to 25, so posts leave the DOM as the page scrolls.
- **Impact on the project:** the scanner sees a burst of 100+ elements per scroll step on YouTube. Re-scanning the page on each mutation, or scanning nodes one by one with a pass over all terms, would turn each burst into a long task. Reddit removing posts means a post can come back as a new node, unblurred, and must be scanned again.
- **Mitigation:** the architecture scans only added subtrees, batched per observer callback and sliced to 8 ms, keeps no state on DOM nodes that a re-insertion would lose, and the infinite-scroll eval (500 items) runs on a YouTube-shaped page.

### [PERF-03] YouTube's result cards arrive 338 to 392 ms after first contentful paint, after a 150 ms start-of-page cap has expired
- **Severity:** high
- **Location:** `https://www.youtube.com/results?search_query=game+of+thrones`, first `ytd-video-renderer` inserted
- **Reproduction:** `NODE_PATH=$(npm root -g) node docs/audit/probes/site_dom_probe.ts youtube-search`. Output: `firstContentfulPaintMilliseconds` and `firstContainerInsertedMilliseconds` were 1,876 and 2,254 (03:15:36Z), 1,876 and 2,268 (03:12:23Z), 1,796 and 2,134 (03:23:42Z). On Reddit the first `shreddit-post` arrived 3 ms after first contentful paint (608 and 611).
- **Impact on the project:** the brief's "hide known feed containers until scanned, capped at about 150 ms" from `document_start` cannot cover YouTube's cards: they do not exist until well after the page has painted. A timer started at page start that then shows everything would release the cards unscanned. With [ARCH-02](/audit/architecture.md), it means the guarantee on YouTube is the observer's alone.
- **Mitigation:** the architecture ties any hiding to the insertion of a container (hidden by CSS until its scan completes, with the cap counted from insertion), not to page start, and the flash test measures from the card's insertion.

### [PERF-04] One combined pattern matches 5,144 terms over 30,155 characters in 2.4 ms; one search per term takes 92 ms
- **Severity:** info
- **Location:** `docs/audit/probes/matcher_cost_probe.ts` (20 synthetic packs of 300 terms from a fixed seed, 5,144 distinct; a page of 30,155 characters, Reddit's measured size)
- **Reproduction:** `node docs/audit/probes/matcher_cost_probe.ts`. Output (Node v22.22.0): normalization median 0.385 ms, p95 0.771 ms; one combined regular expression with boundaries median 2.4 ms, p95 2.698 ms; `includes` once per term median 92.332 ms, p95 100.645 ms.
- **Impact on the project:** a single automaton over all active terms, as the brief's Aho-Corasick plan says, keeps a whole Reddit page inside one 8 ms slice on this processor; scanning term by term breaks the 50 ms long-task guardrail by itself. The synthetic terms share syllables, so they match far more often than real ones, and a user's laptop is slower than this server: the margin is unmeasured on real hardware.
- **Mitigation:** the matcher is one automaton (or one compiled pattern) per set of active packs, rebuilt only when packs change; the performance eval of Phase 8 measures it in Chromium on the 20 heavy pages.

[^site-probe]: The site DOM probe
[^matcher-probe]: The matcher cost probe
[^brief]: "Spoiler Guard: the product brief"
