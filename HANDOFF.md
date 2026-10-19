# Handoff: Spoiler Guard

If you are picking this work up, human or model: read this file top to bottom first. The `handoff` skill
refreshes it; it describes the current state.

Last updated: 2026-10-19, from a Claude Code cloud session. The work runs in the cloud from here on.

## Where things stand

Gate 0 is done: the kickoff wrote [docs/PLAN.md](docs/PLAN.md) and
[docs/DELIVERABLES.md](docs/DELIVERABLES.md) from [the brief](docs/references/brief.md), and adjusted
[docs/METHOD.md](docs/METHOD.md); the owner approved the plan on 2026-10-19. Gate 1 is written:
[docs/AUDIT.md](docs/AUDIT.md) and its six areas under `docs/audit/`, a draft that **waits for the
owner's review**, with decisions it raises (below). The next gate is `define-personas`.

| Area | State | Proof |
|---|---|---|
| Scaffold | Neutral core, GitHub Actions CI, no Python layer, no demo, skills vendored; matches `copier copy` of v0.15.2 file for file (only the generated index files and `_src_path` differ) | `.copier-answers.yml` (ai-kit `v0.15.2`) |
| Brief | Written, draft | `docs/references/brief.md` |
| Gate | Green: lint (15 skills, bundle check clean) and secrets (gitleaks, no leaks) | `make gate` |
| Gate ladder | Gate 0 done, plan approved; Gate 1 (audit) written, in draft; Gate 2 (personas) next | `docs/PLAN.md`, `docs/AUDIT.md` |
| Product code | None, by design: none before `docs/AUDIT.md` | — |

## Next steps, in order

1. The owner reviews `docs/AUDIT.md` and answers the decisions below.
2. Then the ladder in order, each artifact committed before the next: `define-personas`,
   `plan-architecture`, `define-key-metrics`, `write-evals`.
3. Phase 1 of the plan, the tracer bullet: the Game of Thrones pack, "GoT" in the popup, blur on any
   page, click to reveal, test first, one golden-page eval, with Biome, `tsc` and Vitest added to the
   gate and CI.

## Open, for the owner

- **You act:** the name. "Spoiler Guard" stays the placeholder (the repository is `shield-guard`);
  the owner wants to brainstorm the real name before the store listing (creative call).
- **You act:** approve or reopen `docs/AUDIT.md` and its areas (approval).
- **You act:** X: record test pages from a logged-in session on your machine, or defer the X
  adapter past the first release; logged out, X serves no post markup (ARCH-05) (approval).
- **You act:** where the adapter canaries run: your machine, or CI against recorded pages only; the
  live sites block a cloud machine (ARCH-04) (approval).
- **You act:** restate the differentiation: Spoilerproof already expands a title into terms, through
  its own server (CPT-01) (creative call).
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
