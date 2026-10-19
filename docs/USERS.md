---
type: Users
title: "Users: who Spoiler Guard serves, the moments it serves them in, and its use cases"
description: The personas (Maya and Dev served by the first release; Lena, Priya and Sam as boundaries), the actors the product refuses, the moments in their day, and the use cases UC-01 to UC-07 with the alternative each one beats, drawn from the brief, the plan and the approved audit.
tags: [users, gate]
status: stable
generated: { by: claude-code/claude-opus-5-5, at: 2026-10-19T13:56:52Z }
sources:
  - id: brief
    resource: /references/brief.md
    title: "Spoiler Guard: the product brief"
  - id: plan
    resource: /PLAN.md
    title: "Plan: Spoiler Guard, from the gate ladder to the first release"
  - id: audit
    resource: /AUDIT.md
    title: "Audit: what Spoiler Guard builds on, before any product code"
  - id: competitors
    resource: /audit/competitors.md
    title: "Audit, competitors"
  - id: security
    resource: /audit/security.md
    title: "Audit, security"
  - id: compliance
    resource: /audit/compliance.md
    title: "Audit, compliance"
  - id: data-quality
    resource: /audit/data-quality.md
    title: "Audit, data quality"
  - id: architecture-area
    resource: /audit/architecture.md
    title: "Audit, architecture"
  - id: performance
    resource: /audit/performance.md
    title: "Audit, performance"
  - id: owner
    resource: The owner's answers in the Claude Code session of 2026-10-19
    title: "The owner's answers, 2026-10-19"
verified:
  - { by: human:nickharder, at: 2026-10-19T13:54:51Z }
  - { by: human:nickharder, at: 2026-10-19T14:02:56Z }
approved_sha256: eb891be574501d70660cf280a1364b383666ab0e69d98d960c0970eed6699e0f
---

# How to read this draft

Every field the templates ask for is here. Where [the brief](/references/brief.md),
[the plan](/PLAN.md) or [the audit](/AUDIT.md) answers it, the answer is written with its source.
Where none of them does, the field reads **Proposed:**: an answer the agent proposed on
2026-10-19 at the owner's request, and accepted by the owner the same day; never evidence. The define-personas skill sends a draft back for an empty field, and a guessed one
would look filled when it is not. [What waits on the owner](#what-waits-on-the-owner) at the end
groups these questions.

The brief's use case ids (UC1 to UC10) belong to the brief. This document defines the project's own,
`UC-01` to `UC-07`. The traceability table maps one set onto the other.

**What the product claims, and what it does not.** Spoilerproof already expands a chosen title into
its spoiler terms, for over 2,000 titles, through a server that receives each user's id and watch
list.[^competitors] So nothing here says Spoiler Guard is the only extension that expands a title.
The differentiation, as restated in the plan after [CPT-01](/audit/competitors.md), is **curated
packs that work offline with no account and no server, trending suggestions, and zero
flash**.[^plan]

# 1. The setting

| Aspect | What holds | Source |
|---|---|---|
| Product | A Chrome extension (Manifest V3). It blurs spoilers for the titles a person chooses, expands one entry into a pack of terms, and suggests trending titles. There is no AI call. | Brief; plan[^brief][^plan] |
| Where it runs | Desktop Chrome, in one Chrome profile. Phone apps (Instagram, TikTok and the rest) are out of reach of any extension. | Plan, "Not doing"[^plan] |
| Account | None. The product has no account and no server of its own, and authentication does not apply. | [Security area](/audit/security.md)[^security] |
| Network | No call while browsing. One daily download of static JSON (`trending.json` and packs). | Brief decisions[^brief] |
| Sites with adapters in the first release | YouTube (Phase 3), Reddit and Google results (Phase 4), X and Instagram (Phase 4b). The generic nearest-block fallback covers every other page. | Plan, decisions after the personas[^plan] |
| Who the first release serves | Maya, the primary persona, and Dev. Lena, Priya and Sam mark boundaries. | Brief, "Personas"; plan, gate 2[^brief][^plan] |
| The market they come from | 46 spoiler-related listings. Four have 1,000 users or more: Hide YouTube Thumbnails 50,000, SpoilerProtection 10,000, ElementHider 10,000, Twitch && Youtube spoiler-free 1,000. 39 have under 300. The people the product competes for already have a manual tool. | [CPT-02](/audit/competitors.md)[^competitors] |
| What is stored, and where | The block list, personal terms and allow-rules, in `chrome.storage.local` of the Chrome profile (10,485,760 bytes, no `unlimitedStorage`). Allow-rules hold domains the person visited ([CMP-05](/audit/compliance.md)). | [ARCH-08](/audit/architecture.md); CMP-05[^architecture-area][^compliance] |

# 2. Primary persona

### P-01: Maya, the Delayed Watcher

| Field | Answer |
|---|---|
| Name and role | Maya, the Delayed Watcher. She browses Reddit, X and YouTube as usual while she is 2 to 5 days behind on a show.[^brief] **Proposed:** an office worker on a 9-to-5, so she browses at lunch, in the evening and in bed. |
| The account they sign in with | In the product, none: there is no account, so nothing ties her block list to her as a person.[^security] Her block list lives in her Chrome profile. On the sites themselves, she reads X logged in, because logged out X shows no timeline ([ARCH-04](/audit/architecture.md)).[^architecture-area] **Proposed:** logged in on X, Reddit, Instagram and YouTube; one Chrome profile on one computer. A second computer is out of scope for the first release. |
| Setting | One person. Primarily the computer, in desktop Chrome; the phone second, where no extension reaches, so the product cannot protect anyone there, which the listing states.[^owner] By the audit's reading of the market, she may already use a manual blocker ([CPT-02](/audit/competitors.md)).[^competitors] |
| Volume | She follows 2 to 3 shows at once and keeps a backlog of 1 to 2 she has not started and does not want spoiled, such as *The Sopranos*: about 5 active packs.[^owner] The guardrails are sized for up to 20 active packs, at no more than 30 MB of heap, well above her load.[^brief] |
| A full day, by the clock | **Proposed:** 07:30, the phone on waking (unprotected); 12:30, lunch at the computer, X and Reddit; 19:00 to 22:00 at the computer, X, Reddit and Instagram; she watches on weekend evenings, so a Sunday episode is seen on the Friday or Saturday after; 23:00, the phone in bed (unprotected). |
| The tools and screens they touch today, in order | X (Twitter), Reddit, Instagram, then news sites and the rest.[^owner] YouTube, which the brief names.[^brief] All four have an adapter in the first release; news sites fall to the generic fallback.[^plan] **Proposed:** none: she mutes words on X and stays off Reddit during the lag. |
| What they type and what they read | She types: a title or abbreviation into the popup ("GoT"), and her own posts, comments and searches on the sites, which must never be blurred. She reads: post titles and text, video card titles and thumbnails, channel names, comments, link slugs, and the `alt`, `title` and `aria-label` text the matcher also scans.[^brief] |
| Interruptions and physical environment | **Proposed:** at a desk or on the couch with a laptop; messages interrupt her, and she switches tabs and comes back mid-feed, so blurs must hold across tab switches and back navigation. |
| Trust posture | She trusts a blur only when it says why: every blur names the term that triggered it.[^brief] She would rather be over-blocked and reveal than be under-blocked without knowing: "over-block, then let the user reveal; never under-block silently."[^brief] For a title the product knows little about, the matching "I don't know" is the quality badge (curated, auto, community-beta) and strict mode, not silence.[^brief] She takes the packs as they come, curated or auto, by default; she can opt out of the auto-built pack for a show and keep a bespoke personal one instead.[^owner] |
| Tolerances | Latency: no flash, meaning 0% on adapter sites and at most 1% on the generic fallback, and at most 30 ms of added main-thread time per load, p95.[^brief] Miss rate: the golden corpus asks for recall of at least 98% and precision of at least 90%; she reveals no more than 10% of blurs as false positives.[^brief] These are the brief's goals, not measurements. Never acceptable: a spoiler she sees before the blur (a flash); a silent under-block; a post deleted or rewritten; her own typing blurred; the block list handed to a site.[^brief][^security] |
| What they must never be shown | A pack's term list without the reveal confirmation, because the list itself can spoil. Plot text, such as summaries, which the pipeline never ships ([SEC-03](/audit/security.md)). In the trending list, anything beyond the title and a neutral genre tag.[^brief][^security] |
| Authorization scope, in the system's own terms | **She can:** add a pack to her block list from the popup, or remove one; add personal terms (layer E, which stays on her device, and her edits always win); reveal one blurred element; create an allow-rule ("Not a spoiler"), and list and delete allow-rules ([CMP-05](/audit/compliance.md)).[^brief][^compliance] **The extension holds, on her behalf:** `storage` (`chrome.storage.local` of her profile); content scripts at `document_start`, either on `<all_urls>` or on a narrow default with other sites granted from the popup through `optional_host_permissions`, which the architecture decides ([CMP-02](/audit/compliance.md)); and one daily fetch of the published JSON.[^compliance][^security] **Nothing is written for her anywhere remote.** No term, pack or score goes into an attribute or text node the page can read ([SEC-01](/audit/security.md)).[^security] |
| Success, in one sentence | She watches the episode unspoiled.[^brief] |

# 3. Secondary personas and anti-personas

The secondary personas mark the boundaries of what the product does. Dev is served by the first
release. Lena marks the boundary of what the product is allowed to know about a person and what it
asks permission for. Priya marks the boundary of what the product may show. Sam marks the boundary of
scope.

### P-02: Dev, the Theater-Goer

| Field | Answer |
|---|---|
| Name and role | Dev, the Theater-Goer. He avoids reviews and twists for a film he has not seen yet.[^brief] **Proposed:** a graduate student with a flexible schedule, who browses through the day. |
| The account they sign in with | In the product, none.[^security] On the sites: **Proposed:** logged in on X, Reddit, Instagram and YouTube. |
| Setting | One person. Primarily the computer, in desktop Chrome; the phone second, where no extension reaches, so the product cannot protect anyone there, which the listing states.[^owner] His titles are films, which TVmaze does not carry, so his packs come from Wikipedia and Wikidata and each title is identified by its Wikidata id ([DQ-05](/audit/data-quality.md)).[^data-quality] |
| Volume | **Proposed:** 1 to 3 films at once; each stays from its first trailer, weeks or months before release, until he sees it, usually within two weeks of opening. |
| A full day, by the clock | **Proposed:** mornings and late nights at the computer; a film opens on a Friday and he sees it the next weekend, so the gap is 1 to 10 days. |
| The tools and screens they touch today, in order | X (Twitter), Reddit, Instagram, then news sites and the rest.[^owner] YouTube, where a review card is the brief's example of a spoiler ("You Can See Everything — review").[^brief] **Proposed:** muting the title on X, and staying off YouTube that week. |
| What they type and what they read | He types a film's title into the popup, or taps a trending suggestion. He reads the trending list (titles and a neutral genre only), video cards and thumbnails, headlines and search results.[^brief] |
| Interruptions and physical environment | **Proposed:** at a desk; YouTube's home feed and autoplay push review cards at him unprompted. |
| Trust posture | The same principle as Maya: every blur names its term, and he reveals rather than being under-blocked.[^brief] A trending suggestion is a ranking by a fixed formula, with ties broken alphabetically, never a guess.[^brief] A suggestion three to four days into a film's run is acceptable to him, though sooner is better.[^owner] |
| Tolerances | The same flash and latency guardrails as Maya.[^brief] Freshness: Wikipedia's pageviews are published three to four days late, so "nudged the week it trends" means the week after for a film that trends over one weekend ([DQ-01](/audit/data-quality.md)).[^data-quality] Never acceptable: a suggestion whose text spoils (summaries are never shipped, [SEC-03](/audit/security.md)); a film's pack built from a different title of the same name ([DQ-05](/audit/data-quality.md)).[^security][^data-quality] Three to four days late is acceptable; faster trending is on the roadmap.[^owner][^plan] |
| What they must never be shown | The film's term list without the reveal confirmation; plot text; anything in the trending list beyond the title and a neutral genre tag.[^brief] |
| Authorization scope, in the system's own terms | The same as Maya's, plus: he consumes data he did not choose, namely the daily `trending.json` and the packs behind it. This is the boundary he marks. A downloaded pack is used only after it passes the signature check with the bundled public key, the schema and the on-device linters, and a pack that fails leaves the last good one in place ([SEC-02](/audit/security.md)).[^security] |
| Success, in one sentence | He is nudged to block the film while it trends, and sees it unspoiled.[^brief] |

### P-03: Lena, the Reluctant Installer

| Field | Answer |
|---|---|
| Name and role | Lena, the Reluctant Installer. She wants protection without surveillance.[^brief] **Proposed:** works in or near IT, and is cautious by trade. |
| The account they sign in with | In the product, none. That absence is what she checks for.[^security] |
| Setting | One person in desktop Chrome, at the install screen and afterwards. **Proposed:** her personal laptop. A work machine under an administrator policy is out of scope for the first release. |
| Volume | **Proposed:** 1 to 3 titles, once she trusts it. |
| A full day, by the clock | **Proposed:** she installs in one sitting on an evening, reading for 10 to 15 minutes; afterwards her day is like Maya's. |
| The tools and screens they touch today, in order | The store listing; Chromium's install warning; the privacy page.[^compliance] **Proposed:** the store reviews, the privacy policy, and the public source repository with its manifest. |
| What they type and what they read | She reads the listing's data disclosures, the install warning and the privacy page. On a page she types nothing to the product.[^compliance] |
| Interruptions and physical environment | **Proposed:** at home and unhurried; she installs only when she has time to read. |
| Trust posture | She does not take "nothing leaves the browser" on faith: her win condition is that she *can verify* it.[^brief] She knows the competitors do not keep that promise: Spoilerproof sends a user id and watch list to its API, SpoilerProtection collects analytics, and three send page text to a model ([CPT-01](/audit/competitors.md), [CPT-03](/audit/competitors.md)).[^competitors] |
| Tolerances | Network calls while browsing: exactly 0.[^brief] Permissions: the narrowest the store allows. With content scripts on `<all_urls>`, Chromium warns "Read and change all your data on all websites", while optional access shows no warning at all ([CMP-02](/audit/compliance.md)).[^compliance] Never acceptable: telemetry on by default, any URL or page text sent anywhere, or the site being able to read her block list.[^brief][^security] |
| What they must never be shown | A privacy claim the product cannot back. The residual leak, that a site can see a block is blurred, is stated on the privacy page rather than hidden ([SEC-01](/audit/security.md)).[^security] |
| Authorization scope, in the system's own terms | She grants the manifest's permissions at install. Under the narrow default being weighed in [CMP-02](/audit/compliance.md), she grants other sites one by one through `optional_host_permissions`, and an adapter site added in a later release is optional, never required, so adding it cannot disable the extension.[^compliance] She can list and delete allow-rules, the one record of sites she visited ([CMP-05](/audit/compliance.md)).[^compliance] |
| Success, in one sentence | She can verify that nothing leaves the browser.[^brief] |

### P-04: Priya, the Binger and Book Reader

Priya is not the first release's target, though strict mode reaches her in it. She marks the boundary of what the product may show.

| Field | Answer |
|---|---|
| Name and role | Priya, the Binger and Book Reader. She avoids years-old spoilers in memes and wiki snippets.[^brief] |
| The account they sign in with | In the product, none.[^security] |
| Setting | One person. Primarily the computer, in desktop Chrome; the phone second, where no extension reaches, so the product cannot protect anyone there, which the listing states.[^owner] |
| Volume | 2 to 3 shows at once and a backlog of 1 to 2 she does not want spoiled, such as *The Sopranos*.[^owner] **Proposed:** 1 to 2 book series on top of these. |
| A full day, by the clock | **Proposed:** like Maya's, but bingeing: weekend afternoons of several episodes in a row, and evening browsing where memes surface. |
| The tools and screens they touch today, in order | X (Twitter), Reddit, Instagram, then news sites and the rest.[^owner] There she meets memes and wiki snippets, per the brief.[^brief] |
| What they type and what they read | She reads memes (often text in images, which the matcher cannot read: the brief's stated limit is to blur the whole card) and wiki snippets.[^brief] **Proposed:** the title, and her current episode or book where that exists; her own searches on the sites. |
| Interruptions and physical environment | **Proposed:** on the couch with a laptop, mid-binge, glancing at feeds between episodes. |
| Trust posture | She wants strict mode, which blurs any page whose title or URL contains the trigger.[^brief][^owner] When she goes on into a page anyway, the product tries to blur the spoilers for what she has not seen yet, as a best effort with no promise.[^owner] |
| Tolerances | Over-blocking: strict mode blurs whole pages, which she accepts by choosing it.[^owner] Never acceptable, by the brief: a term list that spoils by showing a late character's name.[^brief] |
| What they must never be shown | A term from later in the story than she is: the term list is hidden by default and terms carry their first appearance.[^brief] Episode-aware scoping, which would serve her fully, is v2.[^brief] |
| Authorization scope, in the system's own terms | The same as Maya's. The boundary she marks is on content: the hidden list and its reveal confirmation, and packs that never use plot text.[^brief] |
| Success, in one sentence | She finishes the series unspoiled.[^brief] |

### P-05: Sam, the Sports Time-Shifter

Sam is not served by the first release. Scores are v2. He marks the scope boundary: a pack of names
cannot hide a result.

| Field | Answer |
|---|---|
| Name and role | Sam, the Sports Time-Shifter. He hides scores until he watches the recording.[^brief] |
| The account they sign in with | In the product, none.[^security] |
| Setting | **Proposed:** one person; computer first, phone second, like the others. The phone, where scores reach him most, is out of reach. |
| Volume | **Proposed:** 1 to 2 teams in one or two leagues. |
| A full day, by the clock | **Proposed:** he works through the game, watches the recording that evening, and avoids feeds for 2 to 4 hours after the final whistle. |
| The tools and screens they touch today, in order | **Proposed:** X, Reddit, sports news sites, YouTube highlights. |
| What they type and what they read | **Proposed:** he types a team's name; he reads headlines, score text and highlight titles. |
| Interruptions and physical environment | **Proposed:** at work during the game, where notifications and coworkers spoil what no extension can stop. |
| Trust posture | **Proposed:** he trusts only a result he has not seen; one leaked score loses him. |
| Tolerances | **Proposed:** no visible score, ever; blurring every sports headline for a few hours is fine. |
| What they must never be shown | The score of a game he has not marked watched.[^brief] |
| Authorization scope, in the system's own terms | The same as Maya's, when v2 exists. Until then, the boundary is that the first release offers him nothing, and its listing must not imply that it does. |
| Success, in one sentence | He watches the game "live" later.[^brief] |

### AP-01: The bad-faith pack editor

**Who:** whoever changes what the packs say in order to blur the web for everyone or to under-block a
show without anyone noticing. That is someone with the publishing account, or anyone who edits
Fandom, Wikidata or Wikipedia, which the nightly build reads ([SEC-02](/audit/security.md)).[^security]
Community submissions, which the brief's bad-faith rules are written for, come in v2.[^brief]

**How the product recognizes and refuses them:** the extension uses a downloaded pack only if it
passes the signature check with the public key bundled in the extension, the pack schema (which also
rejects markup, [SEC-03](/audit/security.md)), and the common-word and spoiler-phrase linters run on
the device. A pack that fails leaves the last good one in place. At build time, the common-word linter
stops a single common token, such as "snow" or "king", from becoming a strong term
([DQ-06](/audit/data-quality.md)).[^security][^data-quality]

### AP-02: The page's own scripts and analytics

**Who:** a site, or any analytics script on it, reading what the content script wrote in order to
learn which shows a person has not seen yet. This needs no network call by the extension: page
scripts read every class and attribute the content script writes
([SEC-01](/audit/security.md)).[^security]

**How the product recognizes and refuses them:** it cannot tell one page script from another, so it
treats every one as this actor. No term, pack or score goes into the DOM. State lives in the content
script's memory, and the hover is drawn in a closed shadow root. The golden-page eval asserts this.
The residual leak, that a block is visibly blurred, is stated on the privacy page.[^security]

# 4. Moments in the day

The brief gives each persona's job but not their clock. The moments below are the points in the day
the brief's use cases imply, and the fields the inputs do not answer are the owner's.

### M-01: Maya opens a feed while behind on her show

| Field | Answer |
|---|---|
| Clock time | **Proposed:** 19:00 to 22:00, on the days between the episode airing and her viewing. |
| What they were doing 30 seconds before | **Proposed:** she closed a message and opened X in a new tab. |
| The question, in their own words | **Proposed wording:** the brief's job read as her question is "Can I scroll this without seeing what happened?"[^brief] |
| What they would open today to answer it | Her manual blocker, if she has one, or nothing: she avoids the site ([CPT-02](/audit/competitors.md)).[^competitors] **Proposed:** nothing: she mutes words on X and stays off Reddit. |
| Time available | Before the page paints. On YouTube, cards arrive 338 to 392 ms after first paint, so for each card the time runs from its insertion ([PERF-03](/audit/performance.md)).[^performance] |
| What they do with the answer | She keeps scrolling past blurred blocks, or opens one (M-02). |

### M-02: Maya meets a blurred block

| Field | Answer |
|---|---|
| Clock time | **Proposed:** any time during M-01. |
| What they were doing 30 seconds before | Scrolling the feed of M-01. |
| The question, in their own words | **Proposed wording:** "Why is this blurred, and is it safe to look?"[^brief] |
| What they would open today to answer it | **Proposed:** nothing: today she would scroll past or close the tab. |
| Time available | Instant: under 100 ms for the reason to show on hover.[^owner] |
| What they do with the answer | She leaves it blurred, reveals that element, or marks it "Not a spoiler" so it stays visible next time.[^brief] |

### M-03: Maya adds the show she is behind on

| Field | Answer |
|---|---|
| Clock time | **Proposed:** the evening an episode she has not seen airs, or the first time a feed nearly spoils her. |
| What they were doing 30 seconds before | **Proposed:** she saw the episode's title trending on X. |
| The question, in their own words | **Proposed wording:** "Block Game of Thrones," typed as "GoT".[^brief] |
| What they would open today to answer it | A manual keyword blocker, where she types each name herself ([CPT-02](/audit/competitors.md)), or Spoilerproof, which needs an account and sends her watch list to its server ([CPT-01](/audit/competitors.md)).[^competitors] **Proposed:** her muted words on X. |
| Time available | **Proposed:** under a minute: she types, sees the term count, and closes the popup. |
| What they do with the answer | She sees the title it resolved to and the number of terms, and closes the popup.[^brief] |

### M-04: Dev opens the popup and sees what is trending

| Field | Answer |
|---|---|
| Clock time | **Proposed:** Monday morning, when a film that opened on Friday fills his feeds; he sees the trending list whenever he opens the popup. |
| What they were doing 30 seconds before | **Proposed:** he saw the film's title in a headline. |
| The question, in their own words | **Proposed wording:** the brief's "Trending now — block?"[^brief] |
| What they would open today to answer it | **Proposed:** nothing: he hears of a film's buzz from the feed itself, often too late. |
| Time available | **Proposed:** a few seconds: one glance at the list, one tap. |
| What they do with the answer | One tap adds the film's pack.[^brief] |

### M-05: Dev's YouTube home shows a review of the film

| Field | Answer |
|---|---|
| Clock time | **Proposed:** an evening in the week before he sees the film. |
| What they were doing 30 seconds before | **Proposed:** he finished a video, and YouTube's home page refreshed with recommendations. |
| The question, in their own words | **Proposed wording:** the brief's example is a card titled "You Can See Everything — review".[^brief] |
| What they would open today to answer it | Hide YouTube Thumbnails (50,000 users), which hides every thumbnail, or No YouTube Spoilers, which the brief names ([CPT-02](/audit/competitors.md)).[^competitors][^brief] **Proposed:** nothing: he stays off YouTube that week. |
| Time available | Before the card paints, timed from its insertion ([PERF-03](/audit/performance.md)).[^performance] |
| What they do with the answer | He scrolls past the blurred card and thumbnail.[^brief] |

### M-06: Lena reads the install warning

| Field | Answer |
|---|---|
| Clock time | **Proposed:** an evening, minutes after finding the listing. |
| What they were doing 30 seconds before | Reading the store listing.[^compliance] |
| The question, in their own words | **Proposed wording:** "Why does it need to read all my data on all websites, and what does it send?"[^compliance] |
| What they would open today to answer it | The listing's data disclosures and privacy policy, which the store requires even for data processed only on the device ([CMP-01](/audit/compliance.md)).[^compliance] |
| Time available | **Proposed:** 10 to 15 minutes of reading before she decides. |
| What they do with the answer | She installs, grants sites one by one, or walks away ([CMP-02](/audit/compliance.md)).[^compliance] |

# 5. Use cases

Each use case below names what it beats. The question each one has to survive is "would they choose
this over what they open today?"

### UC-01: Block a show by typing its name or abbreviation

| Field | Answer |
|---|---|
| The moment it serves | [M-03](#m-03-maya-adds-the-show-she-is-behind-on) |
| The exact question or questions | "Block GoT." Does "GoT" mean Game of Thrones, and how many terms will it guard? |
| The data it needs, and where that lives | The alias table and the bundled packs (Game of Thrones in Phase 1, five curated packs in Phase 2) inside the extension. Packs from the daily download. Her block list in `chrome.storage.local`.[^plan] |
| Required latency | Instant: the resolved title and term count under 100 ms after she stops typing. The lookup is on the device.[^owner] |
| What a wrong answer costs, and to whom | Maya. A wrong title blocks the wrong show and leaves hers unguarded, which is a silent under-block. A pack that is too thin under-blocks. A pack with common words ("snow", "king") over-blocks the web ([DQ-06](/audit/data-quality.md)).[^data-quality] |
| Why this product and not the thing they already have | It beats a manual keyword blocker, where she must type every name and alias herself ([CPT-02](/audit/competitors.md)). It also beats Spoilerproof, which expands titles but through a server that receives her id and watch list, and which has not been updated in 33 months ([CPT-01](/audit/competitors.md)). Here the pack works offline with no account.[^competitors] |
| Refusal behaviors | An ambiguous trigger ("got") matches only in context (`require_context_for`), and `exclude_phrases` holds ("got it").[^brief] An unknown title gets no invented pack: a generated pack carries its quality badge, and the term list stays hidden until she confirms the reveal.[^brief] |
| Several turns or chained tools | No. One entry, one lookup, no model call. |
| The eval categories that guard it | Matcher unit tests; golden-page corpus; pack quality; hidden list.[^brief] |
| The metric that proves it worked | [DR-03](/metrics/DR-03.md), pack coverage of trending titles, and [DR-01](/metrics/DR-01.md), spoiler recall. The brief's activation needs reporting, which the first release does not have; [the key metrics](/KEY_METRICS.md) say why. |

### UC-02: Block a trending title in one tap

| Field | Answer |
|---|---|
| The moment it serves | [M-04](#m-04-dev-opens-the-popup-and-sees-what-is-trending) |
| The exact question or questions | "Trending now — block?" |
| The data it needs, and where that lives | `trending.json` and its packs, from the daily download. They are built by a GitHub Action from TVmaze's schedule (TV, same day) and from Wikipedia pageviews, filtered to film and TV, with each title identified by its Wikidata id ([DQ-01](/audit/data-quality.md), [DQ-05](/audit/data-quality.md)). Where the file is published is the owner's decision in Phase 6.[^brief][^data-quality][^plan] |
| Required latency | Daily. Films trail their spike by three to four days ([DQ-01](/audit/data-quality.md)), which the owner accepts; a faster source is on the roadmap.[^data-quality][^owner] |
| What a wrong answer costs, and to whom | Dev. A late suggestion arrives after the reviews are out. A wrong identity attaches another title's cast ([DQ-05](/audit/data-quality.md)). A suggestion carrying plot text spoils by itself ([SEC-03](/audit/security.md)).[^data-quality][^security] |
| Why this product and not the thing they already have | It beats typing a film's title into a blocker after first hearing of it, which is how UC-01 or any manual tool works. No competitor the audit read offers trending suggestions together with offline packs and no account.[^audit] |
| Refusal behaviors | It shows only the title and a neutral genre tag, and a genre only when one is known ([DQ-04](/audit/data-quality.md)). It drops non-article pages ([DQ-02](/audit/data-quality.md)). A pack that fails its signature, schema or linters is not used, and the last good file stays ([SEC-02](/audit/security.md)).[^data-quality][^security] |
| Several turns or chained tools | No. One tap. The pipeline runs offline, the day before. |
| The eval categories that guard it | Trending pipeline on frozen fixtures; privacy (only the daily fetch).[^brief] |
| The metric that proves it worked | [DR-03](/metrics/DR-03.md), pack coverage of trending titles. The brief's trending acceptance needs reporting, which the first release does not have; [the key metrics](/KEY_METRICS.md) say why. |

### UC-03: Spoilers are blurred before they paint, on every page of a tab

| Field | Answer |
|---|---|
| The moment it serves | [M-01](#m-01-maya-opens-a-feed-while-behind-on-her-show) |
| The exact question or questions | "Can I scroll this without seeing what happened, even for a frame?" |
| The data it needs, and where that lives | Her active packs, compiled into one automaton in the content script, and the page's text and attributes as they are inserted.[^audit] |
| Required latency | Before paint, for each inserted container, including after an in-site navigation on YouTube ([ARCH-02](/audit/architecture.md), [PERF-03](/audit/performance.md)). At most 30 ms of added main-thread time per load, p95; scan slices under 8 ms.[^architecture-area][^performance][^brief] |
| What a wrong answer costs, and to whom | Maya. A single flash spoils, and that cannot be undone. Over-blocking costs reveals and, past a point, an uninstall.[^brief] |
| Why this product and not the thing they already have | 24 of the 46 competitors start their scripts only after the page is parsed, so they blur after paint by construction ([CPT-03](/audit/competitors.md)).[^competitors] |
| Refusal behaviors | It never deletes or rewrites content, never blurs an input or text being typed, and fails open. Banking, email compose and document editors are allow-listed.[^plan][^brief] |
| Several turns or chained tools | No. Each container is scanned when it is inserted. |
| The eval categories that guard it | Flash test (frame capture, including after in-site navigation); infinite scroll, 500 items; golden and negative corpora; performance.[^brief][^audit] |
| The metric that proves it worked | [NS-01](/metrics/NS-01.md), Protected Watches per week, through [DR-01](/metrics/DR-01.md) and [DR-02](/metrics/DR-02.md) (flash-free first paint), within [GR-03](/metrics/GR-03.md) (added main-thread time). |

### UC-04: See why a block is blurred, and reveal it

| Field | Answer |
|---|---|
| The moment it serves | [M-02](#m-02-maya-meets-a-blurred-block) |
| The exact question or questions | "Why is this blurred?" and "Show me this one." |
| The data it needs, and where that lives | The term, pack and score of each blur, held in the content script's memory and never in the DOM ([SEC-01](/audit/security.md)).[^security] |
| Required latency | Instant: the reason shown under 100 ms after the hover, and the reveal under 100 ms after the click.[^owner] |
| What a wrong answer costs, and to whom | Maya. Naming the wrong term makes her distrust every blur. Writing the term into the page hands her block list to the site ([SEC-01](/audit/security.md)).[^security] |
| Why this product and not the thing they already have | Today her choice is to switch the blocker off for the page or delete the keyword, which removes all protection, not just one block. Here a click reveals one element and the hover gives the reason.[^brief] The audit did not measure whether competitors name the term, so this rests on the reveal of one element, not on a claim about them. |
| Refusal behaviors | It reveals only that element. The hover is drawn in a closed shadow root, and no term goes into an attribute or text node.[^security] |
| Several turns or chained tools | No. |
| The eval categories that guard it | Golden-page eval (the reveal, and no term in the DOM); reveal test.[^plan][^security] |
| The metric that proves it worked | [GR-01](/metrics/GR-01.md), innocent containers blurred, standing in for the brief's false-positive reveal rate. |

### UC-05: Mark a blur "Not a spoiler" and keep it visible

| Field | Answer |
|---|---|
| The moment it serves | [M-02](#m-02-maya-meets-a-blurred-block) |
| The exact question or questions | "This isn't a spoiler; stop blurring it." |
| The data it needs, and where that lives | A local allow-rule (term plus domain or container) in `chrome.storage.local`. It is never sent anywhere ([CMP-05](/audit/compliance.md)).[^brief][^compliance] |
| Required latency | Instant: the block unblurred under 100 ms after the click, and the rule kept for the next page.[^owner] |
| What a wrong answer costs, and to whom | Maya. A rule that is too broad hides real spoilers later. A rule that stores domains keeps a fragment of her browsing history with no retention limit ([CMP-05](/audit/compliance.md)).[^compliance] |
| Why this product and not the thing they already have | It beats deleting the keyword from a manual list, which un-protects every page to fix one. |
| Refusal behaviors | It sends nothing. The popup lists the rules and deletes one or all. Whether a rule stores the domain or only the container is for the architecture ([CMP-05](/audit/compliance.md)).[^compliance] |
| Several turns or chained tools | No. |
| The eval categories that guard it | Allow-rule test; privacy.[^plan] |
| The metric that proves it worked | [GR-01](/metrics/GR-01.md), innocent containers blurred, standing in for the brief's false-positive reveal rate. |

### UC-06: A matching YouTube card blurs whole, thumbnail included

| Field | Answer |
|---|---|
| The moment it serves | [M-05](#m-05-devs-youtube-home-shows-a-review-of-the-film) |
| The exact question or questions | "Does this video spoil the film?", asked of a card titled "You Can See Everything — review".[^brief] |
| The data it needs, and where that lives | The card's title and channel; card selectors shipped as data, one per card type ([ARCH-06](/audit/architecture.md)).[^architecture-area] |
| Required latency | Before the card paints, timed from its insertion ([PERF-03](/audit/performance.md)).[^performance] |
| What a wrong answer costs, and to whom | Dev and Maya. A thumbnail carries text burned into the image, which the matcher cannot read, so the whole card must blur.[^brief] |
| Why this product and not the thing they already have | It beats Hide YouTube Thumbnails (50,000 users), which hides every thumbnail, and keyword blockers that blur only text ([CPT-02](/audit/competitors.md)).[^competitors] |
| Refusal behaviors | It never removes the card; it blurs by CSS class.[^plan] |
| Several turns or chained tools | No. |
| The eval categories that guard it | YouTube golden pages; flash test; adapter canaries on recorded pages.[^plan] |
| The metric that proves it worked | [DR-02](/metrics/DR-02.md), flash-free first paint, and [NS-01](/metrics/NS-01.md). |

### UC-07: Check what it reads, stores and sends, before and after installing

| Field | Answer |
|---|---|
| The moment it serves | [M-06](#m-06-lena-reads-the-install-warning) |
| The exact question or questions | "What does it read, what does it keep, and what does it send?" |
| The data it needs, and where that lives | The privacy page in the extension and the listing's disclosures. The list of allow-rules in the popup ([CMP-01](/audit/compliance.md), [CMP-05](/audit/compliance.md)).[^compliance] |
| Required latency | None: a static page. |
| What a wrong answer costs, and to whom | Lena: a claim she cannot back is a reason never to install. The product: the store requires the policy, so a missing or mismatched one blocks the listing ([CMP-01](/audit/compliance.md)).[^compliance] |
| Why this product and not the thing they already have | It beats the competitors' listings. Spoilerproof sends a user id and watch list, SpoilerProtection collects analytics, and three send page text to a model ([CPT-01](/audit/competitors.md), [CPT-03](/audit/competitors.md)). Here, zero network while browsing is a claim the privacy eval proves on every push.[^competitors] |
| Refusal behaviors | Telemetry is off by default. The page states the residual leak of [SEC-01](/audit/security.md) and credits TVmaze and Fandom ([CMP-03](/audit/compliance.md)).[^security][^compliance] |
| Several turns or chained tools | No. |
| The eval categories that guard it | Privacy (requests during the corpus run: none but the daily fetch).[^brief] |
| The metric that proves it worked | [GR-02](/metrics/GR-02.md), network requests while browsing, exactly 0. The brief's uninstalls within 7 days needs reporting; [the key metrics](/KEY_METRICS.md) say why. |

## Considered and cut

From the first release, with the reason:

| What | Brief's id | Reason |
|---|---|---|
| Blocks that expire ("until Sunday", "until I mark watched") | UC7 | v1.1, by the brief and the plan's Phase 10.[^brief][^plan] |
| Custom terms, and packs exported and imported as files | UC9 | v1.1 for sharing. Personal terms by selecting text remain in the first release (Phase 5) inside UC-01's pack, so they get no use case of their own.[^plan] |
| Scores hidden until the game is marked watched | UC10 | v2. Sam ([P-05](#p-05-sam-the-sports-time-shifter)) is a boundary, not a served persona.[^brief] |
| "The only extension that expands a title" as a selling point | none | False: Spoilerproof does it ([CPT-01](/audit/competitors.md)). It fails "would they choose this over what they open today?" for anyone who has Spoilerproof, and it must not appear in this document or the listing.[^competitors] |
| Episode-aware scoping, so terms are blocked only up to where she is | none | v2. It would serve Priya ([P-04](#p-04-priya-the-binger-and-book-reader)); first-appearance tags are the first release's best effort, with no promise.[^brief][^owner] |

# 6. Traceability

| Use case | Persona | Moment | Brief's id | Audit findings | Plan phase |
|---|---|---|---|---|---|
| UC-01 | P-01 | M-03 | UC1 | CPT-01, CPT-02, DQ-06 | 1, 2 |
| UC-02 | P-02 | M-04 | UC2 | DQ-01, DQ-05, SEC-02, SEC-03 | 6 |
| UC-03 | P-01 | M-01 | UC3 | ARCH-02, PERF-03, CPT-03 | 3, 4 |
| UC-04 | P-01 | M-02 | UC4 | SEC-01 | 1 (reveal), 5 (hover) |
| UC-05 | P-01 | M-02 | UC5 | CMP-05 | 5 |
| UC-06 | P-02, P-01 | M-05 | UC6 | ARCH-06, PERF-03, CPT-02 | 3 |
| UC-07 | P-03 | M-06 | UC8 | CMP-01, CMP-02, CMP-03, CMP-05, CPT-03, SEC-01 | 8, 9 |

The anti-personas trace to findings, not to use cases: AP-01 to SEC-02 and DQ-06, and AP-02 to
SEC-01.

# 7. The demo

There is no seeded data yet. The plan's tracer bullet will be the first demo: type "GoT" in the
popup, see Game of Thrones and its term count, open a page naming "Red Wedding" and see it blurred,
click to reveal it, with no network request.[^plan] This section is written against the real pack and
golden page once Phase 1 commits them. The brief's worked example, *You Can See Everything*, is the
second demo, after Phase 2.[^brief]

# What waits on the owner

The owner answered latencies, trust, devices, sites and volumes on 2026-10-19.[^owner] The rest is
marked **Proposed:**, for the owner to correct; then the owner approves this document
(`make docs-approve DOC=USERS.md` is the owner's to run).

[^brief]: "Spoiler Guard: the product brief"
[^plan]: "Plan: Spoiler Guard, from the gate ladder to the first release"
[^audit]: "Audit: what Spoiler Guard builds on, before any product code"
[^competitors]: "Audit, competitors"
[^security]: "Audit, security"
[^compliance]: "Audit, compliance"
[^data-quality]: "Audit, data quality"
[^architecture-area]: "Audit, architecture"
[^performance]: "Audit, performance"
[^owner]: "The owner's answers, 2026-10-19"
