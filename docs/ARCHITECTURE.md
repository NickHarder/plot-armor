---
type: Architecture
title: "Architecture: how Spoiler Guard blurs before paint, keeps the block list from the page, and trusts only signed data"
description: The architecture of Spoiler Guard (content script, popup, service worker, daily signed download and the pipeline behind it), with its trust boundaries, one page traced end to end, the verification design, failure per dependency, the latency budget, the deviation register, the traceability matrix and the Game of Thrones tracer bullet.
tags: [architecture, gate]
status: stable
generated: { by: claude-code/claude-opus-5-6, at: 2026-12-22T20:45:00Z }
sources:
  - id: audit
    resource: /AUDIT.md
    title: "Audit: what Spoiler Guard builds on, before any product code"
  - id: users
    resource: /USERS.md
    title: "Users: who Spoiler Guard serves, the moments it serves them in, and its use cases"
  - id: plan
    resource: /PLAN.md
    title: "Plan: Spoiler Guard, from the gate ladder to the first release"
  - id: brief
    resource: /references/brief.md
    title: "Spoiler Guard: the product brief"
  - id: deliverables
    resource: /DELIVERABLES.md
    title: "Deliverables: every requirement of the brief and where it is met"
  - id: method
    resource: /METHOD.md
    title: "Method: gated, skill-driven delivery"
  - id: architecture-area
    resource: /audit/architecture.md
    title: "Audit, architecture"
  - id: security
    resource: /audit/security.md
    title: "Audit, security"
  - id: performance
    resource: /audit/performance.md
    title: "Audit, performance"
  - id: compliance
    resource: /audit/compliance.md
    title: "Audit, compliance"
  - id: data-quality
    resource: /audit/data-quality.md
    title: "Audit, data quality"
  - id: competitors
    resource: /audit/competitors.md
    title: "Audit, competitors"
verified:
  - { by: human:nickharder, at: 2026-10-19T13:54:51Z }
  - { by: human:nickharder, at: 2026-10-19T14:02:57Z }
  - { by: human:nickharder, at: 2026-10-19T15:49:47Z }
  - { by: human:nickharder, at: 2026-10-19T16:45:10Z }
approved_sha256: e02ea114d7a8ea048bf5d44e3fb28e1f672e9e855f3c337f66689f018aec8226
---

# What this draft stands on

[The audit](/AUDIT.md) is approved by the owner. [The users](/USERS.md) and [the plan](/PLAN.md),
amended after the personas to bring the X and Instagram adapters into the first release, are
committed drafts that wait on the owner's approval. This architecture builds on them as they stand.
Where the users mark a field **Proposed:**, this document does not treat it as evidence; the few
places where a design choice leans on one are listed in
[Where this leans on proposed fields](#where-this-leans-on-proposed-fields). No product code exists:
every path under `src/`, `packs/`, `pipeline/` and `evals/` below is planned, not written.

# 1. Summary

Spoiler Guard is a Manifest V3 extension with four parts and no server of its own: a content script
that blurs, a popup that edits the block list, a service worker that keeps the packs, and a daily
GitHub Action that builds and signs them. Nothing calls a model, and nothing touches the network
while a person browses.[^brief][^plan]

**Zero flash is the observer's job, per container.** YouTube navigates without reloading
([ARCH-02](/audit/architecture.md)) and its cards arrive 338 to 392 ms after first paint
([PERF-03](/audit/performance.md)), so hiding timed from page start would release them unscanned. A
`MutationObserver` scans each inserted subtree in its callback, before the next paint; adapter
containers stay hidden by manifest CSS until scanned; work past the 8 ms slice stays hidden until
its slice runs. The cost is a brief blank where a scan runs late, never a visible spoiler. The
hiding is a four-second CSS animation, so a card shows by itself if the content script never comes
(GP-20), and it stands down while nothing is blocked.

**A blur is kept, not just drawn.** A page that re-renders a block, writes its own label or forges
the extension's class loses to a second observer that puts the mark back, up to 50 times a block so
that no page can make it loop. Only a click or key the browser marks as the person's own reveals. A
revealed block that the page fills with other text blurs again (GP-19).

**The page learns nothing about the block list.** Page scripts read every attribute the content
script writes ([SEC-01](/audit/security.md)). The term, pack and score of each blur live in a
`WeakMap` in the isolated world; the DOM gets fixed class names only, plus fixed screen-reader
attributes on a blurred block (`role="button"`, `tabindex="0"`, `aria-label="Spoiler blocked by Plot
Armor. Press to show it."`, and `inert` on its children, all given back on reveal), and the hover is drawn in a
closed shadow root that exists only while hovered. A site can still see that a block is blurred and
that the extension is present; the privacy page says so.

**Matching is one word index.** One index, by each term's longest word, covers every active term (a combined
pattern took 2.4 ms against 92 ms term by term, [PERF-04](/audit/performance.md)), with Unicode
word boundaries ([ARCH-07](/audit/architecture.md)), full names as strong terms
([DQ-06](/audit/data-quality.md)), and the brief's weak, context and exclude rules. Each page builds
it from one merged term set; prebuilt tables are the fallback if the build breaks its budget.

**Downloaded data is signed.** A hash beside a file proves nothing ([SEC-02](/audit/security.md)),
so CI signs an index of every published file with a key held as an Actions secret, and the service
worker checks the signature with a bundled public key, then a sequence number, the schema and the
on-device linters. Any failure keeps the last good file.

**The install asks for less than the brief assumed.** Every-site access shows the strongest
warning, while optional access shows none ([CMP-02](/audit/compliance.md)). The design asks at
install for the five adapter sites only and offers every other site from the popup: a departure
from the brief (DV-03), proved testable in Phase 8 or reversed.

**Allow-rules store no domain.** A rule is a term plus a fingerprint of the container's text, so
"Not a spoiler" frees one post rather than a whole site, and keeps no list of sites visited
([CMP-05](/audit/compliance.md)).

**Failure is visible, never silent.** On an error the content script fails open, as the invariants
require, and marks the toolbar icon so the person knows that page is unprotected. A refused download
or a refused source leaves yesterday's data in place.

**The tradeoffs accepted:** adapter selectors ship with each release, so a site redesign waits for
store review; closed shadow roots and what a page draws on a canvas are not scanned, and text inside
images only by the image add-on; and
canaries on recorded pages cannot see a live redesign, which only the owner's live runs catch. The
tracer bullet, the Game of Thrones pack through every layer but the download, proves the spine with
`make gate` before any slice starts.

# Components

Five parts, each with one job. Every one of them is reached by the tracer bullet except the
download and the pipeline, which arrive with Phase 6 as their own slice.

| Component | Planned path | Runs where | Its one job |
|---|---|---|---|
| Manifest and content CSS | `manifest.json` (hand-written); `dist/content.css`, generated at build from `src/adapters/*/selectors.json` | Chromium, before any DOM exists | Inject the content script at `document_start`; hide adapter containers that are not yet scanned; define the fixed blur classes |
| Content script | `src/content/` (start, observer, scheduler, blur, hover), `src/adapters/`, `src/matcher/` | The page's tab, in the isolated world | Load the active term set, build the word index, scan every inserted container before paint, blur by class, draw the hover, take the reveal and "Not a spoiler" clicks |
| Popup | `src/popup/` | An extension page | Resolve "GoT" through the alias table, show the term count, edit the block list and personal terms, show trending, list and delete allow-rules, offer every-site access |
| Service worker | `src/worker/` (merge, download, verify) | The extension's origin, woken by events | Merge active packs into one term set on any change; validate writes from content scripts; run the daily download and its checks (Phase 6) |
| Packs and pipeline | `packs/` (bundled, with `packs/schema.json`), `pipeline/` | The package; a GitHub Action | Bundled curated packs; the daily build of `trending.json` and packs, signed in CI (Phase 6) |

## The image add-on

Plot Armor Images (`src/addon/`, built by `scripts/build_addon.ts` into `dist-addon/`) is a
second, optional extension that reads the text inside pictures, the owner's choice of 2026-12-18
to keep image reading out of Plot Armor itself. It holds no terms of its own: its worker asks Plot
Armor for the active term set and the pause through `chrome.runtime.sendMessage` to Plot Armor's id,
and Plot Armor answers only an id compiled into its build (`src/worker/companion.ts`,
`src/worker/companion-ids.json`; TB-09). Its content script watches every picture (an `<img>`,
a video's poster, a background in an element's own style), in the page and its frames, that comes within
1,200 px of the viewport; a picture of at least 120 by 48 px is fetched again by the add-on's
offscreen document, scaled, read by Tesseract.js (its LSTM WebAssembly core and English model are
bundled, about 15 MB, so nothing is downloaded while browsing) and matched with Plot Armor's own
matcher. A match blurs the picture with the term and the title on hover; a click reveals it;
"Not a spoiler" remembers the picture's address. On the adapter sites every picture is blurred from
the first frame until read (`hide-until-read.css`); elsewhere a picture blurs once read. With Plot
Armor absent, paused or blocking nothing, or in sites-only mode away from the adapter sites, the
add-on stands down (`pai-off`). The content script asks its worker how the page stands when it
starts and each time the person comes back to the page, so a change in Plot Armor shows without a
reload; the banks, email and editors Plot Armor never reads are left out of its manifest too. A
blurred picture is a button to the keyboard and screen readers, and its mark is put back when the
page redraws it. GP-14 and GP-22 check it in Chromium with both extensions loaded.

The picture match, a beta that is off until switched on in the add-on's popup, blurs a picture by
how it looks rather than by its words. The offscreen document turns each picture into a vector of
512 numbers with OpenAI's CLIP ViT-B/32 image encoder (MIT licence; the int8 ONNX export of
`Xenova/clip-vit-base-patch32`, pinned by revision and sha256 in `scripts/build_addon.ts`, about
89 MB, run by onnxruntime-web on one thread, about 155 ms a picture on this machine's CPU), and
compares it with the reference vectors of the blocked titles: a picture matches a title when at
least two of its references lie within a cosine of 0.86 (`src/addon/picture-references.ts`). The
references are computed weekly in CI by `pipeline/picture_run.ts` from each title's TVmaze
backgrounds, latest episode pictures and a poster, with the add-on's own encoder run in Chromium
(`pipeline/picture_encoder.ts`), signed with the daily file's key and published as
`picture-references.json` beside it; only vectors are published, never a picture. The add-on
downloads that file once a day and keeps it only when the signature verifies with the bundled
public key, the payload passes its checks and its sequence is newer (TB-10). The hover says "Looks
like <title> (picture match, beta)". The threshold is set on drawn test pictures (similar 0.95,
unrelated 0.51 to 0.75) and is still to be measured on real stills. GP-15 checks the match and the
refusal of a file signed with another key.

The community list of spoiler pictures, on unless switched off, catches the spoiler memes and
stills people have already flagged. A contributor adds `fingerprints/<pack-id>.json` to the public
packs repository: the pack, a credit, and each picture as a fingerprint with a short description
for the reviewer (`scripts/fingerprint_picture.ts` prints the fingerprint the add-on would make).
The fingerprint is a difference hash of 64 bits (the picture shrunk to 9 by 8 grey pixels, a bit
per pair of neighbours), which survives resizing and re-saving and cannot be turned back into the
picture. The same check (`pipeline/meme_fingerprints.ts`) runs on every pull request there and in
the daily run, which refuses an unknown pack, a missing credit, a doubled fingerprint, a link in a
description, and a fingerprint too plain to name one picture (under 8 or over 56 set bits); the
daily run signs the accepted lists as `meme-fingerprints.json` beside the daily file. The add-on
checks a picture's fingerprint before reading it: within 6 bits of a listed one for a blocked
title, it blurs as "Known spoiler picture". GP-16 checks it with a smaller, re-saved copy.

"Ask AI" is offered on a blurred picture's hover card only where Chrome's on-device model (Gemini
Nano, through the Prompt API, in extensions since Chrome 138) says it is ready. A click gives the
picture and the title's name to the model in the offscreen document (the Prompt API is not
reached from a worker), with its answer held to "spoiler", "safe" or "unsure"
(`src/addon/on-device-ai.ts`), and the card shows the answer, so a person can decide to show an
over-blurred picture without seeing it first. The add-on never downloads the model by itself; its
popup offers the download on a click, as Chrome requires. The test browsers have no model, so the
unit tests use a stand-in and GP-16 checks that the button is not offered without one.

Storage is `chrome.storage.local` only, inside its 10,485,760-byte quota, without
`unlimitedStorage` ([ARCH-08](/audit/architecture.md)): the block list, personal terms and
opt-outs, allow-rules, the merged active term set, the downloaded packs and `trending.json`, and the
download state (last good sequence number and date).

## Decisions

**Claim:** Blur before paint is guaranteed by the `MutationObserver`, per inserted container, on every page of a tab; any hiding is counted from a container's insertion, never from page start.
**Evidence:** [ARCH-01](/audit/architecture.md): an observer blurred a streamed spoiler while the parser was still running. [ARCH-02](/audit/architecture.md): after a click on a YouTube result, a page-world marker survived ("still here"), so no document loaded. [PERF-03](/audit/performance.md): first card inserted 2,254 ms against first contentful paint at 1,876 ms.[^architecture-area][^performance]
**Alternative considered:** The brief's design: hide known feed containers from `document_start`, capped at about 150 ms from page start.[^brief]
**Why rejected:** On YouTube the cap expires before the first card exists, and later pages of the tab never run `document_start` again, so it would flash on every page after the first.
**How to reverse:** None is expected; if Chromium ever ran content scripts per in-site navigation, the start-of-page layer could be added in `src/content/start.ts` without removing the observer.

**Claim:** The DOM receives only fixed class names (`sg-pending`, `sg-clear`, `sg-blur`, `sg-revealed`), the fixed screen-reader attributes of a blurred block (the same words on every block) and, while hovered, one host element with a closed shadow root; the term, pack and score stay in a `WeakMap` keyed by element in the content script.
**Evidence:** [SEC-01](/audit/security.md): the page world read `"pageWorldSeesTermAttribute": "Red Wedding"` and `"pageWorldSeesClass": "audit-blurred"`, while `chrome.runtime` stayed hidden from it.[^security]
**Alternative considered:** A `data-` attribute or `title` on each blurred block naming its term, which makes the hover trivial and survives re-renders.
**Why rejected:** It hands each person's unwatched shows to the site and its analytics with no network call by the extension, the leak [AP-02](/USERS.md#ap-02-the-pages-own-scripts-and-analytics) exists to refuse.[^users]
**How to reverse:** Not intended; the golden-page eval asserts it, so a change would have to remove that assertion first, with its reason.

**Claim:** One word index over the merged active term set (`src/matcher/word-index.ts`), built by the content script on each page load and rebuilt only when `storage.onChanged` reports a new term set. Until December 2026 it was an Aho-Corasick automaton; since a term only ever counts as a whole word or phrase, a lookup by word finds the same terms and builds faster (PF-01).
**Evidence:** [PERF-04](/audit/performance.md): 5,144 terms over 30,155 characters, combined pattern median 2.4 ms, one search per term median 92.3 ms.[^performance]
Since then the service worker also stores what each term is filed under, three characters a term (`wordCodesOf`), because hashing 20 packs' terms took about 5 of a page's milliseconds.
**Alternative considered:** Store the index's finished tables, so a page only loads them.
**Why rejected:** The tables are far larger than the codes: reading them from storage was measured slower than building them ([PERF-05](/audit/performance.md)).
**How to reverse:** Leave `wordCodes` out of the stored term set: a page then works the codes out itself, as it does for codes of another version.

**Claim:** A blur is as strong as what it covers needs: the stylesheet blurs by the block's text size, and before the frame that first shows it, the largest text and picture inside are measured and a stronger radius is written on the block (`src/content/blur-strength.ts`), in Plot Armor and Plot Armor Images. The same look gives a box to a block the page lays out with `display: contents`. Beside the fixed classes, this is all a blur writes; it says how large the text is, which the page knows, and never which term or pack (TB-01).
**Evidence:** GP-29: a 44 px headline in a 10 px list item was plain to read through the stylesheet's 6 px blur.
**Alternative considered:** One larger radius for every blur.
**Why rejected:** A radius that hides a headline smears a line of small text over its neighbours.
**How to reverse:** `blurContainer` stops calling `blurStrength.ensure`; the stylesheet's radius stays.

**Claim:** The first walk of a page only looks its texts, links and labels over, and reads in full the blocks where a term could begin (`src/content/screened-walk.ts`). It first gives a page that is still being parsed up to 30 ms to finish, hidden as it is, so that it is walked once and not in hundreds of parts.
**Evidence:** PF-01's 20 pages, builds side by side: a median of 28.7 ms added, from 38.3; of 1,100 to 2,600 blocks a page, 11 to 24 are read in full. GP-28 compares the look with the full walk on those pages and on 600 made-up ones.
**Alternative considered:** The same look for every part added later.
**Why rejected:** Measured slower: the queries a look starts with cost more than reading a small part in full. A page with a strict title, or a term with no letter in it, is walked in full too.
**How to reverse:** `createWalk` in `src/content/main.ts` returns `createPageWalk` for every part.

**Claim:** Adapter container selectors are data (`src/adapters/<site>/selectors.json`), compiled at build time into the manifest's CSS and the adapter code, and they change only with a release.
**Evidence:** [ARCH-06](/audit/architecture.md): YouTube's card element varies by page (16 `ytd-video-renderer`, 0 or 1 `yt-lockup-view-model`); [ARCH-01](/audit/architecture.md): manifest CSS applies from the first style computation, before any script could insert a style.[^architecture-area]
**Alternative considered:** Ship selectors in the signed daily download and insert them as a `<style>` element, so a redesign is fixed in a day.
**Why rejected:** An inserted style lands after the first style computation, which reopens the flash the manifest CSS closes, and a downloaded selector that matches too much is a remote switch that hides pages.
**How to reverse:** Add `selectors` to the signed index's file list and have `src/content/start.ts` insert them as a second layer under the manifest CSS.

**Claim:** At install, content scripts and host access cover the five adapter sites only; every other site is an optional host permission, granted from the popup ("Protect every site") or for one site at a time; adapter sites added later are optional too.
**Evidence:** [CMP-02](/audit/compliance.md), from Chromium's own `getPermissionWarningsByManifest`: `<all_urls>` content scripts warn "Read and change all your data on all websites"; four sites warn "Read and change your data on a number of websites"; `<all_urls>` as optional warns nothing; the store says broad host permissions slow review, and a required site added later disables the extension until accepted.[^compliance]
**Alternative considered:** The brief's guardrail: content scripts on `<all_urls>` at install, explained in plain words, with a sites-only mode as a setting.[^brief]
**Why rejected:** A setting does not change the install warning, so Lena ([P-03](/USERS.md#p-03-lena-the-reluctant-installer)) meets the strongest warning before any explanation, and review slows. Maya ([P-01](/USERS.md#p-01-maya-the-delayed-watcher)) still gets every site in one tap, shown in context. Recorded as DV-03.
**How to reverse:** Move `<all_urls>` from `optional_host_permissions` to `content_scripts.matches` in `manifest.json`, and drop the grant button in `src/popup/`.

**Claim:** CI signs one index of every published file (name, SHA-256, size, licence) with an ECDSA key on the curve `P-256`; the service worker verifies it with Web Crypto against a public key bundled in `src/worker/keys/`, then refuses a sequence number lower than the last good one.
**Evidence:** [SEC-02](/audit/security.md): `raw.githubusercontent.com` answers `access-control-allow-origin: *` and `cache-control: max-age=300`, so whoever can push a file can push its hash, and it reaches every user within five minutes.[^security]
**Alternative considered:** Ed25519 signatures, smaller and simpler to use correctly.
**Why rejected:** Ed25519 in Web Crypto is recent and was not checked in Chromium 141 by this repository; ECDSA over `P-256` is long supported. The signing scheme is behind one function, so the choice is cheap to change.
**How to reverse:** Replace `verifyIndexSignature` in `src/worker/verify.ts` and the signing step in the publishing workflow; ship the new public key in the same release.

**Claim:** An allow-rule is `{ term id, fingerprint of the container's normalized text, created }`; it stores no domain and no text.
**Evidence:** [CMP-05](/audit/compliance.md): a term-plus-domain rule keeps a fragment of browsing history with no retention limit; [UC-05](/USERS.md#uc-05-mark-a-blur-not-a-spoiler-and-keep-it-visible) names the cost of a rule that is too broad: it hides real spoilers later.[^compliance][^users]
**Alternative considered:** The brief's term plus domain, which also keeps a post visible when its text is edited.[^brief]
**Why rejected:** A rule for "Red Wedding" on `reddit.com` would unblur every later Red Wedding post on Reddit, the silent under-block Maya never accepts. An edited post is blurred again, and Maya reveals it again: over-block, then reveal.
**How to reverse:** Add an optional `hostname` field to the rule type in `src/storage/` and a "Not a spoiler on this site" choice in the hover.

**Claim:** Content scripts read `chrome.storage.local` directly; every write a content script asks for (an allow-rule, a personal term) goes as a message to the service worker, which checks the sender and the shape before storing it.
**Evidence:** The content script must have the term set before the first mutation it scans, and a round trip through a sleeping worker adds a wake-up; the tab's renderer is the part a hostile page is closest to ([SEC-01](/audit/security.md)).[^security]
**Alternative considered:** Everything through the worker, reads included, with `chrome.storage.local.setAccessLevel` closing storage to content scripts.
**Why rejected:** It puts a worker wake-up on the path to the first scan of every page, which the zero-flash design cannot spend.
**How to reverse:** Call `setAccessLevel` with trusted contexts only in `src/worker/` and move the read in `src/content/start.ts` to a message.

**Claim:** The content script runs in every frame large enough to hold a line of text, and scans the light DOM and every open shadow root of a custom element (`src/content/page-context.ts`, `src/content/shadow-roots.ts`). A frame follows the pause of the page around it, and is left alone when any page around it is allow-listed. In sites-only mode, and in Firefox, which does not say what is around a frame, only pages are read.
**Evidence:** Comment boxes and embedded posts are frames, and sites built from web components keep their text in shadow roots; until December 2026 neither was read, a blind spot the owner asked to close. [ARCH-03](/audit/architecture.md): Reddit's post text is in the light DOM despite 1,031 shadow roots, whose text is page furniture; [PERF-01](/audit/performance.md): the pages are small for a scanner.[^architecture-area][^performance]
**Alternative considered:** The top frame's light DOM only, as before; and closed shadow roots too, through `chrome.dom.openOrClosedShadowRoot`.
**Why rejected:** The first shows every spoiler under an article whose comments are embedded. The second could blur a closed root's text but not reveal it, since a click inside one does not say where it was. A frame a few pixels wide starts nothing, and the matcher's build is now a small part of a page's cost.
**How to reverse:** Set `allFrames` to false in `src/worker/content-scripts.ts`, and drop `onCustomElement` from the owner rules in `src/content/main.ts`.

**Claim:** On an error the content script fails open (the page shown as the site sent it) and the service worker sets a "!" badge on that tab's toolbar icon; the popup says the page is unprotected and why.
**Evidence:** The plan's invariants: fail open, and never under-block silently; the brief's principle "over-block, then let the user reveal".[^plan][^brief]
**Alternative considered:** Keep every block hidden until a scan succeeds, which never shows a spoiler on an error.
**Why rejected:** A bug would blank every page for every user, which breaks the invariant "an error leaves the page as it was" and drives the uninstall guardrail.
**How to reverse:** Change the error branch in `src/content/scheduler.ts` to leave `sg-pending` in place.

**Claim:** The daily pipeline is TypeScript on Node in a GitHub Action, in the same repository and toolchain as the extension, and publishes to GitHub Pages, as the owner chose on 2026-10-19: of a small public site repository, `plot-armor-site`, which the workflow pushes the signed file to with a deploy key, since the owner made the code repository private the same day.
**Evidence:** The plan locks esbuild, `tsc` and TypeScript in the gate, and the Phase 6 host choice to the owner; [SEC-02](/audit/security.md) shows a GitHub host serves files readable without a host permission.[^plan][^security]
**Alternative considered:** A Python pipeline, which suits the data profile the audit already wrote in Python.
**Why rejected:** A second language means a second lint, type and test layer in the gate for one job, and the pack schema and linters would be written twice, once for the build and once for the device.
**How to reverse:** The pipeline's contract is its output files and the schema in `packs/schema.json`; any language that writes byte-identical files from the frozen fixtures can replace `pipeline/`.

# Locked decisions

The decisions the owner locked are in [the plan](/PLAN.md). None is reopened here; each is restated
with where it is recorded and how this design keeps it.

| Decision | Choice | Evidence | How this design keeps it |
|---|---|---|---|
| AI | No AI or LLM call in the product | The brief's decision table, 2026-10-18; the plan's locked decisions[^brief][^plan] | No component makes a model call; the privacy eval fails on any request but the daily fetch ([CMP-06](/audit/compliance.md)) |
| Other APIs | Free and keyless only; no network call while browsing; one daily download of static JSON | Same | The content script and popup make no request; the worker fetches once a day on a `chrome.alarms` timer, unrelated to browsing |
| Repository and pushes | `shield-guard`; the agent pushes only when told | Same | Nothing here needs a push |
| Process | The full gate ladder before the tracer bullet | Same; [the method](/METHOD.md) | This is Gate 3; the tracer bullet waits for Gates 4 and 5 |
| Tracer bullet | The Game of Thrones pack, "GoT" in the popup, blur, click to reveal, a unit test and one golden-page eval | Same | [Section 9](#9-tracer-bullet) |
| Name | "Spoiler Guard" stayed a placeholder until the owner chose Plot Armor (Phase 10) | The plan, kickoff rows | Class names and storage keys carry a neutral `sg-` prefix, not the name |
| Where the work runs | Claude Code in the cloud | The plan, kickoff rows | Every eval runs offline on a cloud machine; only the live canary run and the X and Instagram recordings need the owner's Mac |
| TypeScript in the gate | Biome, `tsc` and Vitest in this project's gate and CI, in the tracer bullet | Same | The tracer bullet adds the groups to `scripts/gate.sh` and `scripts/kit.conf` |
| Build | esbuild bundles, `tsc --noEmit` checks, `manifest.json` by hand, no framework | Same | One esbuild call per entry point (content, popup, worker); the content CSS is generated from the selectors at build |
| Deadline | None; phases carry hours | Same | — |
| Deploy path | CI builds the zip, loaded unpacked; the store waits for Phase 9 | Same | The evals load the same `dist/` the zip is made from |
| X and Instagram | Both adapters in the first release, Phase 4b, tested on pages recorded logged in on the owner's Mac | The plan, rows after the personas (a draft awaiting re-approval), [ARCH-04](/audit/architecture.md), [ARCH-05](/audit/architecture.md) | Adapters for YouTube, Reddit, Google, X and Instagram; recordings reduced to structure (Verification design); Instagram's missing audit finding is DV-08 |
| Canaries | CI runs them on recorded pages; an occasional live run on the owner's Mac | The plan, rows after the audit; [ARCH-05](/audit/architecture.md) | Verification design; DV-04 |
| Differentiation | Offline curated packs with no account and no server, trending suggestions, zero flash; never "the only one" | The plan; [CPT-01](/audit/competitors.md) | No server, no account; the flash test and the privacy eval are never cut |
| Common-word linter | In Phase 2, before the five curated packs | The plan; [DQ-06](/audit/data-quality.md) | The linter is one module, used by the build, the pipeline and the device |

# 2. Trust boundaries

| Id | Boundary | What crosses it | The threat | Who enforces it | The proof |
|---|---|---|---|---|---|
| TB-01 | The page's scripts ↔ the content script | The shared DOM, in both directions | The page reads the block list from what the extension writes ([SEC-01](/audit/security.md)); the page feeds hostile text | Chromium isolates the JavaScript worlds; this design enforces the DOM side: fixed class names and fixed screen-reader attributes only, state in a `WeakMap`, the hover in a closed shadow root, `textContent` only | The golden-page eval's page-world check: no attribute or text node the extension added holds a term or pack name |
| TB-02 | The content script ↔ the service worker and popup | Messages asking for writes; reads of `chrome.storage.local` | A compromised or confused renderer writes a broad rule or a hostile term | The service worker: it accepts messages only from this extension's id, checks each against the storage types, and stores nothing else | Unit tests of the message handlers with malformed and foreign messages |
| TB-03 | The extension ↔ the daily download host | `index.json`, its signature, `trending.json`, packs | A pushed or poisoned file that blurs the web or under-blocks a show ([SEC-02](/audit/security.md)) | The service worker: signature with the bundled public key, sequence number, per-file SHA-256 from the signed index, the pack schema (which rejects `<`), the on-device linters; last good file on any failure | The tampered-download fixtures: a bad signature, a lowered sequence, a swapped file, a common word as a strong term, each refused |
| TB-04 | The pipeline ↔ the upstream sources | TVmaze, Wikipedia pageviews and cast lists, Wikidata, Fandom responses | Markup and plot text ([SEC-03](/audit/security.md)); vandalised names ([AP-01](/USERS.md#ap-01-the-bad-faith-pack-editor)); refusals ([DQ-03](/audit/data-quality.md)) | The pipeline: names, ids, dates and a genre only, markup stripped, titles identified by Wikidata id ([DQ-05](/audit/data-quality.md)), the linters, a term-loss check against the last good pack | The pipeline on frozen fixtures, byte for byte, with fixtures that carry markup and a vandalised label |
| TB-05 | The repository ↔ the signing key | The private key, at publish time | Whoever pushes can sign | The owner, through GitHub: the key is an Actions secret ([SEC-04](/audit/security.md)), exposed only to the publishing workflow on the default branch, whose changes the owner reviews | The workflow file names the secret in one job; the secret scan runs on every push |
| TB-06 | The person ↔ the extension at install and in the popup | Permissions; text shown in the popup | A broader grant than needed ([CMP-02](/audit/compliance.md)); source text rendered as markup | Chromium shows and enforces the permissions; the manifest asks for `storage`, `alarms`, the five adapter hosts, and optional hosts only; the popup writes with `textContent` under MV3's default content security policy | The release check of Phase 9: the built manifest asks for nothing the plan does not name |
| TB-07 | A pack file a friend sends ↔ the popup | The file's text, chosen by the person (UC9, Phase 10) | A file that blurs the web with common words, spoils by its own terms, carries a slur or a link, or replaces a curated pack's terms | The popup: at most 256 KiB, the pack schema, then the linters with the word lists shipped beside it (the slur list only as salted SHA-256 hashes, RL-04); a file naming a pack the extension has blocks the person's copy instead; stored imported packs pass the schema again whenever they are read. The blast radius stays the pipeline's: the negative corpus is not shipped | PK-09 (export and import across two profiles), PK-10 (150 malicious submissions refused) |
| TB-08 | The public packs repository ↔ the daily build | Community pack files, merged by a maintainer after review (R-28, Phase 10) | A pull request that takes a curated pack's id, publishes terms nobody can credit under CC BY-SA, or slips a common word, a spoiler phrase or a slur into every browser | The repository's own check on each pull request, then the daily build again before signing (`pipeline/community_packs.ts`): file named after its id, quality community, credit present, id free, schema, linters, blast radius, term loss against yesterday's file; a failing file is left out alone | PK-14 |
| TB-09 | Plot Armor ↔ the image add-on (another extension) | The active term set and the pause, on request | Another extension asks for the block list | Plot Armor answers only the exact request, and only from an id compiled into its build; the add-on checks the answer's shape, and sends only a picture's address and the page's host name inside itself | GP-14 and the unit tests of `tests/unit/image-addon.test.ts` |
| TB-10 | The image add-on ↔ the published picture references and community list | Reference vectors and listed fingerprints per title, each file signed | A forged or replayed file that blurs what it likes, or unblurs nothing | The add-on: the signature must verify with the bundled daily public key, the payload must pass `isPictureReferencesPayload` (pack ids, vector sizes, at most 64 per title) or `isMemeFingerprintsPayload` (pack ids, specific fingerprints, at most 200 per title) and its sequence must be newer; otherwise the last good file stays. A listed picture reached the file only through a reviewed pull request and the same check again before signing | GP-15, GP-16, and the unit tests of `tests/unit/picture-match.test.ts` and `tests/unit/meme-fingerprints.test.ts` |

# 3. Data flow: one page, end to end

Maya has Game of Thrones in her block list. She opens a YouTube search, then clicks through to a
watch page, whose related-video sidebar inserts a card titled with "Red Wedding". This traces that
card.

1. **Chromium** matches `www.youtube.com` against the manifest's content scripts and, before any DOM
   exists, applies `dist/content.css`. Its rules hide every adapter container (`ytd-video-renderer`
   and the other card selectors in `src/adapters/youtube/selectors.json`) that has neither
   `sg-clear` nor `sg-blur`, and hide any element with `sg-pending`.
2. **Content script start** (`src/content/start.ts`) runs at `document_start` with only `<html>`
   present ([ARCH-01](/audit/architecture.md)). It installs the observer on
   `document.documentElement` at once, then reads the active term set and the allow-rules from
   **`chrome.storage.local`** in one call. Until the read resolves, every inserted block is marked
   `sg-pending`.
3. **Matcher build** (`src/matcher/word-index.ts`) turns the merged term set, written earlier by the
   **service worker**'s merge step when Maya added the pack, into one index.
4. The search page renders; the click on a result changes the URL without loading a document
   ([ARCH-02](/audit/architecture.md)). The content script is still the same instance.
5. YouTube inserts the sidebar card. The **observer** (`src/content/observer.ts`) is called in the
   microtask checkpoint after the insertion, before the next rendering step.
6. The **scheduler** (`src/content/scheduler.ts`) takes the added subtrees in order, inside an 8 ms
   slice. Anything left when the slice ends is marked `sg-pending` and scanned in the next task.
7. The **YouTube adapter** (`src/adapters/youtube/`) maps the added node to its card, the container,
   and extracts the title, channel name, `aria-label`, `title`, `alt` and the link's slug. On a page
   no adapter covers, the **generic fallback** picks the nearest block ancestor by tag (`article`,
   `li`, `p`, a heading, `blockquote`, `td`, `figcaption`), with no style computation. Text that no
   such block holds is owned by the plain element around it, and by none that lays out other parts
   of the page or holds a text field (GP-18).
8. **Normalization** (`src/matcher/normalize.ts`): lowercase, NFKD with marks removed, quotes,
   dashes and whitespace folded.
9. The **word index** finds "red wedding"; the boundary check, by Unicode letter and number classes
   ([ARCH-07](/audit/architecture.md)), confirms it is a whole phrase.
10. The **scorer** (`src/matcher/score.ts`) applies the pack's rules: a strong term blurs alone; a
    weak term needs a strong term or trigger in the same container; a `require_context_for` trigger
    needs context; an `exclude_phrases` match cancels. "Red Wedding" is strong: blur.
11. The **allow-rule check** fingerprints the container's normalized text and finds no rule for this
    term and fingerprint.
12. **Blur** (`src/content/blur.ts`) adds `sg-blur` to the card, which blurs it whole, thumbnail
    included ([UC-06](/USERS.md#uc-06-a-matching-youtube-card-blurs-whole-thumbnail-included)), and
    records `{ term, pack, score }` in the `WeakMap` under the card. Nothing else is written.
13. **Chromium paints** the frame: the card is blurred in the first frame that holds it.
14. Maya hovers. **Hover** (`src/content/hover.ts`) attaches one host element with a closed shadow
    root and draws "Red Wedding · Game of Thrones", with "Show" and "Not a spoiler"; the host is
    removed when the pointer leaves. A window-level capture listener, registered at
    `document_start`, keeps the first click on a blurred card from following its link.
15. "Show" swaps `sg-blur` for `sg-revealed` on that card alone. "Not a spoiler" does the same at
    once, then sends `{ term id, fingerprint }` to the **service worker**, which checks it and
    stores the rule in **`chrome.storage.local`**; the next page that holds the same text leaves it
    clear.

No step makes a network request. If YouTube later reuses the card element for another video, the
text mutation inside it reaches the observer in the same way, and the card is scanned again.

# 4. Verification design

Every check is a deterministic TypeScript test, and each eval has its YAML case under
`evals/cases/` naming what it guards and the metric it feeds, so that `make trace` ties it to the
use cases ([the method](/METHOD.md)). All run in `make gate` offline, except the live canary run.

| Layer | Tool | What it proves |
|---|---|---|
| Unit | Vitest | Alias resolution ("GoT" → Game of Thrones); normalization; Unicode boundaries; every pack field; the scorer; the pack schema; the linters; signature, sequence and hash checks with a test key; allow-rule fingerprints; the scheduler's slicing; the worker's message checks |
| Golden pages | Playwright, Chromium with the unpacked `dist/` loaded | Every labelled spoiler blurred, no innocent block blurred, no node removed or text changed (compared with a run without the extension), a click reveals one block, and the page-world check of TB-01 |
| Flash | Playwright, with frames from the DevTools screencast and a page-world `requestAnimationFrame` probe that reads each labelled container's computed style | No frame shows a labelled spoiler unblurred, timed from each container's insertion, including after an in-site navigation |
| Scroll | Playwright on a YouTube-shaped page that inserts 500 items | Every item blurred or cleared before it enters the viewport; no long task over 50 ms |
| Privacy | Playwright request log for the page, the content script and the service worker | No request but the page's own fixtures; from Phase 6, exactly the daily fetch, served from a fixture, to its one address, with no query and no body ([GR-02](/metrics/GR-02.md)) |
| Download | Vitest and Playwright with signed fixtures | Bad signature, lowered sequence, swapped file, markup, a common word as a strong term: each refused, and the last good pack kept |
| Pipeline | Vitest on frozen fixtures | Byte-identical `trending.json` and packs |
| Canaries | Playwright on recorded pages in CI; the same script live on the owner's Mac | Each page classified first (blocked, login wall, CAPTCHA, expected, [ARCH-05](/audit/architecture.md)); then the adapter's selectors still find containers and text |
| Performance | Playwright on 20 heavy pages with 20 packs | Added main-thread time p95 and heap against the brief's guardrails |

**How the golden pages are made.** Pages are served at their real addresses (`https://www.youtube.com/...`)
by Playwright's request routing, from committed files, so the adapters and the manifest's host
matches run exactly as in use while nothing reaches the network. A page is hand-written, or recorded
on the owner's Mac by the Phase 4b script and then reduced: the script keeps the element structure
and the attributes the adapters read, and replaces every text node and every other attribute value
with generated text, so no real post or person's name is committed ([the audit's test-data
defense](/AUDIT.md)).[^audit]

**Known blind spots.**

- **A live redesign.** Recorded pages never change, so the CI canaries stay green while a site moves
  on ([ARCH-05](/audit/architecture.md)). Only the owner's live runs see it, and they are
  occasional. A redesign that renames a card element also drops the manifest's hiding for it, so
  that site's cards fall back to observer timing alone until a release.
- **Frames between samples.** Screencast frames are sampled and can skip a frame; the
  `requestAnimationFrame` probe reads style, not pixels ([ARCH-01](/audit/architecture.md) notes the
  same limit). Neither alone proves that no frame showed the text; together they make a miss
  unlikely, not impossible.
- **Logged-in pages.** X and Instagram are tested only on reduced recordings from the owner's
  session ([ARCH-04](/audit/architecture.md)); a timeline layout the owner did not record is
  untested.
- **Instagram has no audit finding.** Its markup was never probed; DV-08.
- **What is not scanned.** Text inside images and thumbnails (the whole card blurs instead; an
  image is read only by the words around it: its alt text, its file name, its figure's caption and
  the link it sits in, GP-13; a background picture or a video's poster by the same, GP-26), a
  background a stylesheet sets, closed shadow roots, a component given its root long after it was
  read, what plays in a video, and text a site renders on a canvas.
- **The page's own view of the hover.** A closed shadow root hides the hover's text from page
  scripts' DOM access; the test cannot prove that no other path (selection, accessibility tree)
  exposes it while it is shown.
- **Real hardware and real people.** The evals run on a cloud machine, not a slower laptop
  ([PERF-04](/audit/performance.md)), and the pages were written by the people who wrote the
  matcher. Whether real users feel over-blocked shows only in the false-positive reveal rate on the
  device.

# 5. Failure behavior per dependency

| Dependency | Down | Slow | Wrong |
|---|---|---|---|
| `chrome.storage.local` at page start | The read throws: the content script fails open, sets the "!" badge, and the popup says the page is unprotected | Inserted blocks stay `sg-pending` (blank) until the read resolves; no spoiler shows, the page fills in late | A term set that fails its type check is treated as down |
| The service worker | Asleep: woken by the popup or a message, as Chromium does; blurring never waits on it | A "Not a spoiler" click unblurs at once; the rule is stored when the worker answers | A write it refuses leaves the block revealed for this view only, and the hover says "not saved" |
| The matcher's build | An exception: fail open with the badge | Blocks stay pending until it finishes; the performance eval measures the build, and the prebuilt-table fallback is the reversal | — |
| A site's markup | The site is down: nothing to do | A slow site inserts late; each container is still timed from its own insertion | Changed selectors: the adapter finds no card, the generic fallback still scans the nearest block, and the manifest's hiding no longer applies to the renamed element; the owner's live canary is the alarm |
| The daily download host | No file: packs and trending stay as they were; the popup shows "Trending, as of" the date of the last good file | The fetch gives up after a timeout and retries on the next alarm; the person sees nothing | Bad signature, lowered sequence, mismatched hash, schema or linter failure: refused, last good kept; the popup's about line says when the last update was refused |
| The pipeline's sources (TVmaze, Wikipedia pageviews and cast lists, Wikidata, Fandom) | The pipeline publishes the previous day's files unchanged ([DQ-03](/audit/data-quality.md), [CMP-04](/audit/compliance.md)); the trending list is a day older | Requests run one at a time and honour `Retry-After`; a job past its time limit publishes nothing new | Markup stripped, plot text never kept, titles joined by Wikidata id; a pack that loses terms past the bound the Phase 7 pack-quality eval sets is not published; vandalised common words fail the linters |
| GitHub Actions | The pipeline does not run: the same as a host serving yesterday's file | — | A workflow change is reviewed by the owner before it can reach the signing key (TB-05) |
| Pageview freshness | — | Films are suggested three to four days after their spike ([DQ-01](/audit/data-quality.md)); TV ranks from TVmaze's same-day schedule as well | — |

# 6. Speed against completeness

The budget, and its source:

| Path | Budget | Source |
|---|---|---|
| Scan work per task | under 8 ms a slice | The brief's guardrail[^brief] |
| Added main-thread time per page load | at most 30 ms, p95 | The brief's guardrail |
| Scanner long tasks | none over 50 ms per 100 scroll events | The brief's guardrail |
| Heap with 20 packs | at most 30 MB | The brief's guardrail |
| Blur of an inserted container | before the next paint after its insertion, on adapter sites; at most 1% flash on the generic fallback | The brief's flash guardrail; [PERF-03](/audit/performance.md) |
| "GoT" resolved with its term count | under 100 ms after typing stops | The owner's answer in [UC-01](/USERS.md#uc-01-block-a-show-by-typing-its-name-or-abbreviation)[^users] |
| Hover reason; reveal | under 100 ms after hover or click | The owner's answer in [UC-04](/USERS.md#uc-04-see-why-a-block-is-blurred-and-reveal-it) |
| "Not a spoiler" unblur | under 100 ms after the click | The owner's answer in [UC-05](/USERS.md#uc-05-mark-a-blur-not-a-spoiler-and-keep-it-visible) |
| Trending | daily, with the pageview lag | [UC-02](/USERS.md#uc-02-block-a-trending-title-in-one-tap); [DQ-01](/audit/data-quality.md) |

The three instant paths meet their budget by staying local: the alias table and the packs' term
counts are bundled into the popup, the hover reads the `WeakMap`, and the reveal and "Not a spoiler"
change a class before any storage write.

**What is given up for speed is time on screen, never protection.** When the scan falls behind,
blocks stay hidden longer; they are never shown unscanned. What is dropped outright, to stay inside
the budget:

- the generic fallback chooses its block by tag, not by computed style, so it can choose too small a
  block; this is what the 1% generic flash allowance pays for;
- closed shadow roots, backgrounds set by a stylesheet, and text in images are not scanned;
- attributes other than `alt`, `title`, `aria-label` and link slugs are not read;
- viewport-only mode is not built until the performance eval shows a page near the brief's 50,000
  text nodes, which the audited pages are far below ([PERF-01](/audit/performance.md)); DV-07.

# 7. Deviation register

| Id | The brief said | Reality (evidence) | Substitute |
|---|---|---|---|
| DV-01 | Hide known feed containers from `document_start` until scanned, capped at about 150 ms ([R-20](/DELIVERABLES.md)) | YouTube does not reload between pages ([ARCH-02](/audit/architecture.md)), and its cards arrive 338 to 392 ms after first paint ([PERF-03](/audit/performance.md)) | The observer is the guarantee; manifest CSS hides each adapter container from its insertion until scanned; no timer counted from page start |
| DV-02 | Publish `trending.json` and packs with a content hash ([R-23](/DELIVERABLES.md)) | A hash at the same origin proves nothing against whoever can push ([SEC-02](/audit/security.md)) | A signed index with a sequence number, verified with a bundled public key, then schema and linters on the device; last good file on failure |
| DV-03 | `<all_urls>` explained in plain words, with a sites-only mode ([R-36](/DELIVERABLES.md)) | `<all_urls>` warns "Read and change all your data on all websites"; optional access warns nothing; broad access slows review ([CMP-02](/audit/compliance.md)) | Proved not testable in Phase 8 (`scripts/probes/optional_permission_probe.ts`): Playwright cannot accept Chromium's permission prompt, and `chrome.developerPrivate` grants only hosts the manifest requires, so the brief's design stands: `<all_urls>`, explained in plain words in the popup and on the privacy page, with a sites-only mode. The service worker registers the content script: on every site, or only on the adapter sites in sites-only mode, and never on the allow-listed banks, email and editors |
| DV-04 | Nightly adapter canaries, alert on any failure; a golden corpus of labelled snapshots ([R-45](/DELIVERABLES.md), [R-38](/DELIVERABLES.md)) | The sites refuse a cloud machine some of the time, and X shows no posts logged out ([ARCH-05](/audit/architecture.md), [ARCH-04](/audit/architecture.md)) | Canaries run nightly in CI on recorded pages and classify each page first; a live run on the owner's Mac; golden pages hand-written or recorded on the Mac and reduced to structure |
| DV-05 | Dev is nudged to block a film the week it trends | Wikipedia's pageviews are published three to four days late ([DQ-01](/audit/data-quality.md)) | TV also ranks from TVmaze's same-day schedule; films released in the past week that ten or more Wikipedias cover take up to five places, from Wikidata's release dates (TR-06, Phase 10); the daily run follows the pageviews' publication, so the ranking is one day old |
| DV-06 | Metrics measured on the device, with reporting as opt-in aggregate counts ([R-31](/DELIVERABLES.md)) | No phase of [the plan](/PLAN.md) builds a reporting endpoint, and any endpoint is a server, which the differentiation of no server ([CPT-01](/audit/competitors.md)) and Lena's zero network calls while browsing rule out for now | Counters kept in `chrome.storage.local` and shown to the person in the popup; no reporting in the first release; the key-metrics gate decides how each metric is read. Needs the owner |
| DV-07 | Viewport-only mode past 50,000 text nodes, built in Phase 8 ([R-34](/DELIVERABLES.md)) | The audited pages hold at most 774 text nodes at load ([PERF-01](/audit/performance.md)) | Designed, not built: the heavy pages of the performance eval hold at most 5,800 elements, far below the threshold ([PERF-05](/audit/performance.md)); the 8 ms slices stay |
| DV-08 | The method: every capability traces to an audit finding ([the method](/METHOD.md)); the plan adds an Instagram adapter that finds posts by structure ([R-22](/DELIVERABLES.md)) | The audit probed YouTube, Reddit, X and Google only ([the audit](/AUDIT.md), how it was run); no finding covers Instagram's markup | Phase 4b opens with a probe on pages recorded on the owner's Mac; its output becomes a finding, which reopens the approved audit area and so needs the owner, before the adapter is built |
| DV-09 | The DOM receives only `sg-pending`, `sg-clear`, `sg-blur` and `sg-revealed` (this document's components) | With adapter cards hidden by the manifest's stylesheet until marked, failing open by removing the marks would hide every card instead of showing the page as the site sent it (Phase 3, `src/content/blur.ts`) | On failure the content script adds `sg-off` to the root element, and the generated stylesheet hides nothing under it; like the other four, it names no term or pack (TB-01) |
| DV-10 | Users add a term by selecting text, then "Add to pack" ([R-27](/DELIVERABLES.md)) | Adding from a selection needs a context-menu item, and Playwright cannot press a native context menu, so the path could not be tested end to end (Phase 5) | The popup's "Your own terms" field adds a term that blurs alone, even a common word, kept on the device (UI-05); the selection route can follow as a context-menu item tested by its handler |
| DV-11 | CI signs an index of every published file, and the worker fetches the index, then each file (this document's decisions) | The privacy guardrail allows exactly one request a day ([GR-02](/metrics/GR-02.md), PV-02), and the first release publishes one small payload (Phase 6) | One file, `daily.json`, holds the payload text and its ECDSA `P-256` signature over that text; the sequence is the day as YYYYMMDD. Packs join the same payload in Phase 7; if it outgrows one file, the index returns as a second request |
| DV-12 | Generated packs from structured data: Wikidata cast, characters and places, TVmaze cast and episode titles, Fandom categories ranked by inbound links, and (Phase 10) the roles of Wikipedia's cast lists ([R-25](/DELIVERABLES.md)); [DQ-03](/audit/data-quality.md) answered refusals by reading Linked Data pages | Actor names blur pages about the actors' other work, and episode titles are ordinary phrases; unreviewed data cannot tell a one-word name ("Badger") or a real place ("Albuquerque") from ordinary text, and guest casts list roles ("Bus Driver"); a Linked Data page names a title's characters only by id, one request each (Phase 7) | Characters and places only, no actor names or episode titles; a name of two words or more is strong, a one-word name, a place, a group, an event or a guest's name of common words is weak, and a role is dropped; any term that blurs the negative corpus is dropped; one query-service request per title, and a title whose sources refuse gets no pack that day ([DQ-09](/audit/data-quality.md)); first appearances come from TVmaze's guest casts only |
| DV-13 | One linter module, used by the build, the pipeline and the device's download checks (this document's components) | The device would carry the 10,000-word list in every bundle to check files that the pipeline has checked and signed (Phase 7) | The pipeline runs every check (schema, linters, blast radius, term loss) before signing; the device checks the signature and the pack schema, and keeps a copy of each blocked generated pack, so a title stays protected after it leaves the trending list |
| DV-14 | Strict mode blurs any page whose title or URL contains the trigger, plus its comments (the brief's "unknown shows") | The content script blurs containers, not pages, and a single-page site changes its title without a new page (Phase 7) | On a page whose title or address names a strict title's trigger, every block with text and every adapter card blurs, named by the trigger, and each reveals on its own; a picture outside a card stays, and a title that changes later applies to the blocks scanned after it |
| DV-15 | The generic fallback blurs the nearest block ancestor of a matching node, and containers are hidden until scanned (data flow steps 6 and 7) | Scanning every block with all the text inside it read nested text two or three times, and marking 2,000 blocks pending made the browser restyle between slices: p95 186 ms per heavy page against 30 ms ([PERF-05](/audit/performance.md), Phase 10) | One walk per changed part of the page hands each text, alt text and link to its owner, the outermost adapter card or else the nearest block; an outer block blurs only for its own text, and covers its nested blocks when it does (GP-10). The page waits hidden whole until the term set arrives (failing open after 3 s) and is walked once; afterwards a part not finished in its slice is hidden as one. p95 105 ms |

# 8. Traceability matrix

Each capability resolves to a use case of [the users](/USERS.md). The metric column names the
metric of [the key metrics](/KEY_METRICS.md) each capability feeds; where the brief's metric needs
reporting, it says so (DV-06).

| Use case | Capability | Data | Audit finding | Eval category | Metric |
|---|---|---|---|---|---|
| UC-01 | Alias resolution and term count in the popup | Alias table, bundled packs, block list | CPT-01, CPT-02 | Matcher unit tests; pack quality | None: activation needs reporting (DV-06) |
| UC-01 | Curated packs, schema-checked and linted | `packs/*.json`, `packs/schema.json` | DQ-06, DQ-07 | Matcher unit tests; pack linters; pack quality | [DR-03](/metrics/DR-03.md) |
| UC-01 | Personal terms and auto-pack opt-outs, local edits winning | Personal terms, opt-outs | DQ-06 | Matcher unit tests | [DR-03](/metrics/DR-03.md) |
| UC-01 | Generated packs with hidden term list and quality badge | Generated packs, first-appearance tags | DQ-05, DQ-07, DQ-08, SEC-03 | Pack quality; hidden list; pack linters | [DR-03](/metrics/DR-03.md) |
| UC-02 | Trending list and one-tap block | `trending.json`, downloaded packs | DQ-01, DQ-02, DQ-04, DQ-05 | Trending pipeline on frozen fixtures | [DR-03](/metrics/DR-03.md); acceptance needs reporting (DV-06) |
| UC-02 | Daily signed download, verified on the device | Signed index, download state | SEC-02, CMP-03, CMP-04, DQ-03 | Download fixtures; privacy | [GR-02](/metrics/GR-02.md) |
| UC-03 | Observer with per-container hiding before paint | Active term set, page text and attributes | ARCH-01, ARCH-02, PERF-03, CPT-03 | Flash test; infinite scroll; golden corpus | [DR-02](/metrics/DR-02.md) |
| UC-03 | One word index, Unicode boundaries, scorer | Merged active term set | PERF-04, ARCH-07, DQ-06 | Matcher unit tests; golden and negative corpora | [GR-01](/metrics/GR-01.md) |
| UC-03 | Sliced scanner of added subtrees | Added subtrees | PERF-01, PERF-02 | Infinite scroll; performance | [GR-03](/metrics/GR-03.md) |
| UC-03 | Reddit, Google, X and Instagram adapters, generic fallback | `src/adapters/*/selectors.json` | ARCH-03, ARCH-04, ARCH-05 | Golden pages per site; adapter canaries | [DR-02](/metrics/DR-02.md) |
| UC-03 | Fail open with a visible badge | Error state per tab | ARCH-01 | Golden pages with an injected error | None: breakage reports need reporting (DV-06) |
| UC-04 | Hover naming term and pack; reveal one block | `WeakMap` of blur reasons | SEC-01 | Golden pages (reveal, page-world check) | [GR-01](/metrics/GR-01.md) |
| UC-05 | "Not a spoiler" as a fingerprint rule; list and delete | Allow-rules | CMP-05 | Allow-rule test; privacy | [GR-01](/metrics/GR-01.md) |
| UC-06 | YouTube card adapter, card and thumbnail blurred whole | YouTube selectors | ARCH-06, PERF-03, CPT-02 | YouTube golden pages; flash test; adapter canaries | [DR-02](/metrics/DR-02.md) |
| UC-07 | Privacy page, narrow install permissions, credits | Privacy page, manifest | CMP-01, CMP-02, CMP-03, CMP-06, SEC-01 | Privacy; release check | [GR-02](/metrics/GR-02.md); uninstalls need reporting (DV-06) |

# 9. Tracer bullet

**The feature:** Maya types "GoT" in the popup; it resolves to Game of Thrones and shows the pack's
term count; a page that names "Red Wedding" is blurred; a click reveals that block; the hover is not
part of it (Phase 5). This is the plan's Phase 1, unchanged.[^plan]

**The layers it crosses:**

| Layer | What the tracer bullet builds, and no more |
|---|---|
| Input | `src/popup/`: one text field, the alias lookup, the term count, an "Add" button |
| Storage | The block list in `chrome.storage.local`, one key |
| Service worker | The merge step: block list → one active term set, on `storage.onChanged` |
| Pack data | `packs/game-of-thrones.json` and `packs/schema.json`, checked at build and in a unit test |
| Logic | `src/matcher/`: normalization, the word index, Unicode boundaries, strong terms only |
| Output | `src/content/`: start, observer, scheduler, the generic fallback, `sg-blur` and `sg-revealed`, nothing else in the DOM |
| Tests | Vitest: "GoT" resolves; "Red Wedding" matches; "I got lunch" does not |
| Eval | One hand-written golden page in Chromium through Playwright: labelled spoilers blurred, innocents clear, no node removed, a click reveals, no network request, and the page-world check of TB-01 |
| Gate and CI | Biome, `tsc` and Vitest, then the golden-page eval, as groups of `scripts/gate.sh`; a CI job that runs them and uploads the zip |

The one layer it does not cross is the daily download, because Phase 1 has none; Phase 6 crosses it
as its own slice with the download fixtures. It also measures the matcher's build time for the
one pack, the first number behind the build-or-load decision above.

**The proving command:** `make gate`, green with the new groups. Then `npm run build` and load
`dist/` unpacked, by hand, on a page that names a strong term.

Whatever the tracer bullet proves wrong in this document goes into the deviation register before
Phase 2 starts.

**The vertical slices that follow, in order** (the plan's phases; each leaves the gate green, and a
layer widens only when its slice needs it):

1. **The matcher stops over-blocking** (Phase 2): every pack field, the scorer, attributes and link
   slugs, five curated packs, the common-word linter, the worked example.
2. **YouTube with zero flash** (Phase 3): manifest CSS hiding from insertion, the YouTube adapter,
   golden pages with an in-site navigation, the flash test.
3. **Reddit and Google, scrolled** (Phase 4): their adapters, the scroll eval, the corpora grown,
   the canaries on recorded pages.
4. **X and Instagram** (Phase 4b): the Instagram probe first (DV-08), the recording and reduction
   script, both adapters.
5. **Why it blurred, and "Not a spoiler"** (Phase 5): the hover in a closed shadow root, fingerprint
   allow-rules through the worker, personal terms, the failure badge.
6. **Trending** (Phase 6): the pipeline, signing, the download and its checks, the popup's list.
7. **Generated packs, hidden lists, linters** (Phase 7).
8. **Privacy page, permissions, performance** (Phase 8): the switch to the narrow install default
   (DV-03), the allow-list of banking, email compose and editors, the performance eval.
9. **The store listing** (Phase 9).

# 10. Cut order

The plan's cut order stands, cut from the top:[^plan]

1. The Google result adapter (the generic fallback covers it).
2. Strict mode and first-appearance tags.
3. Viewport-only mode (already not built unless measured, DV-07).
4. Generated packs: ship the five curated packs and the trending titles that have one.
5. Trending suggestions: ship with the curated packs only.

**Never cut**, from the plan: the invariants, zero flash on YouTube, the matcher's exclusions, the
privacy eval. This design asks to add three, each the mitigation of a finding the owner approved:
the page-world check that no term reaches the DOM ([SEC-01](/audit/security.md)), the signature
check on every downloaded file ([SEC-02](/audit/security.md)), and the canaries' page
classification before any selector verdict ([ARCH-05](/audit/architecture.md)). The owner added all
three to the plan's never-cut list on 2026-10-19.

# 11. Not built

| What | Why it was designed and left out |
|---|---|
| Opt-in aggregate reporting of the metrics | It needs a server, which the differentiation excludes for now; DV-06 |
| Viewport-only mode | No audited page comes near its threshold; DV-07 |
| Prebuilt index tables stored by the worker | Built only if the measured build breaks its slice |
| Selectors in the daily download | They would reopen the flash and add a remote switch; a release carries them |
| Scanning closed shadow roots | A blur there could not be revealed by a click |
| "Not a spoiler on this site" | Too broad for Maya's never-acceptable silent under-block; the reversal of the allow-rule decision |
| Randomized class names per install | They would hide which extension is present, not that one is; the privacy page states the residual leak |
| `chrome.storage.sync` and a second device | The first release is one Chrome profile on one computer |
| Managed storage for administrator policies | A work machine under policy is out of scope for the first release |
| Smart mode with the person's own key | Parked by the owner until the false-negative evals show a gap[^brief] |
| Community packs' impact counts and curator trust levels | v2, by the brief and the plan's Phase 10. Built in Phase 10: community packs (PK-14, TB-08), checked by pull request in the public packs repository and again by the daily build, shown with a Community badge; hidden scores (GP-12, MT-06), a team per entry in `sg.scoreTeams`, merged as a pack whose team matches only beside a score or a result word; episode-aware scoping (GP-11, PK-11), a last watched episode per title in `sg.watchedThrough`, by which the merge leaves out the names already met; expiring blocks (UI-07, UI-08), an end stored per title in `sg.blockExpiry` and dropped by the service worker on a `chrome.alarms` timer; pack files (PK-09, PK-10, TB-07), imported packs kept in `sg.importedPacks`; Firefox (RL-05, RL-06), the same code with a Firefox manifest |

# Where this leans on proposed fields

| Design choice | The field in [the users](/USERS.md) | Its state |
|---|---|---|
| `chrome.storage.local` only, no sync | Maya: one Chrome profile on one computer | **Proposed:** |
| No managed storage | Lena: her personal laptop, not a work machine | **Proposed:** |
| Rescanning a reused card, and nothing written to the DOM that a back navigation would lose | Maya: switches tabs and comes back mid-feed | **Proposed:** |
| X and Instagram tested on logged-in recordings | Maya and Dev logged in on X, Reddit, Instagram and YouTube | **Proposed:**, consistent with [ARCH-04](/audit/architecture.md) |

The latencies, the first sites, the volumes and the auto-pack opt-out this document uses are the
owner's answers, not proposals. The owner accepted the proposals above, and the substitutes of DV-03,
DV-06 and DV-08, on 2026-10-19.

[^audit]: "Audit: what Spoiler Guard builds on, before any product code"
[^users]: "Users: who Spoiler Guard serves, the moments it serves them in, and its use cases"
[^plan]: "Plan: Spoiler Guard, from the gate ladder to the first release"
[^brief]: "Spoiler Guard: the product brief"
[^architecture-area]: "Audit, architecture"
[^security]: "Audit, security"
[^performance]: "Audit, performance"
[^compliance]: "Audit, compliance"
