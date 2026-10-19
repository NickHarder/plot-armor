---
type: Audit Area
title: "Audit, architecture: Manifest V3 and the pages of YouTube, Reddit, X and Google"
description: What a Manifest V3 content script can do before paint in Chromium 141, and the integration points the four sites' pages offer, or do not offer, to a logged-out browser on a cloud machine.
tags: [audit, architecture, manifest-v3, dom]
status: stable
generated: { by: claude-code/claude-opus-5-5, at: 2026-10-19T03:25:36Z }
sources:
  - id: mv3-probe
    resource: probes/mv3_document_start_probe.ts
    title: The Manifest V3 document_start probe
  - id: site-probe
    resource: probes/site_dom_probe.ts
    title: The site DOM probe
  - id: plan
    resource: /PLAN.md
    title: "Plan: Spoiler Guard, from the gate ladder to the first release"
  - id: brief
    resource: /references/brief.md
    title: "Spoiler Guard: the product brief"
verified:
  - { by: human:nickharder, at: 2026-10-19T13:31:08Z }
approved_sha256: ada27acf0ee3a34f246def20a73836cc434bb02b2694567602f8396faccb69b1
---

# What this area covers

There is no codebase. The architecture the product builds on is Chromium's Manifest V3 extension
platform and the pages of the four sites the plan's adapters target.[^plan] Every finding below was
run in Playwright 1.56.1's Chromium 141.0.7390.37 on this cloud machine on 2026-10-19, through the two
probes in `docs/audit/probes/`.[^mv3-probe][^site-probe] The sites change without notice and treat
automated sessions differently from one request to the next, so the site counts are evidence of that
day, not constants.

The brief's design: a content script at `document_start` hides known feed containers until scanned,
capped at about 150 ms, a `MutationObserver` scans new nodes before paint, and site adapters find the
YouTube card, Reddit post, X post and Google result.[^brief]

# Findings

### [ARCH-01] At document_start only the root element exists, and a MutationObserver blurs before the parser finishes
- **Severity:** info
- **Location:** `docs/audit/probes/mv3_document_start_probe.ts` (a test extension with `run_at: document_start`, manifest CSS, and an observer on `document.documentElement`)
- **Reproduction:** `NODE_PATH=$(npm root -g) node docs/audit/probes/mv3_document_start_probe.ts`. Output: `stateAtDocumentStart` is `{"readyState":"loading","hasDocumentElement":true,"hasHead":false,"hasBody":false}`; one second into a response that streams a spoiler line and then stalls, `readyStateMidParse` is `loading`, the spoiler's `filter` is `blur(8px)`, the innocent line's is `none`, the container hidden by the manifest CSS has `visibility: hidden`, and `first-paint` has already happened.
- **Impact on the project:** the zero-flash mechanism the brief assumes exists in Chromium: manifest CSS applies from the first style computation, and an observer callback runs before the next rendering opportunity even during a streamed parse. The probe reads computed style, not frames: it does not prove that no frame showed the text.
- **Mitigation:** the architecture builds on this mechanism; the frame-capture flash test of Phase 3 is the proof, and stays a never-cut item.

### [ARCH-02] YouTube navigates without reloading, so a document_start script runs once per tab, not once per page
- **Severity:** high
- **Location:** `https://www.youtube.com/results?search_query=game+of+thrones`, then a click on `ytd-video-renderer a#video-title`
- **Reproduction:** `NODE_PATH=$(npm root -g) node docs/audit/probes/site_dom_probe.ts youtube-search`. Output (03:23:42Z): `inSiteNavigation` is `{"urlBeforeClick":".../results?search_query=game+of+thrones","urlAfterClick":"https://www.youtube.com/watch?v=DOeTVPgnWOQ","markerAfterClick":"still here"}`: the URL changed and a marker set in the page's own world survived, so no document was loaded.
- **Impact on the project:** any work the plan ties to `document_start` (hiding feed containers until scanned) happens once, on the first page of the tab. Every later YouTube page, the watch page with its related-video sidebar among them, arrives as DOM mutations into a live document. A design that relies on the start-of-page hiding would flash on every page after the first.
- **Mitigation:** the architecture makes the observer the only path that guarantees blur before paint, on every page; start-of-page hiding is at most an extra layer. The YouTube golden pages include an in-site navigation, and the flash test captures frames after one.

### [ARCH-03] Reddit's post title is an attribute, and its post text is in the light DOM despite 1,031 shadow roots
- **Severity:** low
- **Location:** `https://www.reddit.com/r/television/`, element `shreddit-post`
- **Reproduction:** `NODE_PATH=$(npm root -g) node docs/audit/probes/site_dom_probe.ts reddit-subreddit`. Output (03:15:36Z run of record, repeated 03:16:05Z): 27 `shreddit-post` elements; the first carries `post-title`, `permalink`, `content-href`, `author`, `subreddit-name` and `created-timestamp` attributes, with slots `title`, `content`, `thumbnail`, `post-flair`; 1,031 open shadow roots hold 3,507 of 30,155 text characters, and the samples from them are page furniture ("Award this post", "Report", "About this ad", the logo's CSS); the post's own shadow root holds 62 characters.
- **Impact on the project:** the Reddit adapter can match on one attribute per post without walking text, and a light-DOM observer sees post titles and bodies. An observer on `document` does not see mutations inside shadow roots, so text that moves into a shadow root later (a redesign, a tooltip preview) would be missed silently. Closed shadow roots are not counted by any page-world probe.
- **Mitigation:** the adapter reads `post-title` and the slotted light DOM; the nightly canary asserts that the title is still in the attribute and the light DOM. Shadow roots are observed only when a site needs it, using `chrome.dom.openOrClosedShadowRoot` from the content script.

### [ARCH-04] X shows almost nothing logged out: search needs a login, and a profile's posts carry none of the logged-in markup
- **Severity:** high
- **Location:** `https://x.com/search?q=got&f=live` and `https://x.com/GameOfThrones`
- **Reproduction:** `NODE_PATH=$(npm root -g) node docs/audit/probes/site_dom_probe.ts x-search x-profile`. Output (03:15:36Z): search ends at `https://x.com/i/jf/onboarding/web?redirect_after_login=...` with "See what's happening Select an option below"; the profile renders 5 `article` elements whose only attribute is `class`, with no `data-testid` on them or their descendants, and 0 matches for `article[data-testid="tweet"]`. `curl -sI -A 'Mozilla/5.0' 'https://x.com/search?q=got'` answers `307` to the login flow.
- **Impact on the project:** the logged-in timeline, where Maya meets spoilers, cannot be observed from this machine or from CI without an account. The selectors an X adapter would use (`data-testid="tweet"` is the usual one) cannot be checked, and a nightly canary run logged out tests a page Maya never sees.
- **Mitigation:** decided in the architecture: the owner records X golden pages from a logged-in session on the owner's own machine, reduced to hand-written fixtures with no copied post text, or the X adapter is deferred behind the generic fallback, as the cut order already allows for Google. The owner's call.

### [ARCH-05] Three of the four sites refuse automated sessions from a cloud machine, some of the time
- **Severity:** high
- **Location:** `https://www.google.com/search?q=game+of+thrones+red+wedding&hl=en`, `https://www.youtube.com/watch?v=KPLWWIOCOOQ`, `https://www.reddit.com/r/television/`
- **Reproduction:** `NODE_PATH=$(npm root -g) node docs/audit/probes/site_dom_probe.ts`. Output (03:15:36Z): Google ends at `https://www.google.com/sorry/index?...` with "Our systems have detected unusual traffic from your computer network"; the YouTube watch page answers HTTP 429 and redirects to the same Google page, although the same page loaded in a later run (03:23:42Z); with the default `HeadlessChrome` user agent Reddit showed "You've been blocked by network security" (03:09:49Z), and passed its JavaScript challenge with a desktop user agent. `curl -s -A 'Mozilla/5.0' -o /dev/null -w '%{http_code}' https://www.reddit.com/r/television/hot.json` prints `403`; `curl -sI https://old.reddit.com/r/television/` redirects to `/login/?reason=lor2`.
- **Impact on the project:** the plan's nightly adapter canaries (Phase 4) and any live capture of golden pages run on exactly this kind of machine. A canary that cannot tell "blocked" from "selector broken" alerts on noise or, worse, is muted. Google results cannot be audited further from here at all.
- **Mitigation:** the architecture names where the canaries run (the owner's machine, or CI against recorded fixtures only), and every canary classifies its page first (blocked, login wall, CAPTCHA, or the expected page) before it judges selectors. The golden corpus is hand-written or recorded by the owner, never captured from CI. The Google adapter stays first in the cut order.

### [ARCH-06] YouTube's cards differ by page, and the logged-out home page has no feed at all
- **Severity:** low
- **Location:** `https://www.youtube.com/` and `https://www.youtube.com/results?search_query=game+of+thrones`
- **Reproduction:** `NODE_PATH=$(npm root -g) node docs/audit/probes/site_dom_probe.ts youtube-home youtube-search`. Output (03:15:36Z): the home page has 0 `ytd-rich-item-renderer`, `yt-lockup-view-model`, `ytd-video-renderer` and `ytd-rich-grid-media`; the search page has 16 `ytd-video-renderer` (30 after ten scroll steps) and 0 `yt-lockup-view-model` (1 in an earlier run, 03:12:23Z). A card's title and channel are in its light DOM: no open shadow roots on either page.
- **Impact on the project:** "the YouTube card" is several element types, which vary by page and by experiment. The home feed, where a new trailer or a recap appears first, can only be tested from a signed-in profile or a hand-made page.
- **Mitigation:** the YouTube adapter is a list of card selectors shipped as data (as the brief's risk list already proposes), with one golden page per card type; the home feed is a hand-written fixture.

### [ARCH-07] JavaScript's `\b` is an ASCII boundary, so it mis-splits words with accented letters
- **Severity:** low
- **Location:** any matcher that builds `\b...\b` patterns, as the brief's "word boundaries" invites
- **Reproduction:** `node -e 'console.log(/\bsnow\b/u.test("ñsnow"), /(?<![\p{L}\p{N}])snow(?![\p{L}\p{N}])/u.test("ñsnow"))'` prints `true false`.
- **Impact on the project:** on any page with accented or non-Latin letters next to a term, `\b` finds a boundary inside a word and blurs an innocent block, even with the `u` flag. The brief's NFKD normalization removes the accent from "ñ" but not from letters that do not decompose.
- **Mitigation:** the matcher defines a word boundary by Unicode letter and number classes, and the matcher unit suite has a case for it.

### [ARCH-08] chrome.storage.local holds 10,485,760 bytes in both the worker and the content script
- **Severity:** info
- **Location:** `chrome.storage.local.QUOTA_BYTES` in the probe extension
- **Reproduction:** `NODE_PATH=$(npm root -g) node docs/audit/probes/mv3_document_start_probe.ts`. Output: `"storageQuotaBytes": 10485760` from the content script and `"workerStorageQuotaBytes": 10485760` from the service worker.
- **Impact on the project:** 20 packs of 300 terms are far under 10 MB, so the `unlimitedStorage` permission, and the extra install friction it brings, is not needed for packs, allow-rules and the cached daily download.
- **Mitigation:** none needed; the architecture states the storage budget.

[^mv3-probe]: The Manifest V3 document_start probe
[^site-probe]: The site DOM probe
[^plan]: "Plan: Spoiler Guard, from the gate ladder to the first release"
[^brief]: "Spoiler Guard: the product brief"
