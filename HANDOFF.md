# Handoff: Spoiler Guard

If you are picking this work up, human or model: read this file top to bottom first. The `handoff` skill
refreshes it; it describes the current state.

Last updated: 2026-10-19, from a Claude Code cloud session. The work runs in the cloud from here on.

## Where things stand

Gates 0 to 5 are approved, and Phases 1 to 4 and Phase 4b's recording tools are merged (pull
requests #1 to #5). **Phase 5, why it blurred and "not a spoiler", is merged with this change**: the
hover card, "Not a spoiler" rules, personal terms, the check-in and the weekly panel. Phase 4b's
adapters still **wait for the owner's recordings**. The next phase is **Phase 6, trending**, or
Phase 4b part two as soon as recordings land.

| Area | State | Proof |
|---|---|---|
| Scaffold | Neutral core, GitHub Actions CI, no Python layer, no demo, skills vendored; matches `copier copy` of v0.15.2 file for file (only the generated index files and `_src_path` differ) | `.copier-answers.yml` (ai-kit `v0.15.2`) |
| Brief | Written, draft | `docs/references/brief.md` |
| Gate | Green: lint, ts (Biome, `tsc`, 39 Vitest tests), golden (18 Playwright tests in Chromium), secrets | `make gate` |
| Gate ladder | Gates 0–5 approved; Phases 1–5 and Phase 4b's tools merged; Phase 4b's adapters wait on recordings | `make docs-status`; `make trace` |
| Product code | The tracer bullet: `src/` (matcher, packs, storage, worker, popup, content script), `packs/game-of-thrones.json`, `manifest.json` | `make gate`; `npm run build`, then load `dist/` unpacked |

## Next steps, in order

1. The owner records pages on the Mac (`npm run record`, README) and commits them; then Phase 4b,
   part two: the Instagram probe (DV-08), the Google, X and Instagram adapters, the nightly canaries.
2. Phase 6 of the plan: trending suggestions (TR-01 to TR-03, PK-02, PV-02 first, red), the daily
   signed download, GitHub Pages.

## Open, for the owner

- **You act:** the name. "Spoiler Guard" stays the placeholder (the repository is `shield-guard`);
  the owner wants to brainstorm the real name before the store listing (creative call).
- **You act:** approve DV-10 in `docs/ARCHITECTURE.md` and re-approve `docs/guides/evals.md` (UI-04, UI-05 added) (approval).
- **You act:** on the Mac, `npm run record` (log in to X and Instagram in its window), review with `git diff`, commit `evals/pages/recorded/` (task, on your machine).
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
