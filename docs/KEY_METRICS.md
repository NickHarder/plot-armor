---
type: Key Metrics
title: "Key metrics: Protected Watches per week, what drives it and what guards it"
description: The north star of Spoiler Guard, its three drivers and three guardrails, each measured in the deterministic eval suite because the first release reports nothing from users (DV-06), with the brief's targets that cannot be measured across users, what stands in for each, and where each metric shows and alerts.
tags: [metrics, gate]
status: stable
generated: { by: claude-code/claude-opus-5-5, at: 2026-10-19T14:02:46Z }
sources:
  - id: brief
    resource: /references/brief.md
    title: "Spoiler Guard: the product brief"
  - id: users
    resource: /USERS.md
    title: "Users: who Spoiler Guard serves, the moments it serves them in, and its use cases"
  - id: architecture
    resource: /ARCHITECTURE.md
    title: "Architecture: how Spoiler Guard blurs before paint, keeps the block list from the page, and trusts only signed data"
  - id: plan
    resource: /PLAN.md
    title: "Plan: Spoiler Guard, from the gate ladder to the first release"
  - id: competitors
    resource: /audit/competitors.md
    title: "Audit, competitors"
verified:
  - { by: human:nickharder, at: 2026-10-19T14:02:57Z }
approved_sha256: d7b82263f28ba9cbb48988496b02c809d471d0f46d6cc7e26ebe984ae4edda34
---

# How to read this

The promise to the primary persona, Maya ([P-01](/USERS.md)), is that she watches the episode
unspoiled.[^users] The brief measures that across users: Protected Watches per week, five supporting
metrics and eight guardrails, "all measured on the device", with reporting as opt-in aggregate
counts.[^brief]

**The first release reports nothing.** The owner decided there is no metric reporting in the first
release (DV-06). Counters stay in `chrome.storage.local`, where the person can see them, and no
number reaches the project.[^plan] A reporting endpoint would also be a server, which the
differentiation rules out ([CPT-01](/audit/competitors.md)).[^competitors] So every metric below is
measured in the **deterministic eval suite**, on fixed pages and fixtures, on every push. None of
them is a count of what people did.

**Nothing is measured yet.** No product code and no eval exist. Each metric's source is an eval the
architecture designs and a phase of the plan builds.[^architecture] Each concept says which, and
carries no value until a run is accepted by `make attest`.

# 1. North star

- [NS-01: Protected Watches per week](/metrics/NS-01.md). In the first release it is read as the
  share of golden pages on which every labelled spoiler is blurred in the first frame that holds it,
  at least 0.98 per page.

# 2. Drivers

- [DR-01: Spoiler recall](/metrics/DR-01.md). Labelled spoiler containers blurred, at least 0.98
  per container.
- [DR-02: Flash-free first paint](/metrics/DR-02.md). Blurred spoilers whose first frame already
  carries the blur: 1.0 on adapter sites, at least 0.99 on the generic fallback.
- [DR-03: Pack coverage of trending titles](/metrics/DR-03.md). Trending titles that ship a pack
  passing its quality checklist, at least 0.80.

# 3. Guardrails

- [GR-01: Innocent containers blurred](/metrics/GR-01.md). On the negative corpus, at most 0.05
  per container.
- [GR-02: Network requests while browsing](/metrics/GR-02.md). Exactly 0 in a corpus run, other
  than the daily fetch.
- [GR-03: Added main-thread time per page load, p95](/metrics/GR-03.md). At most 30 ms over 20
  heavy pages with 20 packs.

## The units, held

| Metric | Unit | Why it matters |
|---|---|---|
| NS-01 | Pages | A watch is spoiled by any one page; at N spoiler-bearing pages a watch, protected watches = q^N |
| DR-01 | Containers | At k spoilers a page, page protection ≈ recall^k; 0.98 per container is about 0.94 per page at k = 3 |
| DR-02 | Containers, two bands | The generic fallback's 1% allowance must not hide a flash on an adapter site |
| DR-03 | Titles | The brief counted blocks on devices; titles are what the pipeline offers |
| GR-01 | Containers | At 0.05 and 20 containers a page, about 0.64 of innocent pages hold one blur |
| GR-02 | Requests per run | One request is one leak |
| GR-03 | Milliseconds per load, p95 | Measured on the CI machine, faster than a slower laptop |

**One tension, settled by the corpus.** NS-01 at 0.98 per page and DR-01 at 0.98 per container
agree only when a page holds about one labelled spoiler. When Phases 3 and 4 label the corpus and its
average k is known, either recall rises to 0.98^(1/k) or the north star's band moves; the owner chose
on 2026-10-19 to keep both until then, and to keep 0.98 and DR-03's 0.80 as starting values.

# 4. Considered and rejected

## The brief's targets that cannot be measured across users

Each needs a number from people's browsers, and the first release collects none (DV-06).

| The brief's metric and target | Why it cannot be measured | What stands in |
|---|---|---|
| Protected Watches per week, counted across users | No reporting. On the device, the check-in "Were you spoiled before watching?" exists in no use case and no component; the nearest feature, "until I mark watched", is v1.1.[^brief][^users] | [NS-01](/metrics/NS-01.md)'s protected page share on the golden corpus. If the owner adds the check-in with v1.1, each person sees their own count in the popup, never sent |
| Unspoiled rate, at least 90% of watched check-ins | The same check-in, the same lack of reporting | Folded into [NS-01](/metrics/NS-01.md): its 0.98 per page is derived from this 90% per watch |
| Activation, a block within 24 hours of install, at least 60% | Install time and first block are on each device; a rate across installs needs reporting | Nothing as a metric. UC-01's capability, "GoT" resolved with its term count in under 100 ms, is a pass or fail test of Phase 1, not a rate of people |
| Trending acceptance, tapped ÷ shown, at least 15% | Taps happen in each popup and are never collected; one person's own rate says nothing of 15% | [DR-03](/metrics/DR-03.md) measures whether a suggestion can be acted on, not whether people act on it |
| Pack coverage, blocks backed by a pack, at least 80% | What people block never leaves the device | [DR-03](/metrics/DR-03.md), the same 0.80 over the titles the pipeline suggests, for the owner to confirm |
| Week-4 retention, at least 35% | Needs a cohort of installs followed for four weeks, which needs reporting | Nothing. After the store listing (Phase 9), the listing's public user count is the only number across users, and it says nothing of retention |
| False-positive reveal rate, at most 10% | Reveals ÷ blurs across users needs reporting | [GR-01](/metrics/GR-01.md) on the negative corpus. Proposed for Phase 5: the popup shows the person their own blurs and reveals of the week |
| Uninstalls within 7 days, at most 20% | Needs reporting. Chrome can open a page on uninstall, but that page is a server and a request, which DV-06 and CPT-01 rule out | Nothing. The listing's public user count after Phase 9, which is not this rate |
| Breakage reports, at most 2 per 1,000 weekly users | No reporting channel and no count of weekly users | Nothing as a metric. Fail-open behaviour is a pass or fail case (golden pages with an injected error), and the "!" badge tells the person[^architecture] |
| Flash rate, 0% adapter sites, at most 1% generic | Measurable in the evals | Kept unchanged as [DR-02](/metrics/DR-02.md), a driver because it is half of NS-01 |
| Added main-thread time p95, at most 30 ms | Not across users; measurable in the evals | Kept as [GR-03](/metrics/GR-03.md), on the CI machine |
| Network calls while browsing, exactly 0 | Measurable in the evals, and the same on every device | Kept as [GR-02](/metrics/GR-02.md) |
| Scanner long tasks over 50 ms, 0 per 100 scroll events; heap with 20 packs at most 30 MB | Measurable in the evals | Kept as pass bars of the scroll and performance evals, which fail the gate on their own. Not key metrics, so the guardrails stay three; each is named in [GR-03](/metrics/GR-03.md) as part of its guard against gaming |

## Rejected as product metrics

| Candidate | Why rejected |
|---|---|
| Raw counts: blurs, pages scanned, terms in the packs | More is not better. A count of blurs rises with over-blocking, and a count of terms rises with common words |
| Satisfaction with no instrument: store stars, reviews | Nobody can audit them from a run; they arrive after Phase 9 from a few people, and the product has no channel of its own to ask |
| Token counts | The product makes no model call. Tokens are a cost of the gate skills, watched with `make skill-costs`, not a product metric |
| The listing's public user count | It exists only after Phase 9 and moves with the listing's wording and the store's ranking, not with protection |

# 5. Dashboard and alert mapping

There is no hosted dashboard, by design: no server. The panels are what the repository already
prints, and the alert is the gate. Each metric's eval and its case under `evals/cases/` are written
at the next gate (`write-evals`) and in the phase named; until then `make trace` lists the metric as a
gap.

| Metric | Panel | Alert | From |
|---|---|---|---|
| NS-01 | `make trace` (the metric, its cases, their last verdicts); the CI job's eval output | `make gate` red, at the pre-push hook and in CI | Phase 1, one page; Phases 3–4, the corpus |
| DR-01 | The same | The same | Phase 1, growing |
| DR-02 | The same | The same; any adapter-site flash fails the gate | Phase 3 |
| DR-03 | The same | The same | Phase 7 |
| GR-01 | The same; proposed for Phase 5, the person's own week in the popup | The same | Phase 2 |
| GR-02 | The same | The same; never cut | Phase 1 |
| GR-03 | The same | The same | Phase 8 |

**Before any value is written,** each metric needs an attested computation under
`docs/computations/`. That means the command that runs its eval, the receipt a run hands back, and an
attester in plain Python. The kit's eval pass rate does not apply here, because the evals are
TypeScript tests, not the kit's Python harness ([the method](/METHOD.md)). The computations come
with the eval runner in Phase 1.

[^brief]: "Spoiler Guard: the product brief"
[^users]: "Users: who Spoiler Guard serves, the moments it serves them in, and its use cases"
[^architecture]: "Architecture: how Spoiler Guard blurs before paint, keeps the block list from the page, and trusts only signed data"
[^plan]: "Plan: Spoiler Guard, from the gate ladder to the first release"
[^competitors]: "Audit, competitors"
