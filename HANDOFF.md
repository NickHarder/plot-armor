# Handoff: Plot Armor

If you are picking this work up, human or model: read this file top to bottom first. The `handoff` skill
refreshes it; it describes the current state.

Last updated: 2026-10-19, from a Claude Code cloud session. The work runs in the cloud from here on.

## Where things stand

Gates 0 to 5 are approved. Phases 1 to 9 are merged (pull requests #1 to #10), and Phase 10's
slices are merged too (#11 to #22):

| Slice | What it gives | Proof |
|---|---|---|
| Scanner redesign (#11) | One walk per changed part of the page; p95 186 to 105 ms | GP-10, PF-01 (bar 30 ms, the owner's) |
| Faster trending (#12) | The run follows the pageviews; the week's film releases join | TR-06 |
| Expiring blocks (#13) | Until a chosen day, or until marked watched | UI-07, UI-08 |
| Pack files (#14) | Export a pack or your own terms; import a friend's after the checks | PK-09, PK-10 |
| Slur list as hashes (#15) | The extension ships no slur in plain text | RL-04 |
| Firefox (#16) | The same code with a Firefox manifest, run in real Firefox in CI | RL-05, RL-06 |
| Episode scoping (#18, #19, #21) | Names met by your episode stop blurring; curated TV packs placed (owner-approved draft); the daily run places trending TV packs from Fandom | GP-11, PK-11, PK-12, PK-13 |
| Hidden scores (#20) | A team's results blur until "I watched the game" | GP-12, MT-06 |
| Community packs (#22) | The check, the daily intake and a Community badge; `plot-armor-packs` is open, its check passing | PK-14 |

Trending is live since 2026-10-19: the signed daily file is at
`https://nickharder.github.io/plot-armor-site/daily.json`, and the extension's check accepts it
with the production key. This repository is `plot-armor`, private; `plot-armor-site` and
`plot-armor-packs` are public. What waits on the owner: the Chrome Web Store and addons.mozilla.org accounts and the uploads the Release workflow
drafts; the approvals of the listing, the images, the privacy wording and the documents changed
since their approval; the recordings for Phase 4b's adapters and PF-01's
re-measurement. TR-02 is met: Wikipedia's cast lists give new films their packs, 16 of 20 frozen
suggestions (DQ-09).

| Area | State | Proof |
|---|---|---|
| Scaffold | Neutral core, GitHub Actions CI, no Python layer, no demo, skills vendored; matches `copier copy` of v0.15.2 file for file (only the generated index files and `_src_path` differ) | `.copier-answers.yml` (ai-kit `v0.15.2`) |
| Brief | Written, draft | `docs/references/brief.md` |
| Gate | Green: lint, ts (Biome, `tsc`, 136 Vitest tests), golden (31 Playwright tests in Chromium), secrets; RL-06 in Firefox in CI | `make gate` |
| Gate ladder | Gates 0–5 approved; Phases 1–10 and Phase 4b's tools built; Phase 4b's adapters wait on recordings | `make docs-status`; `make trace` |
| Product code | `src/` (matcher, packs, storage, worker, popup, content script, site adapters), five curated packs in `packs/`, `pipeline/` (trending, generated and community packs, signing), `manifest.json` and the Firefox manifest of `scripts/firefox_manifest.ts` | `make gate`; `npm run build`, then load `dist/` unpacked |

## Next steps, in order

1. Watch the daily Trending run (18:17 UTC); a failed run keeps yesterday's file live.
2. The owner records pages on the Mac; then Phase 4b, part two.
3. The owner decides PF-01 (a restated bar, or more scanner work; PERF-05 has the measurements:
   p95 88 to 98 ms after the latest cuts, against 30 ms).
4. Build the dormant paid plan before the release tag (`docs/guides/paid-plan.md`, the owner's
   answers of 2026-10-19: extras only, signed licence keys, disclosed now); the daily file must
   accept fields it does not know before version 1 ships.
5. The owner's release steps (`docs/listing/store-listing.md`, "How a release reaches the store").
6. Community pull requests in `plot-armor-packs` are reviewed and merged by the owner.

## Open, for the owner

- **You act:** approve the paid plan's disclosure lines for the listing and the privacy page, in `docs/guides/paid-plan.md` (creative call).
- **You act:** approve DV-11 to DV-14 in `docs/ARCHITECTURE.md`, DQ-09 and the DQ-01 re-measurement in `docs/audit/data-quality.md` and `docs/AUDIT.md`, and re-approve `docs/PLAN.md` and `docs/guides/evals.md` (approval).
- **You act:** register the Chrome Web Store developer account and pay its US$5 fee (paid account).
- **You act:** review community pull requests in `plot-armor-packs`; renew its `PLOT_ARMOR_READ_TOKEN` before it expires (`scripts/owner_setup_mac.sh` after deleting the secret) (approval).
- **You act:** register an addons.mozilla.org developer account; upload `plot-armor-firefox.zip` from the draft release with the source the upload asks for (the repository at the tag; `npm ci && npm run build:firefox`) (account).
- **You act:** approve the listing draft, `docs/listing/store-listing.md`, and the images in `store/images/`; say whether its description should name the Phase 10 features (expiring blocks, pack files, episode scoping, hidden scores, community packs) (creative call).
- **You act:** approve the privacy page's wording, `src/popup/privacy.html`, which now also credits Wikipedia's cast lists (creative call).
- **You act:** approve DV-05's update and DQ-01's Phase 10 note (approval).
- **You act:** approve DV-03's outcome and DV-07's note in `docs/ARCHITECTURE.md`, and PERF-05 with its AUDIT row (approval).
- **You act:** read the pack-quality checklists (`evals/fixtures/pack-quality/checklists.yaml`) and the slur list (`packs/slur-words.txt`, shipped only as hashes), both written by hand (approval).
- **You act:** on the Mac, `npm run record` (log in to X and Instagram in its window), review with `git diff`, commit `evals/pages/recorded/` (task, on your machine).
- **You act:** on the Mac, `make bootstrap` now runs `npm ci` and installs Playwright's Chromium
  for the gate's `ts` and `golden` groups (install, on your machine).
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
