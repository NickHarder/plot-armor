# Handoff: Spoiler Guard

If you are picking this work up, human or model: read this file top to bottom first. The `handoff` skill
refreshes it; it describes the current state.

Last updated: 2026-10-19, from a Claude Code cloud session. The work runs in the cloud from here on.

## Where things stand

Gates 0 to 5 are approved, and **Phase 1, the tracer bullet, is built and green**: type "GoT" in
the popup, it resolves to Game of Thrones and its term count, the service worker merges the pack,
and the content script blurs every labelled spoiler on the golden page before it paints, leaves
innocent text alone, reveals one block on a click, writes no term into the page and makes no
request. `make gate` runs it all (groups `lint`, `ts`, `golden`, `secrets`), and CI's `extension`
job runs the same and uploads the zip. The branch waits for the owner's go to open its pull
request. The next phase is **Phase 2, the matcher stops over-blocking**.

| Area | State | Proof |
|---|---|---|
| Scaffold | Neutral core, GitHub Actions CI, no Python layer, no demo, skills vendored; matches `copier copy` of v0.15.2 file for file (only the generated index files and `_src_path` differ) | `.copier-answers.yml` (ai-kit `v0.15.2`) |
| Brief | Written, draft | `docs/references/brief.md` |
| Gate | Green: lint, ts (Biome, `tsc`, 10 Vitest tests), golden (5 Playwright tests in Chromium), secrets | `make gate` |
| Gate ladder | Gates 0–5 approved; Phase 1 (tracer bullet) green; Phase 2 next | `make docs-status`; `make trace` |
| Product code | The tracer bullet: `src/` (matcher, packs, storage, worker, popup, content script), `packs/game-of-thrones.json`, `manifest.json` | `make gate`; `npm run build`, then load `dist/` unpacked |

## Next steps, in order

1. The owner says to open the pull request for `feat/kit-and-tracer-bullet`; CI's first run of
   the `extension` job is the proof on GitHub's machines.
2. Phase 2 of the plan: every pack field, the scorer, attributes and link slugs, five curated packs,
   the common-word linter, the worked example (MT-04, MT-05, PK-01 first, red).

## Open, for the owner

- **You act:** the name. "Spoiler Guard" stays the placeholder (the repository is `shield-guard`);
  the owner wants to brainstorm the real name before the store listing (creative call).
- **You act:** say to open the pull request for this branch (push).
- **You act:** on the Mac, `make bootstrap` now runs `npm ci` and installs Playwright's Chromium
  for the gate's `ts` and `golden` groups (install, on your machine).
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
