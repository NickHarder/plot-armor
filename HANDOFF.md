# Handoff: Spoiler Guard

If you are picking this work up, human or model: read this file top to bottom first. The `handoff` skill
refreshes it; it describes the current state.

Last updated: 2026-10-19, from a Claude Code cloud session. The work runs in the cloud from here on.

## Where things stand

Gates 0 to 3 are approved: [docs/PLAN.md](docs/PLAN.md), [docs/DELIVERABLES.md](docs/DELIVERABLES.md),
[docs/AUDIT.md](docs/AUDIT.md), [docs/USERS.md](docs/USERS.md) and
[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md). `USERS.md` then gained the metric ids, so it waits for
re-approval. Gate 4 is drafted: [docs/KEY_METRICS.md](docs/KEY_METRICS.md) and `docs/metrics/`
(NS-01, DR-01 to DR-03, GR-01 to GR-03), all measured in the deterministic eval suite, none collected
from users (DV-06), with open questions for the owner. The next gate is `write-evals`.

| Area | State | Proof |
|---|---|---|
| Scaffold | Neutral core, GitHub Actions CI, no Python layer, no demo, skills vendored; matches `copier copy` of v0.15.2 file for file (only the generated index files and `_src_path` differ) | `.copier-answers.yml` (ai-kit `v0.15.2`) |
| Brief | Written, draft | `docs/references/brief.md` |
| Gate | Green: lint (15 skills, bundle check clean) and secrets (gitleaks, no leaks) | `make gate` |
| Gate ladder | Gates 0–3 approved (USERS.md re-approval for its metric ids); Gate 4 (key metrics) drafted, waits on the owner; Gate 5 (evals) next | `make docs-status` |
| Product code | None, by design: none before `docs/AUDIT.md` | — |

## Next steps, in order

1. The owner answers the key metrics' questions and approves `docs/KEY_METRICS.md`, its metrics and
   the re-touched `docs/USERS.md`.
2. Then `write-evals`.
3. Phase 1 of the plan, the tracer bullet: the Game of Thrones pack, "GoT" in the popup, blur on any
   page, click to reveal, test first, one golden-page eval, with Biome, `tsc` and Vitest added to the
   gate and CI.

## Open, for the owner

- **You act:** the name. "Spoiler Guard" stays the placeholder (the repository is `shield-guard`);
  the owner wants to brainstorm the real name before the store listing (creative call).
- **You act:** answer the key metrics' questions (the north star's check-in, the 5-pages-per-watch
  assumption behind 0.98, the per-page against per-container conflict, DR-03's starting 0.80, a
  local popup panel in Phase 5), then approve `docs/KEY_METRICS.md`, `docs/metrics/` and
  `docs/USERS.md` (approval).
- **You act:** "SpoilerGuard" and "Fandom Spoiler Guard" are taken in the store; the name brainstorm
  starts from that (creative call).
- ai-kit has no TypeScript layer: this project adds its own gate groups in Phase 1, so a later
  `copier update` conflicts in `scripts/gate.sh` and `scripts/kit.conf` until the kit gets one.

## Where everything is

- `AGENTS.md`: instructions for coding agents (commands, working rules).
- `docs/index.md`: what the project knows, a level at a time; `docs/METHOD.md` is the gates and the
  build order; `docs/references/brief.md` is the brief.
- `docs/log.md`: what changed and why, newest first.
- `.claude/skills/`: the skill behind each gate.
- `scripts/gate.sh`: the one definition of what a push must pass.

## Do not commit

In `AGENTS.md`.

## Settled; do not reopen without the owner

The decision table in `docs/references/brief.md`: no AI calls in the product; free keyless APIs
allowed; the full gate ladder; the GoT tracer bullet; a placeholder name. And the kickoff's, in
`docs/PLAN.md` (2026-10-19): work in the cloud; TypeScript in this project's gate; esbuild and
`tsc`; no deadline; a CI-built zip before the store; Instagram after the first release.

## History

In `docs/log.md`, newest first.
