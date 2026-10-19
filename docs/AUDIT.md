---
type: Audit
title: "Audit: what Spoiler Guard builds on, before any product code"
description: The hard-gate audit of the platform, sites, data sources and competitors Spoiler Guard depends on (Manifest V3 in Chromium 141, the pages of YouTube, Reddit, X and Google, TVmaze, Wikipedia pageviews, Wikidata, Fandom, and 46 store competitors), with every finding reproduced and the decision it forces on the plan.
tags: [audit, gate]
status: stable
generated: { by: claude-code/claude-opus-5-5, at: 2026-10-19T20:30:00Z }
sources:
  - id: brief
    resource: /references/brief.md
    title: "Spoiler Guard: the product brief"
  - id: plan
    resource: /PLAN.md
    title: "Plan: Spoiler Guard, from the gate ladder to the first release"
  - id: method
    resource: /METHOD.md
    title: "Method: gated, skill-driven delivery"
verified:
  - { by: human:nickharder, at: 2026-10-19T13:31:06Z }
approved_sha256: 8938e3a22e3482718d4994da7f01693d12eebd705a91dc71e23ab836f8219755
---

# Summary

Spoiler Guard has no code yet, so this audit tested what it will stand on: Chromium 141's Manifest V3
platform, the logged-out pages of YouTube, Reddit, X and Google, the four keyless data sources, and
46 competing store listings. Most findings confirm the plan; these change it.

**The core mechanism holds.** At `document_start` only the root element exists, manifest CSS applies
from the first style computation, and a `MutationObserver` blurred a streamed spoiler while the page
was still parsing (ARCH-01). Matching is cheap when it is one automaton: one combined pattern found
5,144 terms in a page of 30,155 characters in 2.4 ms, against 92 ms for one search per term
(PERF-04). The pages are small, far below the brief's threshold for viewport-only mode (PERF-01).

**Zero flash on YouTube cannot rest on start-of-page hiding.** YouTube navigates without reloading
(ARCH-02), and its result cards arrive 338 to 392 ms after first paint (PERF-03), after the brief's
150 ms cap would have expired. The guarantee has to come from the observer, per inserted container,
on every page of a tab.

**The brief's gap is half wrong.** Spoilerproof already expands a chosen title into its spoiler
terms, for over 2,000 titles, through its own server, which receives each user's id and watch list
(CPT-01). What none of the competitors read here offers together is offline packs with no account,
trending suggestions and blur before paint: 24 of the 46 start their scripts only after the page is
parsed (CPT-03). The placeholder name is taken twice (CPT-04).

**The sites resist automation.** Google served a CAPTCHA, YouTube a 429 and Reddit a block page to
this cloud machine, some of the time (ARCH-05), and X shows no posts in its logged-in markup without
an account (ARCH-04). The nightly canaries and golden pages cannot come from CI as planned: the
owner's machine or recorded fixtures must supply them, and the owner decides whether the X adapter
is in the first release.

**The data sources are usable with care.** Wikipedia's pageviews are published three to four days
late (DQ-01), so "nudged the week it trends" means the week after. TVmaze has no films (DQ-05), so
Dev's titles come from Wikipedia and Wikidata, identified by Wikidata id, not by name. Wikidata's
query service refused most queries from this machine, for 1,000 seconds at a time (DQ-03): the
pipeline must cache and fall back. Character names are full of common words, "snow", "grey",
"worm", "king" (DQ-06), so a single token is never a strong term, and the common-word linter is
needed with the first curated pack, in Phase 2, not Phase 7.

**Privacy has two traps.** A page's scripts can read any attribute the content script writes,
including the matched term (SEC-01), and the daily download's hash travels beside the file, so packs
must be signed (SEC-02). The store requires a privacy policy even though nothing leaves the device
(CMP-01), and every-site access shows the strongest install warning, while optional access shows
none (CMP-02).

# How this changes the plan

| Finding | The decision it forces | Where |
|---|---|---|
| [ARCH-02](audit/architecture.md), [PERF-03](audit/performance.md): YouTube does not reload, and its cards arrive after first paint | Blur before paint is guaranteed by the observer, per inserted container, on every page of a tab; any hiding is timed from a container's insertion, not from page start; the flash test captures frames after an in-site navigation | The architecture's zero-flash design; Phase 3 |
| [CPT-01](audit/competitors.md): a competitor already expands titles into terms | The differentiation is restated: offline packs with no account or server, trending suggestions, zero flash; no "the only one" claim in `docs/USERS.md` or the listing | The personas; Phase 9 |
| [ARCH-05](audit/architecture.md), [ARCH-04](audit/architecture.md): the sites refuse a cloud machine, and X needs an account | Canaries run on the owner's machine or against recorded fixtures, and classify a page as blocked, login wall or expected before judging selectors; golden pages are hand-written or recorded by the owner; the X adapter waits on the owner's decision | The architecture; Phase 4 |
| [SEC-01](audit/security.md): the page reads what the content script writes | No term, pack or score in any attribute or text node; the hover is drawn in a closed shadow root; the golden-page eval asserts it | The architecture; Phase 1 (the tracer bullet's blur), Phase 5 (the hover) |
| [DQ-06](audit/data-quality.md): character names are common words | A strong term is a full name, never a single common token; the common-word linter moves from Phase 7 to Phase 2, before the five curated packs | Phases 2 and 7 |
| [DQ-01](audit/data-quality.md): pageviews arrive three to four days late | The trending formula and Dev's promise allow for the lag; TV titles also rank from TVmaze's same-day schedule | The personas and key metrics; Phase 6 |
| [DQ-05](audit/data-quality.md), [DQ-03](audit/data-quality.md): TVmaze has no films, and Wikidata refuses bursts | A title's identity is its Wikidata id; the pipeline caches every response, makes few queries, honours `Retry-After`, and publishes the last good file when a source refuses | The architecture's trending pipeline; Phases 6 and 7 |
| [SEC-02](audit/security.md): a hash beside the file proves nothing | Packs are signed in CI and checked on the device with a bundled public key, then schema-checked and linted; a failed pack keeps the last good one | The architecture; Phase 6 |
| [CMP-02](audit/compliance.md): every-site access, and the trap of adding a required site later | The architecture defends every-site content scripts against a narrow default with optional access; sites added later are optional permissions, never required | The architecture; Phase 8 |
| [SEC-03](audit/security.md), [CMP-03](audit/compliance.md), [CMP-04](audit/compliance.md): HTML in sources, CC BY-SA, Wikimedia's rules | The pipeline keeps names, ids, dates and a genre only, strips markup, credits TVmaze and Fandom, publishes packs CC BY-SA, and identifies itself with a contact URL | Phases 6 and 7 |
| [DQ-02](audit/data-quality.md), [DQ-04](audit/data-quality.md), [DQ-08](audit/data-quality.md): non-articles in the top list, missing genres, placeholder episode names, episode-split Fandom titles | The pipeline drops non-article namespaces, shows a genre only when one is known, drops placeholder names, pages through whole categories and strips parentheses | Phases 6 and 7 |
| [CMP-01](audit/compliance.md), [CMP-05](audit/compliance.md): a privacy policy is required, and allow-rules hold domains | The privacy page is a condition of the listing and lists the allow-rules it stores; the popup shows and deletes them | Phases 5, 8 and 9 |
| [ARCH-07](audit/architecture.md), [PERF-02](audit/performance.md): ASCII boundaries, bursts of nodes | The matcher uses Unicode letter classes for boundaries; the scanner works on added subtrees in 8 ms slices and keeps no state on nodes | Phase 2; Phases 3 and 4 |
| [PERF-01](audit/performance.md), [PERF-04](audit/performance.md), [ARCH-01](audit/architecture.md), [ARCH-03](audit/architecture.md), [ARCH-06](audit/architecture.md), [ARCH-08](audit/architecture.md) | Nothing changes: they confirm the plan's mechanism, its one-automaton matcher, Reddit's attribute as an integration point, YouTube selectors as data, and that viewport-only mode stays third in the cut order | — |
| [CPT-02](audit/competitors.md), [CPT-03](audit/competitors.md), [CPT-04](audit/competitors.md), [CMP-06](audit/compliance.md), [SEC-04](audit/security.md), [DQ-07](audit/data-quality.md) | Nothing changes in the build; they confirm the rename is needed, that no-network and zero-flash are claims worth proving, that no data reaches a model provider, and that Wikidata holds a first pack's worth of names for a major show | — |

# How the audit was run

There is no codebase, so, as [the plan's gate table](/PLAN.md) says, the audit covers what the
extension builds on.[^plan] Every finding was run on 2026-10-19 from this cloud machine, in
Playwright 1.56.1's Chromium 141 (already installed; nothing was installed for the audit), Node
v22.22.0 and Python 3.13, and its reproduction is a command anyone can run again from the
repository's root. The probes are audit tooling, not product code, and live beside the findings:

| Probe | What it measures | Findings |
|---|---|---|
| [data_profile.py](audit/data_profile.py) | The keyless sources: null rates, duplicates, implausible values, date sanity, publishing lag, refusals | DQ, SEC-03, CMP-03 |
| [mv3_document_start_probe.ts](audit/probes/mv3_document_start_probe.ts) | A test extension at `document_start` on a page that streams a spoiler | ARCH-01, ARCH-08, SEC-01 |
| [site_dom_probe.ts](audit/probes/site_dom_probe.ts) | The four sites' containers, sizes, timing, scroll churn and navigation | ARCH, PERF-01 to PERF-03 |
| [matcher_cost_probe.ts](audit/probes/matcher_cost_probe.ts) | Matching 6,000 seeded terms over a page of measured size | PERF-04 |
| PERF-05 | high | With 20 packs, the scanner adds 71 to 206 ms per heavy page; p95 186 ms against 30 ms (Phase 8), 105 ms after the redesign, 88 to 98 ms after three further cuts (Phase 10) | PF-01 to the owner: a further design change or a restated bar |
| [permission_warning_probe.ts](audit/probes/permission_warning_probe.ts) | Chromium's own install warnings for each permission choice | CMP-02 |
| [competitor_probe.py](audit/probes/competitor_probe.py) | Every listing found by nine store searches, and its published package | CPT, CMP-06 |

The skill asks for one sub-agent per area. This run had no tool to start sub-agents, so the six
areas were probed one after another in a single context, each from its own probe list below, and
each area's file was written only from output read back from its probes.

## The areas, and the probes set for each

The five default areas apply, read for an extension with no server; one is added, because the plan
asks the audit to cover the competitors.

| Area | Probes, as things to confirm | File |
|---|---|---|
| Security (`SEC`) | Whether the page can see what the content script writes; how the daily download can be tampered with; what markup the sources send; whether the repository holds a secret | [security](audit/security.md) |
| Performance (`PERF`) | How large the sites' pages are; how many nodes a scroll adds; when the containers arrive relative to paint; what matching costs at 20 packs of 300 terms | [performance](audit/performance.md) |
| Architecture (`ARCH`) | What exists at `document_start`; whether an observer blurs before paint; how each site's posts are marked up; whether YouTube reloads on navigation; whether the sites serve a logged-out cloud browser; the storage quota | [architecture](audit/architecture.md) |
| Data quality (`DQ`) | Each source's null rates, duplicates, implausible values and date sanity; how late the pageviews are; how much of the top list is film or TV; whether Wikidata and Fandom hold what packs need; how many character names are common words | [data quality](audit/data-quality.md) |
| Compliance (`CMP`) | What the store requires of an extension that reads every page; the install warnings; the sources' licences and rate rules; what is stored and for how long; whether any data reaches a model provider | [compliance](audit/compliance.md) |
| Competitors (`CPT`) | Whether the brief's gap holds; how many competitors and how large; when their scripts run and where their data goes; whether the name is free | [competitors](audit/competitors.md) |

# Security

Full findings: [the security area](audit/security.md).

| Id | Severity | Finding | Response |
|---|---|---|---|
| SEC-01 | medium | A page's scripts read every class and attribute the content script writes, including the matched term | No term in the DOM; state in a `WeakMap`; hover in a closed shadow root; eval asserts it |
| SEC-02 | medium | The daily file and its hash share one origin; a pushed or upstream-poisoned pack can blur everything or nothing | Signed packs, checked and linted on the device; keep the last good pack |
| SEC-03 | medium | TVmaze sends HTML in summaries (100% of broadcast show summaries), and summaries are plot text | Ship names, ids, dates and genre only; `textContent` only; schema rejects markup |
| SEC-04 | info | No code and no secret yet; the secret scan runs on every push | The publishing workflow's key is an Actions secret |

# Performance

Full findings: [the performance area](audit/performance.md).

| Id | Severity | Finding | Response |
|---|---|---|---|
| PERF-01 | info | Pages hold at most about 5,700 elements and 30,155 characters of visible text | Viewport-only mode stays third in the cut order |
| PERF-02 | medium | YouTube adds 1,401 to 1,700 elements over ten scroll steps; Reddit drops posts as it scrolls | Scan added subtrees in 8 ms slices; keep no state on nodes |
| PERF-03 | high | YouTube's cards arrive 338 to 392 ms after first paint, after a 150 ms page-start cap | Time any hiding from a container's insertion |
| PERF-04 | info | One combined pattern: 2.4 ms for 5,144 terms over 30,155 characters; one search per term: 92 ms | One automaton, rebuilt only when packs change |

# Architecture

Full findings: [the architecture area](audit/architecture.md).

| Id | Severity | Finding | Response |
|---|---|---|---|
| ARCH-01 | info | At `document_start` only `<html>` exists; manifest CSS and an observer act before the parser finishes | Build on it; the frame-capture flash test is the proof |
| ARCH-02 | high | YouTube navigates without reloading: a `document_start` script runs once per tab | The observer is the guarantee on every page |
| ARCH-03 | low | Reddit's `shreddit-post` carries `post-title`; post text is in the light DOM despite 1,031 shadow roots | Read the attribute and slots; the canary checks both |
| ARCH-04 | high | X logged out: search needs a login, profiles have no post markup | Owner-recorded fixtures, or defer the X adapter: the owner's call |
| ARCH-05 | high | Google, YouTube and Reddit refuse a cloud machine some of the time | Canaries off CI or on fixtures, classifying blocked pages first |
| ARCH-06 | low | YouTube's card element varies by page; the logged-out home has no feed | Card selectors as data; one golden page per card type |
| ARCH-07 | low | `\b` is an ASCII boundary, even with the `u` flag | Unicode letter classes for boundaries |
| ARCH-08 | info | `chrome.storage.local` holds 10,485,760 bytes | No `unlimitedStorage` |

# Data quality

Full findings: [the data quality area](audit/data-quality.md); the profile script:
[data_profile.py](audit/data_profile.py).

| Id | Severity | Finding | Response |
|---|---|---|---|
| DQ-01 | high | The latest pageviews day on 2026-10-19 was 2026-10-15 | State the lag; rank TV from TVmaze's same-day schedule too |
| DQ-02 | medium | 25 and 28 of 100 top titles were film or TV; 3 of the top ten are not articles | Drop non-articles; classify by Wikidata id, cached |
| DQ-03 | high | Wikidata's query service refused 4 to 5 queries a run with `Retry-After: 1000`; its Linked Data pages served 84 of 84 | Read Linked Data pages, cache by id, fall back to the last good file |
| DQ-04 | medium | TVmaze's keys and dates are clean; genres are missing on 56.6% (broadcast) and placeholder episode names fill 48.6% (web) | Genre only when known; drop placeholder names |
| DQ-05 | high | TVmaze has no films; "Oppenheimer" finds a 1980 series | Every title identified by its Wikidata id |
| DQ-06 | high | 15 of 71 words in TVmaze's names and 12 of 122 in Wikidata's are common English words | Full names only as strong terms; common-word linter from Phase 2 |
| DQ-07 | info | Wikidata: alias "GOT", 133 cast members, 83 characters, none missing an English label | The pack quality eval and badge measure thinner shows |
| DQ-08 | low | Fandom's category has 594 members; 8.2% of a page are split by episode | Page through, strip parentheses, lint generic roles |
| DQ-09 | high | 8 of 20 frozen trending titles get a pack: every show, 3 of 15 films (Phase 7) | Offer only titles with a pack; Wikipedia's cast lists as a film cast source, 16 of 20 (Phase 10) |

# Compliance

Full findings: [the compliance area](audit/compliance.md).

| Id | Severity | Finding | Response |
|---|---|---|---|
| CMP-01 | high | The store requires disclosure and a privacy policy even for data processed only on the device | The privacy page is a condition of the listing |
| CMP-02 | medium | Every-site access warns "Read and change all your data on all websites"; optional access warns nothing; a required site added later disables the extension | Defend the choice in the architecture; later sites are optional |
| CMP-03 | medium | TVmaze and Fandom data are CC BY-SA | Credit both in the product; packs and `trending.json` under CC BY-SA |
| CMP-04 | medium | Wikimedia asks for an identifying User-Agent, three or fewer concurrent requests and `Retry-After`; its limits are "subject to experimentation and change" | The pipeline identifies itself, runs sequentially and caches |
| CMP-05 | low | Allow-rules store domains the user visited, with no retention limit | Show and delete them in the popup; state them on the privacy page |
| CMP-06 | info | No data reaches a model provider; three competitors send page text to one | The privacy eval proves it on every push |

# Competitors

Full findings: [the competitors area](audit/competitors.md).

| Id | Severity | Finding | Response |
|---|---|---|---|
| CPT-01 | high | Spoilerproof already expands a title into terms for over 2,000 titles, through a server that receives each user's id and watch list | Restate the differentiation: offline, no account, trending, zero flash |
| CPT-02 | medium | 46 listings; four at 1,000 users or more (one at 50,000); 39 under 300 | Lead with what a manual tool cannot do |
| CPT-03 | medium | 24 of 46 start only after parsing; three call a model; one says it collects analytics | Prove no-network and zero flash, and say so in the listing |
| CPT-04 | low | "SpoilerGuard" and "Fandom Spoiler Guard" exist; Spoiler Slayer could not be read | The rename is required; the owner checks Spoiler Slayer |

# Test-data defense

The project tests on made data, not on copies of the sites: the plan's golden pages are
hand-written snapshots with no copied site content, the negative corpus is innocent pages, and the
matcher probe here uses seeded synthetic terms.[^plan]

| Question | Answer |
|---|---|
| Why it is safe | No page holds a real post, a person's name from a feed, or anything a site published: nothing personal or copyrighted enters the repository, and the privacy eval can log every request without logging anyone's data. |
| How it is reproduced | Golden and negative pages are committed files; the matcher probe's input comes from the seed `20261019` (mulberry32) in [matcher_cost_probe.ts](audit/probes/matcher_cost_probe.ts); the data profile and the site probe record the time of their run, because their sources move daily. |
| Which of its flaws become product failure modes | A hand-written page is only as true as the markup it imitates: when a site changes ([ARCH-05](audit/architecture.md), [ARCH-06](audit/architecture.md)), the golden pages stay green while the product breaks; the canaries exist for this, and must tell a block from a break. Synthetic terms share syllables and match far more often than real ones, so they overstate matching work ([PERF-04](audit/performance.md)) and understate how often a real term is a common word ([DQ-06](audit/data-quality.md)). Pages written by the people who wrote the matcher test the cases they thought of. |
| What it cannot show | A real flash on a live site (frame capture on a live page is the only proof); the logged-in X timeline ([ARCH-04](audit/architecture.md)); the cost on a user's slower laptop; and whether real users feel over-blocked, which only the false-positive reveal rate, measured on the device, can show. |

# What the audit could not reach

Each of these is named in a finding, with what the owner, or a later phase, must do.

| What | Why it was not reached | Who unblocks it |
|---|---|---|
| X's logged-in timeline | Search redirects to a login; logged-out profiles carry no post markup ([ARCH-04](audit/architecture.md)) | The owner: record fixtures from a logged-in session, or defer the X adapter |
| Google's results page | Served a CAPTCHA to this machine ([ARCH-05](audit/architecture.md)) | The owner's machine, in Phase 4; the adapter is first in the cut order |
| Spoiler Slayer's code | Its repository answered 403 to this session ([CPT-04](audit/competitors.md)) | The owner, or a session with access to `brettp/spoiler-slayer` |
| Wikidata's licence statement | Wikidata's action API refused this machine ([DQ-03](audit/data-quality.md)) | The architecture, from a run that is not refused |
| Whether GitHub's runners are refused as this machine was | Not run from a runner: nothing is pushed before the owner says so | Phase 6's first live run of the trending workflow |

[^brief]: "Spoiler Guard: the product brief"
[^plan]: "Plan: Spoiler Guard, from the gate ladder to the first release"
[^method]: "Method: gated, skill-driven delivery"
