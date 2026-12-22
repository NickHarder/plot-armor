---
okf_version: "0.2"
---

# Architecture

* [Architecture: how Spoiler Guard blurs before paint, keeps the block list from the page, and trusts only signed data](ARCHITECTURE.md) - The architecture of Spoiler Guard (content script, popup, service worker, daily signed download and the pipeline behind it), with its trust boundaries, one page traced end to end, the verification design, failure per dependency, the latency budget, the deviation register, the traceability matrix and the Game of Thrones tracer bullet.

# Audit

* [Audit: what Spoiler Guard builds on, before any product code](AUDIT.md) - The hard-gate audit of the platform, sites, data sources and competitors Spoiler Guard depends on (Manifest V3 in Chromium 141, the pages of YouTube, Reddit, X and Google, TVmaze, Wikipedia pageviews, Wikidata, Fandom, and 46 store competitors), with every finding reproduced and the decision it forces on the plan.

# Deliverables

* [Deliverables: every requirement of the brief and where it is met](DELIVERABLES.md) - Each requirement, guardrail and pass bar of the Spoiler Guard brief, with the phase of the plan that meets it, its status and how it will be proved.

# Key Metrics

* [Key metrics: Protected Watches per week, what drives it and what guards it](KEY_METRICS.md) - The north star of Spoiler Guard, its three drivers and three guardrails, each measured in the deterministic eval suite because the first release reports nothing from users (DV-06), with the brief's targets that cannot be measured across users, what stands in for each, and where each metric shows and alerts.

# Method

* [Method: gated, skill-driven delivery](METHOD.md) - The gates this project moves through, the skill behind each one, and the build order.

# Plan

* [Plan: Spoiler Guard, from the gate ladder to the first release](PLAN.md) - The plan the owner approves for Spoiler Guard, a deterministic Chrome extension that blurs spoilers; the gates first, then the Game of Thrones tracer bullet, then one vertical slice at a time.

# Users

* [Users: who Spoiler Guard serves, the moments it serves them in, and its use cases](USERS.md) - The personas (Maya and Dev served by the first release; Lena, Priya and Sam as boundaries), the actors the product refuses, the moments in their day, and the use cases UC-01 to UC-07 with the alternative each one beats, drawn from the brief, the plan and the approved audit.

# Subdirectories

* [audit](audit/index.md) - 6 concepts: Audit Area.
* [guides](guides/index.md) - 2 concepts: Guide, Plan.
* [listing](listing/index.md) - 2 concepts: Store Listing.
* [metrics](metrics/index.md) - 7 concepts: Metric.
* [references](references/index.md) - 2 concepts: Brief, Reference.

# History

* [log.md](log.md) - What changed and why, newest first.
