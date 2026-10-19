# Handoff: Spoiler Guard

If you are picking this work up, human or model: read this file top to bottom first. The `handoff` skill
refreshes it; it describes the current state.

Last updated: 2026-10-19, from a Claude Code cloud session. The work runs in the cloud from here on.

## Where things stand

Gates 0 to 5 are approved, and Phases 1 to 5 and Phase 4b's recording tools are merged (pull
requests #1 to #7); Phases 7 to 9 are pull requests #8 to #10. Phase 10's first slice, the scanner redesign, is
pull request #11 (PF-01's p95 from 186 to 105 ms; the bar stays at 30 ms and is measured again on
the owner's recordings). Phase 10's second slice, faster trending, is pull request #12:
the run follows the pageviews' publication, and the week's widely covered film releases take up
to five places (TR-06). Phase 10's third slice, expiring blocks, is pull request #13 (UI-07, UI-08). The fourth,
packs shared as files, is pull request #14 (PK-09, PK-10). The slur list shipping only as
hashes, at the owner's request, is pull request #15 (RL-04). Firefox, the fifth slice, is pull request
#16 (RL-05, RL-06); roadmap step 4 is done in code. Episode-aware scoping, the sixth slice, is
pull request #18 (GP-11, PK-11). First appearances for the four curated TV packs are pull request
#19 (PK-12), and hidden scores, the seventh slice, pull request #20 (GP-12, MT-06). The daily
run placing generated TV packs' terms by Fandom's first-seen episode is pull request #21 (PK-13).
**Reviewed community packs, the eighth slice, are merged with this change** (PK-14): the check,
the daily build's intake and the Community badge; the packs repository waits for the owner. Phase 9
brought the release check, a reproducible package, the Release
workflow, the listing draft, placeholder icons and store images. Phase 8 brought the privacy page, sites-only mode, the allow-list, and
the performance eval, whose bar (PF-01) measured p95 186 ms against 30 ms and waits for the owner
(PERF-05). Phase 7 brought packs generated from structured names and carried in
the signed daily file, the hidden term list by first appearance, the quality badge, strict mode,
and the bad-faith checks. TR-02 (80% of suggestions with a pack) measured 40% and waits for the
owner (DQ-09). Trending goes live once the owner makes the signing key and turns on GitHub Pages.
Phase 4b's adapters still wait for the owner's recordings. The first release now waits on the owner: the name, the
developer account, the approvals, the signing key, and the upload of the zip the Release workflow
drafts. Phase 10 follows, planned as each slice starts.

| Area | State | Proof |
|---|---|---|
| Scaffold | Neutral core, GitHub Actions CI, no Python layer, no demo, skills vendored; matches `copier copy` of v0.15.2 file for file (only the generated index files and `_src_path` differ) | `.copier-answers.yml` (ai-kit `v0.15.2`) |
| Brief | Written, draft | `docs/references/brief.md` |
| Gate | Green: lint, ts (Biome, `tsc`, 131 Vitest tests), golden (31 Playwright tests in Chromium), secrets; RL-06 in Firefox in CI | `make gate` |
| Gate ladder | Gates 0–5 approved; Phases 1–8 and Phase 4b's tools built; Phase 4b's adapters wait on recordings | `make docs-status`; `make trace` |
| Product code | The tracer bullet: `src/` (matcher, packs, storage, worker, popup, content script), `packs/game-of-thrones.json`, `manifest.json` | `make gate`; `npm run build`, then load `dist/` unpacked |

## Next steps, in order

1. The owner makes the signing key, adds the secret and turns on GitHub Pages (README); the
   Trending workflow's first manual run is then the live check.
2. The owner records pages on the Mac; then Phase 4b, part two.
3. The owner decides TR-02 (a film cast source, or a restated bar) and PF-01 (a scanner redesign,
   or a restated bar; PERF-05 lists the design).
4. The owner's release steps (`docs/listing/store-listing.md`, "How a release reaches the store").

## Open, for the owner

- **You act:** the name. "Spoiler Guard" stays the placeholder (the repository is `shield-guard`);
  the owner wants to brainstorm the real name before the store listing (creative call).
- **You act:** on the Mac, `node scripts/make_signing_key.ts`; commit the public key; add the private key as the secret `SPOILER_GUARD_SIGNING_KEY`; set GitHub Pages to deploy from GitHub Actions; run the Trending workflow once (task, on your machine).
- **You act:** approve DV-11 to DV-14 in `docs/ARCHITECTURE.md`, DQ-09 and the DQ-01 re-measurement in `docs/audit/data-quality.md` and `docs/AUDIT.md`, and re-approve `docs/PLAN.md` and `docs/guides/evals.md` (approval).
- **You act:** choose the name, then run `node scripts/make_store_images.ts` to redraw the images with it (creative call).
- **You act:** register the Chrome Web Store developer account and pay its US$5 fee (paid account).
- **You act:** create the public repository `NickHarder/shield-guard-packs` (empty) and give the Claude GitHub App access to it; its files are ready in `templates/packs-repository/` (account).
- **You act:** register an addons.mozilla.org developer account; upload `spoiler-guard-firefox.zip` from the draft release with the source the upload asks for (the repository at the tag; `npm ci && npm run build:firefox`) (account).
- **You act:** approve the listing draft, `docs/listing/store-listing.md`, and the images in `store/images/` (creative call).
- **You act:** approve the privacy page's wording, `src/popup/privacy.html` (creative call).
- **You act:** approve DV-05's update and DQ-01's Phase 10 note (approval).
- **You act:** approve DV-03's outcome and DV-07's note in `docs/ARCHITECTURE.md`, and PERF-05 with its AUDIT row (approval).
- **You act:** decide TR-02: on the frozen sources 8 of 20 trending suggestions have a pack; a film cast source or a restated bar (approval).
- **You act:** read the pack-quality checklists (`evals/fixtures/pack-quality/checklists.yaml`) and the slur list (`packs/slur-words.txt`, shipped only as hashes), both written by hand (approval).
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
