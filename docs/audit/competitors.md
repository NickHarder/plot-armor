---
type: Audit Area
title: "Audit, competitors: the spoiler extensions in the Chrome Web Store, read from their packages"
description: Forty-six spoiler-related listings found by nine store searches, with their users, update dates and what their published packages actually do, against the brief's claim of what none of them does.
tags: [audit, competitors]
status: stable
generated: { by: claude-code/claude-opus-5-5, at: 2026-10-19T03:25:36Z }
sources:
  - id: competitor-probe
    resource: probes/competitor_probe.py
    title: The competitor probe
  - id: brief
    resource: /references/brief.md
    title: "Spoiler Guard: the product brief"
  - id: spoilerproof-listing
    resource: https://chromewebstore.google.com/detail/spoilerproof-the-1-click/hmijoeophhplodchameaogmgdcphnode
    title: "Spoilerproof: The 1-Click Spoiler Block, its store listing"
verified:
  - { by: human:nickharder, at: 2026-10-19T13:31:09Z }
approved_sha256: 1c037ba35a000d6ef78283e52bb434a1ca371c6d8e933403b304a6da54871db0
---

# What this area covers

The plan asks the audit to cover the competitors. The brief says at least eight keyword blur
extensions exist, most with dozens to about 150 users, and that "none expands one entry into an
alias set … or suggests what to block from what is trending".[^brief] The competitor probe searched
the store nine times, read each listing, downloaded each published package from the store's public
update endpoint, and read its manifest and code.[^competitor-probe] Run of record:
2026-10-19T03:20:08Z. Its code features are a coarse signal: a match on "trending" or "alias" was a
library's icon or animation code in the two packages read by hand, so no claim below rests on a code
match alone.

# Findings

### [CPT-01] One competitor already expands a chosen title into its spoiler terms, for over 2,000 titles
- **Severity:** high
- **Location:** Spoilerproof, `hmijoeophhplodchameaogmgdcphnode`, version 1.0.10[^spoilerproof-listing]
- **Reproduction:** `python3 -I docs/audit/probes/competitor_probe.py` finds the listing; its page reads "Simply select the title you want to avoid spoilers for, and our Spoiler Engine will detect spoiler terms on social media sites and block them for you … With over 2,000 titles across movies, TV shows, and video games". Then, in an empty directory: `curl -sL -A 'Mozilla/5.0' -o sp.crx 'https://clients2.google.com/service/update2/crx?response=redirect&prodversion=141.0&acceptformat=crx2,crx3&x=id%3Dhmijoeophhplodchameaogmgdcphnode%26uc' && python3 -I -c "import zipfile; zipfile.ZipFile('sp.crx').extractall('sp')" && grep -rho 'execute-api.us-east-1.amazonaws.com/[a-zA-Z]*' sp/static | sort | uniq -c` lists `getTitles`, `getCharacters`, `blockTitle`, `watchedTitle`, `unblockTitle`, `unwatchTitle`, `userSignIn`, `registerEvent` and `submitFeedback`. The source map shows `getCharacters` called with the chosen titles' IMDb ids, and `watchedTitle` with `userId` and the title. Listing: 606 users, 4.1 of 5 from 16 ratings, updated January 17, 2024.
- **Impact on the project:** the brief's gap statement is wrong on its first half. Alias expansion is not new; what is new is doing it without a server: Spoilerproof sends each user's id and watch list to its own API, and has not been updated in 33 months. A GET to its `getCharacters` endpoint answered 404 on 2026-10-19, which neither proves nor disproves that it still works.
- **Mitigation:** the plan's differentiation is restated as: curated packs that work offline with no account and no server, trending suggestions, and zero flash. The store listing and `docs/USERS.md` must not claim to be the only extension that expands a title. The owner decides the wording.

### [CPT-02] The category is larger than the brief counted, and four listings have 1,000 users or more
- **Severity:** medium
- **Location:** the store searches in `SEARCH_QUERIES` of the probe
- **Reproduction:** `python3 -I docs/audit/probes/competitor_probe.py | jq '.listing_count'` prints 46. Listings with 1,000 users or more: Hide YouTube Thumbnails 50,000; SpoilerProtection 10,000; ElementHider: Hide Content & Spoilers 10,000; Twitch && Youtube spoiler-free 1,000. 39 of the 46 have under 300 users. All 46 packages are Manifest V3.
- **Impact on the project:** the brief's "most have dozens to about 150 users" holds for the long tail, but two general-purpose tools reach 10,000 users, and a thumbnail hider reaches 50,000. The users the product competes for already have a manual tool; the pitch must be what a manual tool cannot do.
- **Mitigation:** `docs/USERS.md` treats "already uses a manual blocker" as a state of the primary persona, and the listing leads with packs and trending, as the brief's risk list says.

### [CPT-03] Half the competitors run after the page has painted, and several send page or user data to a server or a model
- **Severity:** medium
- **Location:** the 46 manifests and packages
- **Reproduction:** `python3 -I docs/audit/probes/competitor_probe.py > competitors.json`, then `jq '[.competitors[] | select((.content_script_run_at // []) | index("document_start"))] | length' competitors.json` prints 20; 24 run only at `document_idle` or `document_end`; 2 declare no content script. 19 match every site. Hosts named in code include `api.openai.com` (Anti-Spoiler), `generativelanguage.googleapis.com` (Spoiler Cloak) and a Cloud Run AI service (YouTube Spoiler - AI Video Summaries); SpoilerProtection's listing says it collects "anonymized data with google analytics".
- **Impact on the project:** the two failures the brief designs against are visible in the market: a script that starts at `document_idle` blurs after paint by construction, and a model call sends page text away. Zero flash and zero network while browsing are real differences, and claims that can be checked.
- **Mitigation:** the privacy eval and the flash test, already never cut, are what backs the listing's claims; the listing states both in terms a user can verify.

### [CPT-04] The working name is taken twice more, and the brief's closest competitor could not be read
- **Severity:** low
- **Location:** store searches "spoiler guard" and "spoiler slayer"; `https://github.com/brettp/spoiler-slayer`
- **Reproduction:** `curl -s -A 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Safari/537.36' --compressed 'https://chromewebstore.google.com/search/spoiler%20guard' | grep -o '\./detail/[a-z0-9-]*/[a-p]\{32\}' | sort -u` lists `spoilerguard/jicifaokoanidaldplmgfpaepcabfcbi` ("SpoilerGuard", updated May 2, 2023) and `fandom-spoiler-guard/giegdlinoofghnkalmbkdldhldmhnkic` (17 users). Nine of the 46 listings are named "Spoiler Shield…". The search "spoiler slayer" returned no Spoiler Slayer listing, and `curl -s -o /dev/null -w '%{http_code}' https://github.com/brettp/spoiler-slayer` prints `403` from this session's proxy.
- **Impact on the project:** the placeholder is as crowded as the name it replaced; the rename before publishing (Phase 9) is necessary, not cosmetic. Spoiler Slayer, which the brief names as the closest extension, is unverified here.
- **Mitigation:** the owner's naming brainstorm checks each candidate with the same store search; the owner, or a session with access to that repository, reads Spoiler Slayer before the architecture cites it.

[^competitor-probe]: The competitor probe
[^brief]: "Spoiler Guard: the product brief"
[^spoilerproof-listing]: "Spoilerproof: The 1-Click Spoiler Block, its store listing"
