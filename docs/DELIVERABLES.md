---
type: Deliverables
title: "Deliverables: every requirement of the brief and where it is met"
description: Each requirement, guardrail and pass bar of the Spoiler Guard brief, with the phase of the plan that meets it, its status and how it will be proved.
tags: [plan, requirements]
status: draft
generated: { by: claude-code/claude-opus-5-5, at: 2026-10-19T20:30:00Z }
sources:
  - id: brief
    resource: /references/brief.md
    title: "Spoiler Guard: the product brief"
---

# What this is

Every requirement in [the brief](/references/brief.md), shortened to its own words, with the
phase of [the plan](/PLAN.md) that meets it. "Where in the brief" names the brief's section. The
brief sets no deadline (the owner, 2026-10-19), so the Due column says which release a requirement
belongs to.[^brief]

Status is one of `Not yet`, `Met`, `Met differently: <why>` or `Owner to do`. The ids `R-01`… are
this document's; the brief's own use case ids (UC1…) are kept in the second column, and the
project's use cases are defined later, in `docs/USERS.md`.

**Hard gates** are marked **(hard)**: nothing after them starts until they exist.

## Requirements

| Id | Requirement (the brief's words, shortened) | Where in the brief | Due | Status | Where | Proof |
|---|---|---|---|---|---|---|
| R-01 | No AI or LLM API call in the product (hard) | Decisions | Always | Not yet | Every phase | Privacy eval: no request but the daily pack fetch; no AI SDK in `package.json` |
| R-02 | Only free, keyless APIs; no network call while browsing; one daily download of static JSON | Decisions; Principles | First | Not yet | Phase 6 | Privacy eval over the corpus run |
| R-03 | The full gate ladder: kickoff, audit, personas, architecture, key metrics, evals (hard) | Decisions | Before code | Not yet | Gates 1–5 | The artifacts committed, in order |
| R-04 | No product code before the audit (hard) | `docs/METHOD.md` | Before code | Not yet | Gate 1 | `docs/AUDIT.md` committed before `src/` exists |
| R-05 | Tracer bullet: the GoT pack; "GoT" in the popup; matching text blurs on any page; click to reveal; a unit test and one golden-page eval | Decisions | First | Met | Phase 1 | `make gate` green: the `ts` group (Biome, `tsc`, Vitest: MT-01 to MT-03) and the `golden` group (GP-01 to GP-04, PV-01) |
| R-06 | A placeholder name, renamed before publishing | Decisions | Store listing | Met: Plot Armor, the owner's choice | Phase 10 | The plan's name rows; the manifest, popup, privacy page, listing and store images carry it |
| R-07 | UC1: type "GoT", it resolves to Game of Thrones and its pack; the popup shows the term count | Use cases | First | Not yet | Phase 1 (one alias), Phase 2 (the alias table) | Popup test; golden-page eval |
| R-08 | UC2: "Trending now — block?" suggestions; one tap adds the pack | Use cases | First | Met | Phase 6 | TR-04 in `make gate`: a trending title with a pack is offered and one tap adds it; live once the owner sets up the signing key and Pages |
| R-09 | UC3: spoilers blurred before the page paints | Use cases; Principles | First | Not yet | Phase 3 | Flash test by frame capture |
| R-10 | UC4: hover names the term and pack behind a blur; click reveals that element | Use cases | First | Met | Phase 1 (click), Phase 5 (hover) | GP-02 (click) and UI-04 (hover card in a closed shadow root) in `make gate` |
| R-11 | UC5: "Not a spoiler" adds a local allow-rule, never sent anywhere | Use cases | First | Met | Phase 5 | UI-01 in `make gate`: the rule survives a reload, holds a term and a fingerprint, no address, and is deleted from the popup |
| R-12 | UC6: a YouTube card and its thumbnail blur when its title or channel matches | Use cases | First | Met | Phase 3 | GP-05 and FL-01 in `make gate` (`tests/golden/youtube.spec.ts`), on hand-written YouTube-shaped pages |
| R-13 | UC7: blocks expire | Use cases | v1.1 | Met | Phase 10 | UI-07 (until a date; the service worker drops it on a timer) and UI-08 (until marked watched) in `make gate` |
| R-14 | UC8: a plain privacy page; zero network calls while browsing | Use cases | First | Owner to do: approve the wording | Phase 8 | PV-03 in `make gate`: the popup links to `privacy.html` in the extension, which says what is read, kept and sent and loads nothing; PV-01 and PV-02 for the network |
| R-15 | UC9: custom terms; packs exported and imported as files | Use cases | v1.1 | Met | Phase 10 | PK-09 (the person's own terms exported, imported in another profile) and PK-10 (the import check) in `make gate` |
| R-16 | UC10: scores hidden until the game is marked watched | Use cases | v2 | Met | Phase 10 | GP-12 (a team's results blur, its fixtures and news do not, until "I watched the game") and MT-06 (what reads as a score) in `make gate` |
| R-17 | The first release serves Maya and Dev | Personas | First | Not yet | Gate 2 | `docs/USERS.md` names them primary and secondary |
| R-18 | Packs as versioned JSON: triggers, strong, weak, `require_context_for`, `exclude_phrases` | Architecture 1 | First | Met | Phase 1 (schema), Phase 2 (every field) | `packs/schema.json`, `src/packs/validate.ts`; the pack-schema and weak-term tests in `make gate` |
| R-19 | Matcher: normalization, one Aho-Corasick automaton, word boundaries, excludes, per-container score, attributes and link slugs | Architecture 2 | First | Met | Phase 2 | MT-01 to MT-05 in `make gate`; the generic fallback reads alt, title, aria-label and link slugs |
| R-20 | Zero flash: `document_start`, containers hidden until scanned (about 150 ms cap), a `MutationObserver`, site adapters, blur by CSS class, never removing nodes | Architecture 3 | First | Not yet | Phases 1, 3, 4 | Flash test; infinite-scroll eval |
| R-21 | Site adapters: YouTube card, Reddit post, X post, Google result, and a generic nearest-block fallback | Architecture 3 | First | Not yet | Phase 1 (generic), Phase 3 (YouTube), Phase 4 (Reddit), Phase 4b (X, Google) | Golden pages per site; nightly canaries |
| R-22 | Instagram on the web: captions, hashtags, comments and alt text blurred by an adapter that finds posts by structure | The owner, 2026-10-19 | First | Not yet | Phase 4b | Instagram golden pages, recorded logged in; nightly canary |
| R-23 | Trending without AI: a daily GitHub Action ranks keyless sources by a fixed formula and publishes `trending.json` and packs with a content hash | Architecture 4 | First | Met differently: one signed daily file holds the trending list and the generated packs (DV-02, DV-11) | Phases 6, 7 | TR-01 (byte-identical on frozen sources), PK-02 and TR-05 in `make gate`; live since 2026-10-19: the first run published to `plot-armor-site`, and the extension's check accepts it with the production key |
| R-24 | Learning without AI: "not a spoiler" makes a local allow-rule | Architecture 5 | First | Met | Phase 5 | UI-01 in `make gate` |
| R-25 | Packs hold the top 150–300 entities, built in layers A–E | How packs are built | First (A, B, E), later (C, D) | Met differently: layers A (Wikidata, TVmaze, Wikipedia's cast lists) and B (Fandom), capped at 300, characters and places only (DV-12); E is the personal terms | Phase 7 | PK-05 in `make gate`: generated Game of Thrones and Breaking Bad packs cover 80% and 100% of their checklists |
| R-26 | Unknown shows: term list hidden by default, first-appearance tags, strict mode, quality badge | How packs are built | First | Met | Phase 7 | PK-03, PK-08 (hidden list, by first appearance), GP-08 (strict mode, DV-14) and TR-05 (the auto badge) in `make gate`; first appearances come from TVmaze's guest casts (DV-12) |
| R-27 | Users add a term by selecting text; local edits always win | How packs are built | First | Met differently: the popup's own-terms field, not a text selection (DV-10) | Phase 5 | UI-05 in `make gate` |
| R-28 | Curators: suggestions, impact counts, credit, trust levels, public packs repository under CC BY-SA | How packs are built | v2 | Partly: the check, the daily build's intake and the Community badge are built, and the repository's files wait in `templates/packs-repository/`; the owner creates the repository; impact counts and trust levels not yet | Phase 10 | PK-14 in `make gate`; `scripts/check_community_packs.ts` |
| R-29 | Bad faith: common-word, spoiler-phrase and slur linters, blast-radius test, beta channel, signed releases, version pinning | How packs are built | First (linters), v2 (community) | Met (the first release's part: linters, blast radius, term loss, signed files); the beta channel and version pinning are v2 | Phase 7 | PK-06 and PK-07 in `make gate` |
| R-30 | North star, Protected Watches per week, and the five supporting metrics with their targets | Metrics | First | Not yet | Gate 4 | `docs/KEY_METRICS.md` and its metrics |
| R-31 | The eight guardrails with their thresholds, measured on the device, reporting opt-in | Metrics | First | Not yet | Gate 4; Phases 3, 8 | Guardrail evals |
| R-32 | Privacy: nothing of the page leaves the device; no remote code; telemetry off by default | Product guardrails | First | Met | Every phase; Phase 8 | PV-01, PV-02 and PV-03 in `make gate`; packs are data checked by the schema; there is no telemetry to turn on |
| R-33 | Safety: never delete or rewrite content; never blur inputs; fail open; banking, email compose and editors allow-listed | Product guardrails | First | Met | Phase 1 (no removal, no inputs), Phase 8 (allow-list) | GP-04 and GP-09 in `make gate`: banks, email (inbox and compose, one page) and editors are never marked, and the content script is not even registered there |
| R-34 | Performance: scan slices under 8 ms; viewport-only past 50,000 text nodes | Product guardrails | First | Met differently: 8 ms slices; viewport-only designed, not built (DV-07) | Phases 4, 8 | The slice bound in `tests/unit/scheduler.test.ts` and PF-02; no measured page comes near 50,000 nodes (PERF-05) |
| R-35 | Content: generated packs use structured cast data only; trending shows titles and a neutral genre | Product guardrails | First | Met | Phases 6, 7 | TR-03 (four fields per title), the spoiler-phrase linter and the pack schema in `make gate`; generated packs read names only (DV-12) |
| R-36 | Permissions: `<all_urls>` explained in plain words, with a sites-only mode | Product guardrails | First | Met | Phase 8 | UI-06 and PV-03 in `make gate`; the narrow default of DV-03 proved not testable, so the brief's design stands |
| R-37 | Matcher unit tests, 100% | Evals | First | Met | Phases 1–2 | `tests/unit/` in the gate's `ts` group, every case passing |
| R-38 | Golden corpus, 300 labelled snapshots: recall at least 98%, precision at least 90% | Evals | First | Not yet | Phase 1 (one page), Phases 3–4 (300) | Golden-page eval in `make gate` |
| R-39 | Negative corpus, 200 innocent pages: at most 5% of containers blurred | Evals | First | Not yet | Phases 2, 4 | Negative-corpus eval |
| R-40 | Flash test: 0 flashes on adapter sites | Evals | First | Not yet | Phase 3 | Frame-capture eval |
| R-41 | Infinite scroll, 500 items, all blurred before the viewport | Evals | First | Met | Phase 4 | PF-02 in `make gate`: 500 posts on a Reddit-shaped feed, no spoiler readable in any frame, no long task over 50 ms; the slice bound by `tests/unit/scheduler.test.ts` |
| R-42 | Performance on 20 heavy pages with 20 packs: p95 at most 30 ms, at most 30 MB | Evals | First | Not yet: measured p95 105 ms after the redesign (186 ms before); the owner decides (PERF-05) | Phase 8 (built), Phase 10 (redesign; the owner's call) | PF-01, `npm run measure:performance`; the heap is not measured yet |
| R-43 | Pack quality: curated at least 95% of a checklist, auto at least 70% | Evals | First | Met | Phase 7 | PK-04 and PK-05 in `make gate`, against hand-written checklists for the five curated titles |
| R-44 | Trending pipeline on frozen fixtures: byte-identical; at least 5 fresh titles live | Evals | First | Not yet | Phases 6, 7 | TR-01 and TR-03 in `make gate`; on the frozen 2026-10-19 sources, 8 titles have a pack (DQ-09), so 5 fresh titles live waits only on the owner's key and Pages |
| R-45 | Adapter canaries, nightly, alert on any failure | Evals | First | Not yet | Phase 4b | A scheduled workflow over recorded pages, and a live run on the owner's Mac |
| R-46 | Privacy: no request during the corpus run but the daily pack fetch | Evals | First | Met | Phase 1 (none at all), Phase 6 (the fetch) | PV-01 and PV-02 in `make gate`: none but the one daily GET, with no query and no body |
| R-47 | Pack linters reject or flag all 200 malicious submissions | Evals | First | Met | Phase 7 | PK-06 in `make gate`: 200 of 200, each caught by the check written for its harm |
| R-48 | Hidden list: no term shown without the reveal confirmation | Evals | First | Met | Phase 7 | PK-03 in `make gate`, and the popup flow in TR-05 |
| R-49 | The worked example of *You Can See Everything* behaves as written | Evals | First | Met | Phase 2 | MT-05 (`tests/unit/worked-example.test.ts`) in `make gate` |
| R-50 | Roadmap step 3: store listing | Roadmap | First | Owner to do: the name, the account, the approvals, the upload | Phase 9 | RL-01 to RL-03 in `make gate`; [the listing draft](/listing/store-listing.md); the Release workflow drafts the zip to upload |
| R-51 | Roadmap step 4: expiring blocks, pack sharing, Firefox | Roadmap | v1.1 | Met in code: expiring blocks (R-13), pack sharing (R-15) and the Firefox build; publishing on addons.mozilla.org is the owner's | Phase 10 | UI-07, UI-08, PK-09, PK-10 and RL-05 in `make gate`; RL-06 in real Firefox in CI (`npm run check:firefox`) |
| R-52 | Roadmap step 5: sports, episode-aware scoping, community packs | Roadmap | v2 | Partly: sports scores met (R-16); episode-aware scoping met for packs that place their names by episode (the generated TV packs, and the four curated TV packs once their drafted first appearances are reviewed); community packs built, waiting for the owner to create the packs repository (R-28) | Phase 10 | GP-11, GP-12, MT-06, PK-11, PK-12, PK-13 and PK-14 in `make gate`; the rest planned at that phase |

[^brief]: "Spoiler Guard: the product brief"
