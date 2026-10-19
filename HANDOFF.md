# Handoff: Spoiler Guard

If you are picking this work up, human or model: read this file top to bottom first. The `handoff` skill
refreshes it; it describes the current state.

Last updated: 2026-10-19, from a Claude Code cloud session. The work runs in the cloud from here on.

## Where things stand

Gates 0 to 4 are approved: [docs/PLAN.md](docs/PLAN.md), [docs/DELIVERABLES.md](docs/DELIVERABLES.md),
[docs/AUDIT.md](docs/AUDIT.md), [docs/USERS.md](docs/USERS.md),
[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) and [docs/KEY_METRICS.md](docs/KEY_METRICS.md) with
`docs/metrics/`. Gate 5's suite is written: 27 YAML cases under `evals/cases/`, every floor of the
trace on in `evals/thresholds.yaml`, `make trace` with no gaps, and the schema in
[docs/guides/evals.md](docs/guides/evals.md). The eight core cases belong to the tracer bullet and
stay red until Phase 1 builds what they test. The next step is **Phase 1, the tracer bullet**.

| Area | State | Proof |
|---|---|---|
| Scaffold | Neutral core, GitHub Actions CI, no Python layer, no demo, skills vendored; matches `copier copy` of v0.15.2 file for file (only the generated index files and `_src_path` differ) | `.copier-answers.yml` (ai-kit `v0.15.2`) |
| Brief | Written, draft | `docs/references/brief.md` |
| Gate | Green: lint (15 skills, bundle check clean) and secrets (gitleaks, no leaks) | `make gate` |
| Gate ladder | Gates 0–4 approved; Gate 5's eval suite written (27 cases, trace without gaps), waits on the owner; Phase 1 next | `make docs-status`; `make trace` |
| Product code | None, by design: none before `docs/AUDIT.md` | — |

## Next steps, in order

1. The owner reviews the eval suite (`evals/cases/`, `docs/guides/evals.md`).
2. Phase 1 of the plan, the tracer bullet: Biome, `tsc`, Vitest and Playwright into the gate and CI;
   the core cases' tests written first and seen red; the Game of Thrones pack, "GoT" in the popup,
   blur on any page, click to reveal; gate green.

## Open, for the owner

- **You act:** the name. "Spoiler Guard" stays the placeholder (the repository is `shield-guard`);
  the owner wants to brainstorm the real name before the store listing (creative call).
- **You act:** review the eval suite and approve `docs/guides/evals.md` (approval).
- **You act:** "SpoilerGuard" and "Fandom Spoiler Guard" are taken in the store; the name brainstorm
  starts from that (creative call).
- ai-kit has no TypeScript layer: this project adds its own gate groups in Phase 1, so a later
  `copier update` conflicts in `scripts/gate.sh` and `scripts/kit.conf` until the kit gets one. The
  kit's `make trace` also reads no eval suite unless the Python harness is on; this project sets
  `EVALS=1` and passes `--evals` in the `Makefile`, two more lines for the kit to take back.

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
