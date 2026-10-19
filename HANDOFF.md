# Handoff: Spoiler Guard

If you are picking this work up, human or model: read this file top to bottom first. The `handoff` skill
refreshes it; it describes the current state.

Last updated: 2026-10-19, from a Claude Code cloud session. The work runs in the cloud from here on.

## Where things stand

Gates 0 and 1 are done and approved by the owner: [docs/PLAN.md](docs/PLAN.md),
[docs/DELIVERABLES.md](docs/DELIVERABLES.md) and [docs/AUDIT.md](docs/AUDIT.md) with its areas
under `docs/audit/`. The plan then took the owner's answers to the audit, so it **waits for the
owner's approval again**. Gate 2 is drafted: [docs/USERS.md](docs/USERS.md), with many persona
fields marked **Owner to answer:**. The next gate, `plan-architecture`, starts once `USERS.md` is
answered and approved.

| Area | State | Proof |
|---|---|---|
| Scaffold | Neutral core, GitHub Actions CI, no Python layer, no demo, skills vendored; matches `copier copy` of v0.15.2 file for file (only the generated index files and `_src_path` differ) | `.copier-answers.yml` (ai-kit `v0.15.2`) |
| Brief | Written, draft | `docs/references/brief.md` |
| Gate | Green: lint (15 skills, bundle check clean) and secrets (gitleaks, no leaks) | `make gate` |
| Gate ladder | Gates 0–1 approved (the plan's post-audit edit awaits re-approval); Gate 2 (personas) drafted, waits on the owner's answers; Gate 3 (architecture) next | `make docs-status` |
| Product code | None, by design: none before `docs/AUDIT.md` | — |

## Next steps, in order

1. The owner answers the **Owner to answer:** fields of `docs/USERS.md`, re-approves `docs/PLAN.md`,
   and approves `docs/USERS.md`.
2. Then the ladder in order, each artifact committed before the next: `plan-architecture`, `define-key-metrics`, `write-evals`.
3. Phase 1 of the plan, the tracer bullet: the Game of Thrones pack, "GoT" in the popup, blur on any
   page, click to reveal, test first, one golden-page eval, with Biome, `tsc` and Vitest added to the
   gate and CI.

## Open, for the owner

- **You act:** the name. "Spoiler Guard" stays the placeholder (the repository is `shield-guard`);
  the owner wants to brainstorm the real name before the store listing (creative call).
- **You act:** re-approve `docs/PLAN.md` after the post-audit decisions (approval).
- **You act:** answer the open fields of `docs/USERS.md` (each persona's day, devices and volumes;
  the moments' times; the popup, hover and "Not a spoiler" latencies; whether Maya accepts auto
  packs, whether Priya wants strict mode, how late a trending suggestion may reach Dev; whether
  Priya and Sam stay full personas), then approve it (approval).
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
