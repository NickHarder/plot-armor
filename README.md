# Plot Armor

A Chrome extension that blurs spoilers for the shows and films you choose, and suggests trending titles to block, with no AI calls.

**Install it:** [Plot Armor on the Chrome Web Store](https://chromewebstore.google.com/detail/plot-armor/lgadnhmifdlafjompobnbaoogfjcjnej).

## Quick start

```bash
make bootstrap    # once per clone: what the gate needs, and the git hooks
make gate         # everything a push must pass; $0, offline
```

`make bootstrap` also installs the Node packages and, outside Claude Code's cloud, Playwright's
Chromium, which the golden pages run in. It needs Node.js 22 or later.

## Try the extension

```bash
npm run build     # writes the unpacked extension into dist/
```

In Chrome, open `chrome://extensions`, turn on Developer mode, choose **Load unpacked** and pick
`dist/`. Open the extension's popup, type `GoT`, choose **Add**, then open any page that names
"Red Wedding": the block is blurred, and a click reveals it. CI builds the same extension as the
`plot-armor` zip on every pull request.

## Try the image add-on

```bash
node scripts/build_addon.ts   # writes Plot Armor Images into dist-addon/
```

Plot Armor Images reads the text inside pictures (memes, screenshots) in the browser and blurs those
that name a blocked title. It works only beside Plot Armor: load `dist-addon/` unpacked as well.
Built this way it asks the published Plot Armor; to try it with an unpacked Plot Armor, build both
with the test keys as `tests/support/build-test-extension.ts` does. CI builds it as the
`plot-armor-images` zip. Its popup also has a picture match (beta, off by default) that compares
pictures with reference vectors of the blocked shows, made weekly by the Trending workflow
(`pipeline/picture_run.ts`) and published beside the daily file; it blurs known spoiler pictures
from the community list (fingerprints reviewed in the packs repository; `node
scripts/fingerprint_picture.ts picture.jpg` prints one); and where Chrome's on-device AI is ready,
a blurred picture's hover card offers "Ask AI". Before it is published, its Chrome Web Store id goes into
`src/worker/companion-ids.json`, so Plot Armor answers it.

## Turn on trending (once)

The trending file, rebuilt every week, is signed in CI and checked by the extension, so the key is yours to make:

```bash
node scripts/make_signing_key.ts    # writes the public key into the extension; prints the private key
git add src/worker/keys/daily-signing-public-key.json && git commit -m "feat: the daily signing key"
```

Add the printed private key as the repository secret `PLOT_ARMOR_SIGNING_KEY` (Settings →
Secrets and variables → Actions). Until the key is committed, the extension downloads nothing.

`scripts/owner_setup_mac.sh` does all of this from a Mac in one run (it needs git, Node.js 22
and the GitHub CLI signed in), and is safe to run again. By hand:

This repository is private, so the signed file and the privacy page are published from a small
public one, `NickHarder/plot-armor-site` (its files: `templates/site-repository/`):

1. Create `plot-armor-site` on GitHub, public, and copy in the files of
   `templates/site-repository/`.
2. Make a key pair for it: `ssh-keygen -t ed25519 -N "" -C plot-armor-trending -f plot-armor-site-key`.
3. In `plot-armor-site`: Settings → Deploy keys → Add, paste `plot-armor-site-key.pub`, tick
   "Allow write access". Then Settings → Pages → Source: "Deploy from a branch", `main`, `/`.
4. In this repository: add `plot-armor-site-key` (the private half) as the secret
   `PLOT_ARMOR_SITE_DEPLOY_KEY`, then delete both key files from your machine.
5. Run the Trending workflow once from the Actions tab. The extension downloads
   `https://nickharder.github.io/plot-armor-site/daily.json`, and the store listing links to
   `privacy.html` beside it.

The same file carries the packs generated in that run for trending titles without a curated one, and
the community packs of `NickHarder/plot-armor-packs` (its files: `templates/packs-repository/`;
its check reads this private repository with a read-only fine-grained token saved there as
`PLOT_ARMOR_READ_TOKEN`).

## Record real pages (on your Mac)

The adapters for X, Instagram and Google are written against real pages, which only a logged-in
browser on your machine can load. Recording keeps each page's structure and replaces every word,
name, link and image address, so nothing personal is committed.

```bash
npm run record -- --site x          # also instagram, google, reddit, youtube; or no --site for all
npm run canary                      # check the adapters against what was recorded
npm run canary -- --live            # the same against the live sites, from the recording profile
```

A Chromium window opens with its own profile (in `~/.plot-armor/recording-profile`, outside the
repository): log in there once, scroll a little on each page, and press Enter in the terminal to
save it into `evals/pages/recorded/`. Review the files with `git diff` before committing them.

## What's here

Skills, which Claude Code and Cursor both run from `.claude/skills/`:

| Skill | What it does | Who starts it | Writes |
|---|---|---|---|
| `kickoff` | Turns your brief into the plan, the gate ladder and the deliverables | You, by name | `docs/PLAN.md`, `docs/DELIVERABLES.md` |
| `audit-codebase` | Audits what the project builds on, one sub-agent per area | An agent, within the cap | `docs/AUDIT.md` |
| `define-personas` | The users, the moments in their day, the use cases | An agent, within the cap | `docs/USERS.md` |
| `plan-architecture` | Trust boundaries, one request traced, the tracer bullet | An agent, within the cap | `docs/ARCHITECTURE.md` |
| `define-key-metrics` | One north star, its drivers and guardrails, each with a real source | An agent, within the cap | `docs/KEY_METRICS.md`, `docs/metrics/` |
| `write-evals` | Eval cases planned from the north star down, each naming what it guards | An agent, within the cap | cases under `evals/` |
| `align` | Before a plan or a feature: what the repository settles, then only the questions that change the work, then the work | You, or an agent, when it fits | nothing: questions, then the work |
| `handoff` | Says where things stand, so the next session starts from the repository | An agent, when it fits | `HANDOFF.md` |
| `look-ahead` | Closes a change in one pull request: what else has to change with it | An agent, when it fits | the documents, tests, handoff and log of the branch |
| `blockers` | What blocks the work now, and where the plan will need you | An agent, when it fits | nothing: a report |
| `estimate-tokens` | What a skill will cost, from what it cost before | An agent, when it fits | nothing: a number |
| `defend-decision` | Claim, evidence, alternative, why rejected, how to reverse | An agent, when it fits | a decision block in the document at hand |
| `write-okf-concept` | Keeps every document a concept of the bundle | An agent, when it fits | any document under `docs/` |
| `audit-security` | The slow security scan: secrets, static analysis, dependencies | You, by name | `docs/audit/security-review.md` |
| `set-up-deploy` | The deploy path through CI: dev on every merge, production after your approval | You, by name | the deploy workflow, a decision record, the handoff |

"Within the cap": a first run goes and sets the estimate; a second run, or one estimated over
`SKILL_RUN_CAP_TOKENS` in `scripts/kit.conf`, asks you first.

The commands you will use most: `make bootstrap` once per clone, `make gate` before a push,
`make blockers` for what waits on you, `make docs-status` for where each document stands, and
`make docs-approve DOC=<file>` to approve one (yours alone). `make help` lists every command.

## Where to look

- [`HANDOFF.md`](HANDOFF.md): where things stand.
- [`AGENTS.md`](AGENTS.md): the working rules and conventions, for people and for coding agents.
- [`docs/index.md`](docs/index.md): what the project knows, a level at a time.
  [`docs/METHOD.md`](docs/METHOD.md) is the gates this project moves through, and the build order.

## Privacy and performance

The popup's "What it reads, keeps and sends" opens the privacy page (`src/popup/privacy.html`);
"Sites-only" keeps the extension to the adapter sites. The performance eval is not in the gate yet
(its bar waits for the owner); `npm run measure:performance` prints its numbers.

## Release

Raise the version in `manifest.json`, merge, and tag `v<version>` on `main`: the Release workflow
packages the build reproducibly, checks it, and drafts a GitHub release with the zip and its SHA-256
to upload to the Chrome Web Store. `docs/listing/store-listing.md` is the listing.
