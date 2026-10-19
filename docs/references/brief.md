---
type: Brief
title: "Spoiler Guard: the product brief"
description: The owner's brief for the spoiler-blocking Chrome extension (personas, use cases, deterministic architecture, metrics, guardrails, evals, list-building, roadmap) and the decisions made with the owner on 2026-10-18; the input to the kickoff skill.
tags: [brief, product]
status: draft
generated: { by: claude-app/claude-opus-5-5, at: 2026-10-19T02:32:08Z }
sources:
  - id: plan-doc
    resource: https://claude.ai/code/artifact/8f4292a2-0f4c-4886-b6b3-f9a609fc146a
    title: "Spoiler Shield — Chrome Extension Plan (the owner's Claude Doc, private)"
  - id: spoiler-slayer
    resource: https://github.com/brettp/spoiler-slayer
    title: Spoiler Slayer, the closest existing extension
  - id: tvmaze
    resource: https://freeapihub.com/apis/tvmaze-api
    title: TVmaze public API, keyless
  - id: fielder-doc
    resource: https://www.nbcnewyork.com/entertainment/nathan-fielder-elizabeth-holmes-doc-you-can-see-everything-lands-in-nyc/6554481/
    title: "You Can See Everything premieres (NBC New York)"
---

# Spoiler Guard: the product brief

This is the brief written with the owner in a Claude chat on 2026-10-18, copied here so that every
session works from the repository.[^plan-doc] "Spoiler Shield" in that document is the same product;
the name is taken in the Chrome Web Store, so **Spoiler Guard** is the working name until the owner
picks one.

## Decisions made with the owner (2026-10-18)

| Decision | Choice |
|---|---|
| AI | No AI or LLM API calls in the product. An opt-in "Smart mode" with the user's own key is parked: build it only if the false-negative evals show a real gap. An LLM may draft pack terms offline, at build time, reviewed by a person before merge. |
| Other APIs | Allowed when free and keyless (TVmaze, Wikipedia, Wikidata, Fandom's MediaWiki API). The extension makes no network call while browsing; one daily download of static JSON. |
| Repository | A new GitHub repository the owner creates; the agent pushes only when told to. |
| Process | The kit's full gate ladder: kickoff, audit, personas, architecture, key metrics, evals, then the tracer bullet. |
| Tracer bullet | The Game of Thrones pack: type "GoT" in the popup, matching text blurs on any page, click to reveal, with a unit test and one golden-page eval. |
| Name | "Spoiler Guard" as a placeholder; renamed before publishing. |

## Verdict and gap

Feasible, fully deterministic, no paid or AI API. At least eight keyword blur extensions exist
(Spoiler Slayer[^spoiler-slayer], Hide Spoilers, Anti Spoiler, Spoiler Shield, No More Spoil,
SpoilerBlocker, No YouTube Spoilers, GTA 6 Spoiler Blocker); all are manual keyword lists and most
have dozens to about 150 users. None expands one entry into an alias set ("GoT" → Westeros,
Daenerys, Red Wedding…) or suggests what to block from what is trending (for example Nathan
Fielder's *You Can See Everything*, A24, October 2026[^fielder-doc]). A 2015 Star Wars blocker
showed the two failures to design against: a visible flash before the blur, and over-blocking.

**Differentiation:** curated alias packs, trending suggestions, zero-flash blurring, and later
episode-aware scoping.

## Principles

- Blur before paint.
- Over-block, then let the user reveal; never under-block silently.
- Deterministic and explainable: every blur names the term that triggered it.
- Local-first: matching on the device; the only network call is the daily pack download.

## Personas

| Persona | Job to be done | Win condition |
|---|---|---|
| Maya, the Delayed Watcher (primary) | Browse Reddit, X and YouTube normally while 2–5 days behind on a show | Unspoiled when she watches |
| Dev, the Theater-Goer | Avoid reviews and twists for a film not yet seen | Nudged to block it the week it trends |
| Priya, the Binger / Book Reader | Avoid years-old spoilers in memes and wiki snippets | Finishes the series unspoiled |
| Sam, the Sports Time-Shifter | Hide scores until he watches the recording (v2) | Watches the game "live" later |
| Lena, the Reluctant Installer | Protection without surveillance | Can verify nothing leaves the browser |

The first release serves Maya and Dev.

## Use cases

| Id | Use case | Release |
|---|---|---|
| UC1 | Type "GoT"; it resolves to Game of Thrones and its pack; the popup shows the term count | First |
| UC2 | "Trending now — block?" suggestions; one tap adds the pack | First |
| UC3 | Spoilers blurred before the page paints | First |
| UC4 | Hover shows the term and pack that triggered a blur; click reveals that element | First |
| UC5 | "Not a spoiler" adds a local allow-rule; never sent anywhere | First |
| UC6 | YouTube cards: the whole card and thumbnail blur when its title or channel matches | First |
| UC7 | Blocks expire ("until Sunday", "until I mark watched") | v1.1 |
| UC8 | A plain privacy page; zero network calls while browsing | First |
| UC9 | Custom terms; packs exported and imported as files | v1.1 |
| UC10 | Scores hidden for a team until the game is marked watched | v2 |

These ids are the brief's; `define-personas` defines the project's own (`UC-01`…) in `docs/USERS.md`.

## Architecture (deterministic)

1. **Packs**, one versioned JSON file per title: `triggers` (title, abbreviations, hashtags),
   `strong` terms that blur alone, `weak` terms that blur only with a strong term or trigger in the
   same container, `require_context_for` ambiguous triggers ("got"), `exclude_phrases` ("got it").
2. **Matcher:** normalize (lowercase, NFKD diacritics, whitespace, quotes and dashes); one
   Aho-Corasick automaton over every active term; word boundaries and excludes; a per-container
   score; scan text and `alt`, `title`, `aria-label`, link slugs.
3. **Zero flash:** content script at `document_start` hides known feed containers until scanned
   (capped at about 150 ms); a `MutationObserver` scans new nodes before the next paint; site
   adapters (YouTube card, Reddit post, X post, Google result) with a generic nearest-block
   fallback; blur by CSS class, never by removing nodes.
4. **Trending without AI:** a daily GitHub Action reads keyless sources (TVmaze
   schedules[^tvmaze], Wikipedia top pageviews filtered to film and TV), ranks by a fixed formula
   (pageview spike × recency decay, ties alphabetical), builds packs (curated, else generated from
   cast, characters and episode titles), publishes `trending.json` and packs with a content hash.
5. **Learning without AI:** "not a spoiler" makes a local allow-rule (term + domain or container).

## How packs are built

- Packs need the high-signal terms, not every term: the top 150–300 entities by prominence.
- Layers: (A) structured data (Wikidata cast, characters, places; TVmaze cast and episode titles),
  nightly, no review; (B) Fandom wiki categories ranked by inbound links, capped at 300 terms;
  (C) an optional LLM draft at build time, frozen and reviewed; (D) community additions, reviewed;
  (E) personal additions, local only.
- Unknown shows: the term list is hidden by default (it can spoil); terms are tagged with their
  first appearance; a strict mode blurs any page whose title or URL contains the trigger, plus its
  comments; each pack shows a quality badge (curated, auto, community-beta).
- Users add terms by selecting text → "Add to pack"; local edits always win.
- Curators: one-click suggestions, visible anonymous impact counts, credit, trust levels
  (contributor at 5 accepted terms, reviewer at 50 and 30 days, maintainer), release-week drives,
  packs in a public repository under CC BY-SA.
- Bad faith: a common-word linter (no top-10,000 English word as a strong term), a spoiler-phrase
  linter (at most 4 words; no "dies", "killed", "is the father", "turns out", "ending"), a slur
  filter, a blast-radius test on the negative corpus, two reviewers for a removal, trust gating
  and rate limits, a 7-day beta channel with automatic rollback, signed releases, and users can pin a
  version or choose "curated only".

## Metrics

**North star: Protected Watches per week**: a title marked watched and answered *No* to "Were you
spoiled before watching?"

| Supporting | Target |
|---|---|
| Unspoiled rate (protected ÷ all watched check-ins) | ≥ 90% |
| Activation (a block within 24 h of install) | ≥ 60% |
| Trending acceptance (tapped ÷ shown) | ≥ 15% |
| Pack coverage (blocks backed by a pack) | ≥ 80% |
| Week-4 retention | ≥ 35% |

| Guardrail | Threshold |
|---|---|
| False-positive reveal rate | ≤ 10% |
| Flash rate | 0% on adapter sites, ≤ 1% generic |
| Added main-thread time per load, p95 | ≤ 30 ms |
| Scanner long tasks over 50 ms | 0 per 100 scroll events |
| Heap with 20 packs | ≤ 30 MB |
| Uninstalls within 7 days | ≤ 20% |
| Breakage reports | ≤ 2 per 1,000 weekly users |
| Network calls while browsing | exactly 0 |

All measured on the device; reporting is opt-in aggregate counts, never URLs or text. These targets
are the brief's goals, not measurements.

## Product guardrails

- Privacy: no page text, URL or history leaves the device; no remote code (packs are data checked
  against a schema); telemetry off by default.
- Safety: never delete or rewrite content; never blur inputs or text being typed; fail open; banking,
  email compose and document editors allow-listed.
- Performance: scan work in slices under 8 ms; viewport-only mode past 50,000 text nodes.
- Content: generated packs use only structured cast and character data, never plot text; the
  trending list shows titles and a neutral genre tag.
- Permissions: `<all_urls>` explained in plain words, with a sites-only mode.

## Evals (deterministic tests in CI)

| Suite | Pass bar |
|---|---|
| Matcher unit tests ("I got lunch" → no match; "#GoT finale" → GoT) | 100% |
| Golden page corpus, 300 labelled snapshots | recall ≥ 98%, precision ≥ 90% |
| Negative corpus, 200 innocent pages | ≤ 5% of containers blurred |
| Flash test (frame capture) | 0 flashes on adapter sites |
| Infinite scroll, 500 items | all blurred before the viewport |
| Performance, 20 heavy pages, 20 packs | p95 ≤ 30 ms, ≤ 30 MB |
| Pack quality | curated ≥ 95% of a checklist, auto ≥ 70% |
| Trending pipeline on frozen fixtures | byte-identical output; ≥ 5 fresh titles live |
| Adapter canaries, nightly | alert on any failure |
| Privacy: requests during the corpus run | none but the daily pack fetch |
| Pack linters vs 200 malicious submissions | 100% rejected or flagged |
| Hidden list | no term shown without the reveal confirmation |

Worked example, *You Can See Everything*: "Nathan Fielder's Holmes doc ending explained" → blur;
"Theranos investors settle lawsuit" → visible (weak term alone); "You Can See Everything — review"
video card → blur card and thumbnail; "Sherlock Holmes returns to the stage" → visible.

## Roadmap

1. Matcher, generic blur, unit tests, 5 packs.
2. Site adapters, zero-flash work, golden and negative corpora.
3. Trending Action, generated packs, popup, privacy page, store listing.
4. v1.1: expiring blocks, pack sharing, Firefox.
5. v2: sports scores, episode-aware scoping, reviewed community packs.

Risks: site redesigns (canaries, selectors shipped as data), text burned into images (blur the whole
card; a stated limit), spoilers that never name the show (weak terms, strict mode), over-blocking
(tiers, allow-rules, the guardrail), trending sources changing (cache, several sources, bundled
fallback), a crowded category (lead with packs and trending; open source).

[^plan-doc]: "Spoiler Shield — Chrome Extension Plan (the owner's Claude Doc, private)"
[^spoiler-slayer]: Spoiler Slayer, the closest existing extension
[^tvmaze]: TVmaze public API, keyless
[^fielder-doc]: "You Can See Everything premieres (NBC New York)"
