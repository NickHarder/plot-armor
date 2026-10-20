---
type: Plan
title: "Plan: Spoiler Guard, from the gate ladder to the first release"
description: The plan the owner approves for Spoiler Guard, a deterministic Chrome extension that blurs spoilers; the gates first, then the Game of Thrones tracer bullet, then one vertical slice at a time.
tags: [plan]
status: stable
generated: { by: claude-code/claude-opus-5-5, at: 2026-10-19T21:00:00Z }
sources:
  - id: brief
    resource: /references/brief.md
    title: "Spoiler Guard: the product brief"
  - id: gate-script
    resource: ../scripts/gate.sh
    title: The gate, the one definition of what a push must pass
  - id: kit-conf
    resource: ../scripts/kit.conf
    title: The project's answers the scripts read
  - id: ci-workflow
    resource: ../.github/workflows/ci.yml
    title: The CI workflow
verified:
  - { by: human:nickharder, at: 2026-10-19T03:05:06Z }
  - { by: human:nickharder, at: 2026-10-19T13:54:50Z }
  - { by: human:nickharder, at: 2026-10-19T14:02:56Z }
  - { by: human:nickharder, at: 2026-10-19T15:34:02Z }
  - { by: human:nickharder, at: 2026-10-19T16:03:24Z }
approved_sha256: 5d8e0fa156e1b8bdc76f0d5865232fb452f7302db06c21f3aa326de39017ca94
---

# Context

Spoiler Guard is a Chrome extension (Manifest V3) that blurs spoilers for the titles a person
chooses, expands one entry ("GoT") into a curated set of terms, and suggests what is trending, all
without an AI call.[^brief] At least eight keyword blur extensions exist; none expands an entry into
aliases or suggests from what is trending, and the known failures to design against are a visible
flash before the blur and over-blocking. Every requirement is listed in
[the deliverables](/DELIVERABLES.md); this plan says in which order they are met.

There is **no deadline** (the owner, 2026-10-19): each phase carries an estimate in hours, not a
date. The estimates are guesses made at kickoff and are replaced by what the phases actually take.

## What was verified at kickoff (2026-10-19)

| Fact | Evidence |
|---|---|
| The scaffold is ai-kit v0.15.2, file for file | `copier copy --vcs-ref v0.15.2` with `.copier-answers.yml`, then `diff -rq`: only the generated index files and `_src_path` differ |
| The gate is green: skills, the bundle check, the secret scan | `make gate` → `gate: green` |
| The gate has no TypeScript step: its groups are `lint` and `secrets`, and it knows only `lint tests evals secrets`, where `tests` is pytest | `scripts/kit.conf`: `GATE_GROUPS=lint,secrets`; `scripts/gate.sh`: `KNOWN="lint tests evals secrets"`[^gate-script][^kit-conf] |
| CI runs the skills check, the bundle check and gitleaks; nothing for TypeScript | `.github/workflows/ci.yml`[^ci-workflow] |
| The cloud machine has Node v22.22.0, npm 10.9.4 and Chromium 141.0.7390.37 | `node --version`; `npm --version`; `/opt/pw-browsers/chromium-1194/chrome-linux/chrome --version` |
| The Python eval harness is off (`EVALS=0`); `make trace` reads eval cases from `evals/cases/*.yaml` by their `id` | `scripts/kit.conf`; `scripts/okf/trace.py` |
| No product code exists | The repository holds the scaffold and `docs/` only |

These facts are the kickoff's. Phase 1 has since changed three of them: the gate's groups are now
`lint`, `ts`, `golden` and `secrets`; CI's `extension` job runs Biome, `tsc`, Vitest and the golden
pages and uploads the zip; and `EVALS=1` lets the bundle check and `make trace` read the cases,
while no gate group runs the Python harness.[^gate-script][^kit-conf][^ci-workflow]

# Decisions locked with the owner

From the brief (2026-10-18), not to be reopened without the owner:[^brief]

| Decision | Choice |
|---|---|
| AI | No AI or LLM API call in the product. "Smart mode" with the user's own key is parked until the false-negative evals show a gap. An LLM may draft pack terms offline, reviewed before merge. |
| Other APIs | Free and keyless only (TVmaze, Wikipedia, Wikidata, Fandom's MediaWiki API); no network call while browsing; one daily download of static JSON. |
| Repository | `shield-guard` on GitHub; the agent pushes only when told to. |
| Process | The kit's full gate ladder before the tracer bullet. |
| Tracer bullet | The Game of Thrones pack: "GoT" in the popup, blur on any page, click to reveal, a unit test and one golden-page eval. |
| Name | "Spoiler Guard" was the placeholder; the owner chose **Plot Armor** on 2026-10-19. Earlier documents keep the placeholder where they quote it. |

Added at kickoff (2026-10-19):

| Decision | Choice |
|---|---|
| Where the work runs | Claude Code in the cloud. |
| Name | Plot Armor, the owner's choice of 2026-10-19 from a shortlist checked against existing spoiler blockers; the packs repository is `plot-armor-packs`. |
| Instagram | First decided at kickoff to wait for the release after the first; brought back into the first release after the personas (see below). The phone app is out of reach of any extension. |
| TypeScript in the gate | Biome, `tsc` and Vitest go into this project's gate and CI now, in the tracer bullet; ai-kit gets a TypeScript layer of its own later, and until then a `copier update` shows a conflict in `scripts/gate.sh` and `scripts/kit.conf`. |
| Build | esbuild bundles, `tsc --noEmit` checks the types strictly, and `manifest.json` is written by hand. No extension framework. |
| Deadline | None; phases carry hours. |
| Deploy path | CI builds the extension's zip as an artifact, loaded unpacked. The Chrome Web Store account and listing wait for Phase 9, after the name. |

Added after the audit (2026-10-19), the owner taking the recommendations:

| Decision | Choice |
|---|---|
| X | The X adapter leaves the first release: logged out, X serves no post markup to record ([ARCH-04](/audit/architecture.md)). The generic fallback covers x.com meanwhile. |
| Canaries | The adapter checks run in CI against recorded pages, with an occasional live run on the owner's Mac; the live sites block a cloud machine ([ARCH-05](/audit/architecture.md)). |
| Differentiation | Curated packs that work offline with no account and no server, trending suggestions, and zero flash. The product never claims to be the only one that expands a title ([CPT-01](/audit/competitors.md)). |
| Common-word linter | Moves from Phase 7 to Phase 2: character names hold common words ([DQ-06](/audit/data-quality.md)). |

Added after the personas (2026-10-19):

| Decision | Choice |
|---|---|
| X and Instagram | Both adapters are in the first release, in Phase 4b: X, Reddit and Instagram are the first three sites the personas open ([the users](/USERS.md)). This reverses the X row above and the kickoff's Instagram row. Their test pages are recorded from the owner's logged-in browsers on the Mac, since a cloud machine cannot log in ([ARCH-04](/audit/architecture.md), [ARCH-05](/audit/architecture.md)). |

Added after the architecture (2026-10-19), the owner taking the recommendations of
[the architecture](/ARCHITECTURE.md):

| Decision | Choice |
|---|---|
| Install permission (DV-03) | At install the extension asks for the five adapter sites only and offers every other site from the popup, switched in Phase 8 if the tests can grant the optional permission; otherwise `<all_urls>` with the plain-words explanation stays. |
| Metric reporting (DV-06) | None in the first release: the counters stay on the device, where the person can see them. |
| Instagram (DV-08) | Phase 4b opens with a probe of Instagram's recorded pages, which adds its finding to the audit. |
| Never cut | Three additions: no term in the page, the signature check, and the canaries' blocked-or-broken classification. |
| Daily JSON | Published on GitHub Pages of the public site repository `plot-armor-site`, since the code repository is private (the owner's choice, 2026-10-19). |
| Google and canaries (2026-10-19, Phase 4) | Move to Phase 4b with the recordings: Google's results were never audited (ARCH-05), and a canary needs recorded pages. The generic fallback covers Google until then. |

Added after the key metrics (2026-10-19), the owner taking the recommendations of
[the key metrics](/KEY_METRICS.md):

| Decision | Choice |
|---|---|
| The north star's check-in | A local "I watched it — was I spoiled?" prompt in Phase 5, with each person's own count in the popup; nothing sent. |
| Starting targets | NS-01's 0.98 (from an assumed 5 spoiler pages per watch) and DR-03's 0.80 stand as starting values; the labelled corpus of Phases 3–4 settles the tension between NS-01 and DR-01. |
| Weekly panel | The popup shows the person's own week of blurs and reveals in Phase 5; nothing sent. |

# Invariants

Whatever happens to the schedule, these are never cut:

1. No AI call and no network call while browsing; the privacy eval proves it on every push.
2. Never delete or rewrite page content: blur by CSS class only. Never blur an input or text being
   typed. Fail open: an error leaves the page as it was.
3. Over-block, then let the person reveal; never under-block silently. Every blur names its term.
4. Packs are data checked against a schema; the extension runs no remote code.
5. A test or eval case is written and seen to fail before the code that makes it pass, and the gate
   is green at the end of every phase.

# Before Phase 1: the gate ladder

Each artifact is committed before the next gate starts ([the method](/METHOD.md)). All are $0:
no model call is made by the product or its tests.

| Gate | Skill | Artifact | What it settles here |
|---|---|---|---|
| 1 | `audit-codebase` | `docs/AUDIT.md` | There is no codebase yet, so the audit covers what the project builds on: Manifest V3 (content scripts at `document_start`, permissions, the store's review rules), the competitors, the keyless data sources (TVmaze, Wikipedia pageviews, Wikidata, Fandom), and the DOM of YouTube, Reddit, X and Google. |
| 2 | `define-personas` | `docs/USERS.md` | Maya and Dev for the first release, the others as boundaries; the project's own use case ids. |
| 3 | `plan-architecture` | `docs/ARCHITECTURE.md` | The pack format, the matcher, the zero-flash design, the trending pipeline, the trust boundaries (page ↔ content script ↔ service worker ↔ the daily download), and the tracer bullet traced end to end. |
| 4 | `define-key-metrics` | `docs/KEY_METRICS.md` | The north star, Protected Watches per week, its drivers and guardrails, each with how it is measured on the device. |
| 5 | `write-evals` | `evals/cases/*.yaml` | One YAML case per eval, naming the use case and metric it guards; the case runs as a deterministic TypeScript test, not through the Python harness. |

**You act:** approve this plan, or say what to change (approval)

# Phases

## Phase 1: the tracer bullet, Game of Thrones end to end

Type "GoT" in the popup; it resolves to the Game of Thrones pack and shows its term count; a page
naming a strong term ("Red Wedding") is blurred; a click reveals that element.

**Layers it crosses:** input (the popup), storage (`chrome.storage.local`), pack data (one bundled
JSON pack, checked against its schema), logic (a plain matcher over the pack's terms), output (the
content script blurs the nearest block by CSS class), one unit test, one golden-page eval in real
Chromium, the gate, CI, and the deploy path (the zip CI builds). There is no model call, by
decision.

**Tests and eval cases, written first:**

- Vitest: "GoT" resolves to the Game of Thrones pack; "Red Wedding" matches; "I got lunch" does not.
- The golden-page eval: one hand-written snapshot page (no copied site content) with labelled
  spoiler and innocent blocks, opened in Chromium with the unpacked extension loaded through
  Playwright; every labelled spoiler is blurred, no innocent block is, no node is removed, a click
  reveals, and no network request is made.

**Files:** `package.json` and `package-lock.json` (Biome, TypeScript, Vitest, esbuild, Playwright,
pinned) · `biome.json` and `tsconfig.json`, with the strict settings of the kit's demo layer ·
`manifest.json` · `src/` (popup, content script, matcher, pack loading) · `packs/game-of-thrones.json`
and the pack schema · `tests/` · the golden page and its eval case under `evals/` ·
`scripts/gate.sh` and `scripts/kit.conf` (TypeScript lint and test groups) · a CI job that runs them
and uploads the zip · the README section on loading the extension.

**Verify:** `make gate` (green, with Biome, `tsc`, Vitest and the golden-page eval), then
`npm run build` and load `dist/` unpacked in Chrome. The single proving command is `make gate`.

**Effort:** about 10 hours. **Cost:** $0.

**You act:** on the Mac, install the new gate groups' Node packages and Playwright's Chromium (install, on your machine)

**You act:** say to push the branch and open its pull request (push)

## Phase 2: the matcher stops over-blocking

"I got lunch" stays visible while "#GoT finale" blurs. Every pack field (`triggers`, `strong`,
`weak`, `require_context_for`, `exclude_phrases`), normalization, one Aho-Corasick automaton, word
boundaries, the per-container score, attributes and link slugs; the alias table behind UC1; five
curated packs, checked by the common-word linter; the *You Can See Everything* worked example.

**Tests and eval cases, written first:** the matcher unit suite (100%), the four worked-example
cases, the first negative pages. **Files:** `src/matcher/`, `packs/`, `tests/`, `evals/`.
**Verify:** `make gate`. **Effort:** about 12 hours. **Cost:** $0.

## Phase 3: YouTube with zero flash

On YouTube, a matching card and its thumbnail are blurred before they are painted: the
`document_start` hiding, the `MutationObserver`, and the YouTube adapter (UC3, UC6).

**Tests and eval cases, written first:** the frame-capture flash test; YouTube golden pages.
**Files:** `src/adapters/youtube`, `src/content/`, `tests/`, `evals/`. **Verify:** `make gate`.
**Effort:** about 12 hours. **Cost:** $0.

## Phase 4: Reddit, scrolled

The Reddit post adapter, the infinite-scroll eval (500 items), the scheduler's 8 ms slice, and the
negative corpus begun with hand-written innocent pages. The Google result adapter and the nightly
canaries move to Phase 4b, which records real pages on the owner's Mac: the audit could not reach
Google's results from a cloud machine ([ARCH-05](/audit/architecture.md)), and a canary needs a
recorded page to check. The golden and negative corpora grow toward 300 and 200 pages from those
recordings.

**Tests and eval cases, written first:** golden and negative pages per site; the scroll eval; the
canary workflow. **Files:** `src/adapters/`, `evals/`, `.github/workflows/`. **Verify:**
`make gate`; the canary run. **Effort:** about 16 hours. **Cost:** $0.

## Phase 4b: X, Instagram and Google, recorded

A recording script for the owner's Mac that saves and reduces pages from X, Instagram, Google,
Reddit and YouTube; the Google result adapter written against those recordings; the nightly canaries
over the recorded pages; an X post adapter and an Instagram post adapter (captions, hashtags, comments, alt text; posts found
by page structure, since Instagram's class names change), each with its golden and negative pages
and its canary over recorded pages. The first release's protection then covers the personas' first
three sites.

It opens with a probe of Instagram's recorded pages, written up as an audit finding (DV-08).

**Tests and eval cases, written first:** golden and negative pages for each site, recorded logged
in; the canaries. **Files:** `src/adapters/`, `evals/`. **Verify:** `make gate`; the canary run.
**Effort:** about 14 hours. **Cost:** $0.

**You act:** record logged-in X and Instagram pages on the Mac with the recording script Phase 4b provides (task, on your machine)

## Phase 5: why it blurred, and "not a spoiler"

Hover names the term and pack (UC4); "Not a spoiler" makes a local allow-rule (UC5); selecting text
adds a term, and local edits win. Two readings for the person, kept on the device and never sent: a
"I watched it — was I spoiled?" check-in, whose count of protected watches is the person's own view
of the north star ([NS-01](/metrics/NS-01.md)), and a weekly panel of the blocks blurred, revealed
and marked "Not a spoiler".

**Tests and eval cases, written first:** the hover and allow-rule tests; the privacy eval still
sees no request. **Files:** `src/content/`, `src/storage/`, `tests/`. **Verify:** `make gate`.
**Effort:** about 8 hours. **Cost:** $0.

## Phase 6: trending suggestions

"Trending now — block?" in the popup (UC2), fed by a daily GitHub Action that ranks TVmaze and
Wikipedia pageviews by the fixed formula and publishes `trending.json` and packs with a content
hash; the extension's one daily download.

Done on 2026-10-19: the owner made the signing key with `scripts/owner_setup_mac.sh`; its public half is committed (#27) and its private half is the secret `PLOT_ARMOR_SIGNING_KEY`.

Done on 2026-10-19: `plot-armor-site` serves Pages with its deploy key, and the first Trending run published a daily file the extension's check accepts with the production key.

**Tests and eval cases, written first:** the pipeline on frozen fixtures, byte for byte; the privacy
eval allows exactly the daily fetch. **Files:** `pipeline/`, `.github/workflows/`, `src/popup/`.
**Verify:** `make gate`; one live run with at least 5 fresh titles. **Effort:** about 14 hours.
**Cost:** $0 (keyless APIs; Actions minutes on a public repository).

## Phase 7: generated packs, hidden lists and the linters

Packs for unknown titles built from structured cast and character data (layers A and B), the hidden
term list with its reveal confirmation, first-appearance tags, strict mode and the quality badge;
the spoiler-phrase and slur linters and the blast-radius test (the common-word linter came in Phase 2).

**Tests and eval cases, written first:** pack quality, the hidden-list eval, the linters against
200 malicious submissions. **Files:** `pipeline/`, `packs/`, `src/popup/`. **Verify:** `make gate`.
**Effort:** about 14 hours. **Cost:** $0.

Done on 2026-10-19: TR-02, at least 80% of trending suggestions with a pack, is met with a film
cast source, not a restated bar: Wikipedia's cast lists give new films their names, and 16 of 20
frozen suggestions have a pack ([DQ-09](/audit/data-quality.md)).

## Phase 8: privacy page, permissions and performance

The plain privacy page (UC8), `<all_urls>` explained with a sites-only mode, the allow-list of
banking, email compose and editors, scan slices under 8 ms and viewport-only mode, and the
performance eval (20 heavy pages, 20 packs).

**Tests and eval cases, written first:** the performance eval; the allow-list tests. **Files:**
`src/`, `docs/`. **Verify:** `make gate`. **Effort:** about 10 hours. **Cost:** $0.

Done on 2026-10-20: the owner approved the privacy page's wording.

**You act:** decide PF-01: with 20 packs the scanner adds p95 186 ms per heavy page against the
brief's 30 ms ([PERF-05](/audit/performance.md)); a design change in a later phase, or a restated
bar (approval)

## Phase 9: the store listing

The name, the listing text and images, the developer account, and the first published version.

**Tests and eval cases, written first:** the release check: the zip CI builds is the one uploaded,
and its manifest asks for no permission the plan does not name. **Verify:** the listing is live.
**Effort:** about 6 hours. **Cost:** US$5, the store's one-time developer fee; no model calls.

**Built in Phase 9:** the release check (RL-01 to RL-03), a reproducible package, the Release
workflow, the listing draft ([the store listing](/listing/store-listing.md)), placeholder icons and
store images drawn by `scripts/make_store_images.ts`, and the privacy policy published with the
daily file.

The owner chose the name, Plot Armor, on 2026-10-19.

**You act:** register the Chrome Web Store developer account and pay its fee (paid account)

Done on 2026-10-20: the owner approved the listing text and asked for a design pass before the
tag; the design pass (a shield icon, the promo tile, the popup, first-run, privacy page and hover
card in one look, light and dark) redrew the images.

**You act:** commit the production signing key, raise the version, tag `v<version>`, and upload the
zip the Release workflow drafts (task, on your machine)

## Phase 10 and on: after the first release

**The scanner redesign (PF-01), the first slice:** one walk per changed part of the page, every
text read once by its nearest block (DV-15, GP-10). It brought p95 from 186 to 105 ms
([PERF-05](/audit/performance.md)); the 30 ms bar still waits for the owner.

The recommendation, taken by the owner's "go with your recommendations": the 30 ms bar stays as
the brief wrote it, and PF-01 is measured again on real pages once the owner's recordings exist
(Phase 4b), before any further design pass or restatement.

**Faster trending, the second slice:** the daily run moved after the pageviews' publication, and
the week's widely covered film releases take up to five places from Wikidata's release dates
([DQ-01](/audit/data-quality.md), DV-05, TR-06).

**Expiring blocks, the third slice (UC7, R-13):** each blocked title can last until the person
removes it, until a chosen day ends, or until they answer "I watched it". The service worker drops
a block whose day has ended on a timer (`chrome.alarms`, already granted), and the answer ends a
block set to last until watched (UI-07, UI-08).

**Pack files, the fourth slice (UC9, R-15):** a blocked pack, or the person's own terms under a
title, is exported from the popup as a file in the pack schema; a friend's file is imported after
the schema and the linters pass it, and a file naming a pack the person already has blocks their
own copy (PK-09, PK-10, TB-07).

**The slur list as hashes (the owner's request):** the extension ships the slur filter's list only
as salted SHA-256 hashes, so nobody unpacking it reads the slurs (RL-04).

**Firefox, the fifth slice (roadmap step 4, R-51):** the same code built with a Firefox manifest
(`npm run build:firefox`): a background script in place of the service worker, a Gecko id, a
declaration that no data is collected, and Firefox 140 as the minimum, which addons-linter 10.14
accepts without errors (RL-05). RL-06 installs the build in a real Firefox over WebDriver BiDi,
adds a pack in its popup and reads the golden page; it runs in CI, whose runners carry Firefox, and
locally with `FIREFOX_BINARY=... npm run check:firefox`. The Release workflow drafts the Firefox
zip beside Chrome's.

**You act:** register an addons.mozilla.org developer account, then upload
`plot-armor-firefox.zip` from the draft release with the source code it asks for, since the
add-on's scripts are bundled by esbuild: the repository at the release tag and `npm ci && npm run
build:firefox` as the build steps; tick both Firefox and Firefox for Android when it asks where the
add-on runs (account)

**Episode-aware scoping, the sixth slice (roadmap step 5, R-52):** a title whose pack places its
names by episode can be marked watched up to an episode in the popup; the merge then leaves out
the strong and weak terms first seen by then. Terms with no first appearance and the title's
triggers stay, so scoping only ever shows the names the person has met (GP-11, PK-11). The
generated TV packs place their guest characters from TVmaze. The four curated TV packs now carry
drafted first appearances (79 of 112 terms placed), from TVmaze's guest credits and the episode
each Fandom article names as first seen, the later of the two when both exist, with two hand
corrections that only move an episode later (`scripts/draft_first_appearances.ts`, its evidence
frozen in `evals/fixtures/first-appearances/`, PK-12). Places, houses, events and bare surnames
stay unplaced and blurred.

The owner approved the draft and it merged (#19).

**First seen, in the daily run:** after a first build, the pipeline asks each generated TV pack's
Fandom wiki for the first-seen episode of up to 30 of its strong terms, freezes the answers with
the pack's sources, and builds again, so a trending show's main characters are placed as well as
its guests, the later of the two sources winning (PK-13).

**Hidden scores, the seventh slice (UC10, R-16):** the person types a team under "Hide scores";
a block naming it beside a score (two numbers of up to three digits joined by a hyphen or dash)
or a result word blurs, while times, dates, rankings and the team's news stay readable, until "I
watched the game" (GP-12, MT-06). No data source and no league list: any team, in any sport, by
the name the person types.

**Reviewed community packs, the eighth slice (R-28):** the owner chose a public repository,
`NickHarder/plot-armor-packs`, under CC BY-SA 4.0, reviewed by pull request. A pack file there
is named after its id, marked `community`, credits its authors, takes no curated pack's id and
passes every check a pack passes; the repository's workflow runs that check on each pull request
(`scripts/check_community_packs.ts`), the daily build runs it again before signing
(`--community-from`), and the extension shows the pack with a Community badge (PK-14, TB-08).
The repository's files wait in `templates/packs-repository/`.

Done on 2026-10-19: the owner created `plot-armor-packs`, its files were pushed from
`templates/packs-repository/`, its secret `PLOT_ARMOR_READ_TOKEN` reads this repository, its main
needs a reviewed pull request and a passing check, and the check passed on its first run. This
repository is renamed `plot-armor` and private.

**You act:** review and merge community pull requests in `plot-armor-packs` as they come, and
renew `PLOT_ARMOR_READ_TOKEN` before it expires by running `scripts/owner_setup_mac.sh` again
after deleting the secret (approval)

**You act:** review and merge community pull requests there, or name the curators who will
(approval)

Still to come, each a vertical slice planned when it starts: PF-01 as the owner decides it
([PERF-05](/audit/performance.md)), and curators' impact counts and trust levels (v2).

Plot Armor stays free: the owner chose on 2026-10-19 not to build a paid plan ("you know what lets
just make it free"). The owner then lifted the feature freeze and picked from
[the feature ideas](/guides/feature-ideas.md): the report and request buttons, the first-run page,
the store images, Firefox for Android and sync. The one change kept from the paid plan's design: the extension
accepts top-level fields of the daily file it does not know, so a later release can add to the
file without cutting installed versions off (RL-07).

# Cut order

If time runs short, cut from the top:

1. The Google result adapter (the generic fallback covers it).
2. Strict mode and first-appearance tags.
3. Viewport-only mode (keep the 8 ms slices).
4. Generated packs: ship the five curated packs and trending titles that have one.
5. Trending suggestions: ship with the curated packs only.

Never cut: the invariants, zero flash on YouTube, the matcher's exclusions, the privacy eval, the check that no term reaches the page ([SEC-01](/audit/security.md)), the signature check on every downloaded file ([SEC-02](/audit/security.md)), and the canaries telling a blocked page from a broken adapter ([ARCH-05](/audit/architecture.md)).

# Budget

| Phase | Dollars |
|---|---|
| Gates 1–5 and Phases 1–8 | $0, no model calls |
| Phase 9 | US$5, the store's developer fee |
| Phase 10 and on | $0 expected; each phase states its own |

The gate skills' token cost is watched with `make skill-costs`; the cap is
`SKILL_RUN_CAP_TOKENS` in `scripts/kit.conf`.

# Verification

- `make gate`: the skills, the bundle check, the secret scan, and from Phase 1 Biome, `tsc`,
  Vitest and the evals in Chromium.
- `make trace`: the chain from the north star to every eval case, with no gaps.
- `npm run build`, then the zip loaded unpacked in Chrome, on a page that names a strong term.
- From Phase 6, the trending workflow's live run.

# Not doing, and why

- **AI or LLM calls in the product:** the owner's decision; Smart mode waits for evidence of a gap.
- **The Instagram, TikTok or other phone apps:** no extension can reach them.
- **An extension framework (WXT, Plasmo):** more dependencies and abstraction than one esbuild
  call; reconsidered when Firefox arrives.
- **The Python eval harness:** the evals are deterministic TypeScript tests; the YAML cases keep
  `make trace` working.
- **Telemetry by default:** off; reporting is opt-in aggregate counts only.

[^brief]: "Spoiler Guard: the product brief"
[^gate-script]: The gate, the one definition of what a push must pass
[^kit-conf]: The project's answers the scripts read
[^ci-workflow]: The CI workflow
