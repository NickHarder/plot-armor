---
type: Guide
title: "The eval suite: deterministic TypeScript tests, one YAML case each"
description: How Spoiler Guard's evals are written and run, the schema of a case in evals/cases/, the tiers and floors, and the cases each phase of the plan brings to life.
tags: [evals, testing]
status: stable
generated: { by: claude-code/claude-opus-5-6, at: 2026-12-22T20:45:00Z }
sources:
  - id: thresholds
    resource: ../../evals/thresholds.yaml
    title: The suite's floors and pass bars
verified:
  - { by: human:nickharder, at: 2026-10-19T14:08:00Z }
  - { by: human:nickharder, at: 2026-10-19T16:03:24Z }
  - { by: human:nickharder, at: 2026-10-19T16:45:11Z }
approved_sha256: f6175cb3ff6d952c6199bc428943ffbe5a75b83f4fcdb15dcf1088f96b8374c4
---

# What the suite is

Every eval is a deterministic test, run by Vitest (text, packs, the pipeline) or by Playwright in
Chromium with the unpacked extension loaded (whole pages). There is no model call, so there is
nothing to record and nothing to pay for: every run is free and offline. The kit's Python eval
harness is not used, as [the method](/METHOD.md) says: `EVALS=1` in `scripts/kit.conf` only makes the
bundle check read the cases.

Each eval has one YAML case under `evals/cases/<category>/<id>.yaml`. The case is the contract:
it names the failure it guards against, what it feeds, and the test file that runs it. The test
reads its case, so an expectation lives in one place.

The suite is planned from [the key metrics](/KEY_METRICS.md) down: the north star
[NS-01](/metrics/NS-01.md) has core cases, each driver has its cases, and each guardrail has a
`boundary` case at the edge of what gaming the north star would look like. `make trace` prints the
chain and its gaps.

# The schema of a case

| Field | Required | What it holds |
|---|---|---|
| `id` | yes | The case's id, defined by this file: `GP-01`. |
| `category` | yes | The directory it lives in: `golden-pages`, `matcher`, `privacy`, `packs`, `flash`, `negative-corpus`, `performance`, `trending`, `reveal-and-allow`, `release`. |
| `type` | yes | `boundary` (at the edge of what is accepted), `invariant` (holds every time) or `regression` (a bug that happened). |
| `tier` | yes | `core` (must pass on every commit, from Phase 1) or `scenario`. |
| `difficulty` | yes | `straightforward`, `ambiguous` or `edge_case`. |
| `phase` | yes | The phase of [the plan](/PLAN.md) whose code makes it pass; it is red until then. |
| `runner` | yes | The test file that runs it. |
| `statement` | yes | What must hold, in one sentence. |
| `failure_mode` | yes | The failure it guards against. |
| `input` | yes | What the test sets up: a page, the active packs, texts, an action. |
| `expect` | yes | What the test asserts. A count of zero or an empty list is always paired with a positive expectation elsewhere in the suite, so an extension that does nothing cannot pass. |
| `history` | when a core expectation changes | `{date, reason, ref}` entries, newest last. |
| `guards` | yes | The use cases or audit findings it protects. |
| `metrics` | yes | The key metrics its verdict feeds. |

The runner, written in Phase 1, rejects a field it does not know, so a misspelt field cannot switch a
check off.

# Rules

- A case is written, and seen to fail, before the code that makes it pass.
- An expectation never changes to make a case pass. A core expectation changes only with a
  `history` entry in the same change.
- Every reported bug becomes a `regression` case: red first, then the fix.
- Golden pages are written by hand or recorded and reduced; no site's content is copied beyond what
  a test needs. X and Instagram pages are recorded logged in on the owner's Mac (Phase 4b).
- The floors of the trace are on in `evals/thresholds.yaml`[^thresholds]; one is turned off only
  with its reason in the same change.

# What each phase brings to life

| Phase | Cases |
|---|---|
| 1, the tracer bullet | GP-01, GP-02, GP-03, GP-04, PV-01, MT-01, MT-02, MT-03 (the core tier) |
| 2 | MT-04, MT-05, PK-01 |
| 3 | FL-01, FL-02, GP-05 |
| 4 | NG-01, PF-02, GP-07 |
| 4b | GP-06 |
| 5 | UI-01, UI-02, UI-03, UI-04, UI-05 |
| 6 | PK-02, TR-01, TR-03, TR-04, PV-02 |
| 7 | PK-03, PK-04, PK-05, PK-06, PK-07, PK-08, GP-08, TR-05 |
| 8 | UI-06, GP-09, PV-03 |
| 9 | RL-01, RL-02, RL-03 |
| 10 | GP-27, GP-28, GP-29, GP-30, MT-07, GP-10, TR-06, UI-07, UI-08, PK-09, PK-10, RL-04, RL-05, GP-11, PK-11, PK-12, GP-12, MT-06, PK-13, PK-14, RL-07, RL-08, PV-04, UI-10, UI-09, UI-11, TR-02 (Wikipedia's cast lists, [DQ-09](/audit/data-quality.md)) |
| 10, in CI only (needs Firefox) | RL-06 (`FIREFOX_BINARY=... npm run check:firefox`; CI's `firefox` job) |
| 10, the owner to decide | PF-01 ([PERF-05](/audit/performance.md): p95 105 ms after the redesign; run with `npm run measure:performance`) |

# Coverage, and the cells to write next

| Category | straightforward | ambiguous | edge_case |
|---|---|---|---|
| golden-pages | GP-01, GP-02, GP-03, GP-05, GP-06, GP-07, GP-08 | GP-10, GP-11, GP-12 | GP-04, GP-09 |
| matcher | MT-01, MT-03 | MT-02, MT-05 | MT-04, MT-06 |
| privacy | PV-01, PV-02, PV-03, PV-04 | — | — |
| packs | PK-03, PK-04, PK-08, PK-09 | PK-05, PK-07, PK-12, PK-13 | PK-01, PK-02, PK-06, PK-10, PK-11, PK-14 |
| flash | FL-01 | — | FL-02 |
| negative-corpus | — | NG-01 | — |
| performance | PF-01 | — | PF-02 |
| trending | TR-01, TR-02, TR-03, TR-04, TR-05 | TR-06 | — |
| reveal-and-allow | UI-01, UI-02, UI-03, UI-04, UI-06, UI-07, UI-08, UI-09 | UI-11 | UI-05, UI-10 |
| release | RL-01, RL-03, RL-04, RL-05, RL-06 | — | RL-02, RL-07, RL-08 |

Empty cells, written with the phase that reaches them: privacy at the edge (a frame or a new worker joining the request
log), two titles of the same name in the popup, a flash case on a slow machine, and the
trending edge of a title with no Wikidata id. No category has a `regression` case yet, because no
bug has been reported.

[^thresholds]: The suite's floors and pass bars
