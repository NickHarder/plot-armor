# Handoff: Spoiler Guard

If you are picking this work up, human or model: read this file top to bottom first. The `handoff` skill
refreshes it; it describes the current state.

Last updated: 2026-10-19 (02:35 UTC), from a Claude app session, moving to Claude Code.

## Where things stand

The project was rendered from ai-kit v0.15.2 and nothing else has been built. The brief, with every
decision made with the owner, is [docs/references/brief.md](docs/references/brief.md). The next step
is **Gate 0, the `kickoff` skill**, with that file as the brief.

| Area | State | Proof |
|---|---|---|
| Scaffold | Neutral core, GitHub Actions CI, no Python layer, no demo, skills vendored | `.copier-answers.yml` (ai-kit `v0.15.2`) |
| Brief | Written, draft | `docs/references/brief.md` |
| Gate | Lint passed (15 skills; the bundle check found nothing); secrets not run (no gitleaks in that session) | `scripts/check_skills.sh`; `scripts/okf_bundle.py check docs --repository .` |
| Gate ladder | Gate 0 (kickoff) not started | `docs/METHOD.md` |
| Product code | None, by design: none before `docs/AUDIT.md` | — |

## Next steps, in order

1. `make tools && make bootstrap && make gate` on this clone (the earlier session could not reach
   PyPI or npm, so it never ran the real gate).
2. Run `/kickoff` with `docs/references/brief.md`. Its questions are already answered in the brief's
   decision table (2026-10-18); do not ask them again. It writes `docs/PLAN.md` and
   `docs/DELIVERABLES.md`, and adjusts `docs/METHOD.md`: the tracer bullet has no model call, and the
   evals are deterministic TypeScript tests, not the Python eval harness.
3. Then the ladder in order, each artifact committed before the next: `audit-codebase` (what the
   project builds on: Manifest V3, the competitors, the keyless data sources), `define-personas`,
   `plan-architecture`, `define-key-metrics`, `write-evals`.
4. The tracer bullet: the Game of Thrones pack, "GoT" in the popup, blur on any page, click to reveal,
   test first, one golden-page eval, gate green.

## Open, for the owner

- **You act:** the repository is named `shield-guard`; the project is `spoiler-guard`. Say whether
  to rename either before the store listing (creative call).
- **You act:** the TypeScript layer needs Biome and a test runner installed into the gate (install,
  on your machine). Your TypeScript rules (from the kit's demo layer) assume Biome and Vitest.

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
allowed; the full gate ladder; the GoT tracer bullet; a placeholder name.

## Known limitations

- The scaffold was rendered by a stand-in for `copier copy --defaults` (that session could not
  install Copier). The answers file is correct; on a machine with Copier,
  `copier copy gh:NickHarder/ai-kit <tmp> --vcs-ref v0.15.2` with the answers in
  `.copier-answers.yml`, then a diff, would confirm it file for file.

## History

In `docs/log.md`, newest first.
