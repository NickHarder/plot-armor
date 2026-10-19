---
type: Audit Area
title: "Audit, compliance: the store's user-data rules, install warnings, data licences and source etiquette"
description: What the Chrome Web Store requires of an extension that reads every page even when nothing leaves the device, the install warnings Chromium shows for each permission choice, the licences of the data the packs derive from, what the product stores and for how long, and the absence of any model provider.
tags: [audit, compliance, privacy]
status: stable
generated: { by: claude-code/claude-opus-5-5, at: 2026-10-19T03:28:47Z }
sources:
  - id: user-data-faq
    resource: https://developer.chrome.com/docs/webstore/program-policies/user-data-faq
    title: Chrome Web Store, user data FAQ
  - id: program-policies
    resource: https://developer.chrome.com/docs/webstore/program-policies/policies
    title: Chrome Web Store program policies
  - id: review-process
    resource: https://developer.chrome.com/docs/webstore/review-process
    title: Chrome Web Store review process
  - id: permission-warnings
    resource: https://developer.chrome.com/docs/extensions/develop/concepts/permission-warnings
    title: Chrome extensions, permission warning guidelines
  - id: tvmaze-api
    resource: https://www.tvmaze.com/api
    title: TVmaze API documentation, licensing and rate limiting
  - id: wikimedia-rate-limits
    resource: https://www.mediawiki.org/wiki/Wikimedia_APIs/Rate_limits
    title: Wikimedia APIs, rate limits
  - id: warning-probe
    resource: probes/permission_warning_probe.ts
    title: The permission warning probe
  - id: data-profile
    resource: data_profile.py
    title: The profile of the keyless data sources
  - id: brief
    resource: /references/brief.md
    title: "Spoiler Guard: the product brief"
verified:
  - { by: human:nickharder, at: 2026-10-19T13:31:08Z }
approved_sha256: c61f19ceb499f580887223b9f0e0d5a5b3490354e5750cc8f25ee35e529226c1
---

# What this area covers

Audit logging, retention, and what it means to send this data to a model provider, as the skill
asks, read for an extension with no server: what the store requires, what the user is asked to
accept at install, under which licences the packs are built, and what the product keeps. Every
quotation below was fetched on 2026-10-19 with the command in its reproduction.

# Findings

### [CMP-01] The store requires a disclosure and a privacy policy even though nothing leaves the device
- **Severity:** high
- **Location:** the Chrome Web Store user data FAQ, question 3, and the program policies' privacy section[^user-data-faq][^program-policies]
- **Reproduction:** `curl -s --compressed https://developer.chrome.com/docs/webstore/program-policies/user-data-faq | grep -o 'Extensions are required to disclose how they handle user data, even when data is processed or stored locally[^.]*'` prints the sentence, ending "on a user&#39;s device and is not transmitted to external servers or third parties". The same FAQ lists "information about the website content or resources a user requests or interacts with" as user data.
- **Impact on the project:** a content script that reads every page's text handles website content, so the privacy page of UC8 is a condition of publishing, not a courtesy, and the dashboard's data disclosures must match it. The plan has the privacy page in Phase 8 and the listing in Phase 9, which is the right order; the store's wording makes it blocking.
- **Mitigation:** Phase 8's privacy page states what is read (page text, on the device), what is stored (the block list and allow-rules), what is fetched (the daily file) and that nothing is sent; Phase 9's dashboard disclosures are written from it. The owner approves the wording, as the plan already says.

### [CMP-02] Every-site access shows the strongest install warning and slows review; optional access shows none, and adding a required site later disables the extension
- **Severity:** medium
- **Location:** the manifest's `content_scripts.matches`, `host_permissions` and `optional_host_permissions`
- **Reproduction:** `NODE_PATH=$(npm root -g) node docs/audit/probes/permission_warning_probe.ts`. Output, from Chromium's `getPermissionWarningsByManifest`: content scripts on `<all_urls>`: `["Read and change all your data on all websites"]`; on the four adapter sites only: `["Read and change your data on a number of websites"]`; `<all_urls>` as an optional host permission: `[]`; adding `unlimitedStorage` adds no warning. Then `curl -s --compressed https://developer.chrome.com/docs/webstore/review-process | grep -o 'Reviews may take longer for extensions that request broad host permissions[^.]*'` and `curl -s --compressed https://developer.chrome.com/docs/extensions/develop/concepts/permission-warnings | tr -s ' \n' ' ' | grep -o 'the extension will be disabled until the user accepts the new permission'` both print their sentence.[^warning-probe][^review-process][^permission-warnings]
- **Impact on the project:** Lena, the reluctant installer, is asked to accept the strongest warning there is, and the program policies require "the narrowest permissions necessary".[^program-policies] A sites-only mode built from required host permissions has a trap: adding the Instagram adapter in the next release would disable the extension for every user until each accepts again.
- **Mitigation:** the architecture decides between every-site content scripts (the generic fallback needs them) and a narrow default with every other site as an optional permission granted from the popup; either way, adapter sites added later are optional, never required. The decision is defended in the architecture with this probe's output as evidence.

### [CMP-03] TVmaze and Fandom data are CC BY-SA: credit in the product, and ShareAlike on every pack built from them
- **Severity:** medium
- **Location:** TVmaze API licensing section; Fandom's `rightsinfo`[^tvmaze-api]
- **Reproduction:** `curl -s --compressed https://www.tvmaze.com/api | sed 's/<[^>]*>//g' | grep -o 'Use of the TVmaze API is licensed by[^.]*'` prints "Use of the TVmaze API is licensed by CC BY-SA", and the page continues "as long as TVmaze is properly credited as source and your usage complies with the ShareAlike provision … by linking back to TVmaze from within your application". `python3 -I docs/audit/data_profile.py` reports Fandom's `"licence": "CC-BY-SA"` with `"licence_url": "https://www.fandom.com/licensing"`.[^data-profile]
- **Impact on the project:** generated packs and `trending.json` are derived from CC BY-SA data, so they must be published under CC BY-SA, which the brief already intends for packs, and the popup or the privacy page must credit and link TVmaze and the Fandom wiki. The extension's own code is not affected. Wikidata's licence was not fetched in this audit, because its servers refused this machine ([DQ-03](/audit/data-quality.md)).
- **Mitigation:** the pack schema has `source` and `licence` fields; the popup's "about" names TVmaze, Fandom and Wikipedia with links; the architecture records Wikidata's licence once read.

### [CMP-04] The pipeline must identify itself to Wikimedia and keep to limits that Wikimedia calls experimental
- **Severity:** medium
- **Location:** the daily GitHub Action's requests to the pageviews API and Wikidata[^wikimedia-rate-limits]
- **Reproduction:** `curl -s -A 'shield-guard-audit/0.1 (https://github.com/NickHarder/shield-guard)' 'https://www.mediawiki.org/w/index.php?title=Wikimedia_APIs/Rate_limits&action=raw' | grep -o 'limit the number of concurrent requests to 3 or fewer\|respect the Retry-After header[^.]*\|new in 2026 and are subject to experimentation and change'` prints all three. The same page sets 10 requests a minute for a client with no identifying User-Agent and 200 for a compliant one. TVmaze allows "at least 20 calls every 10 seconds per IP address".[^tvmaze-api]
- **Impact on the project:** a daily job that sends a default User-Agent is limited to 10 requests a minute, and limits "subject to experimentation and change" can tighten without notice, which is the "trending sources changing" risk of the brief made concrete.
- **Mitigation:** the pipeline sends a User-Agent with the repository's URL, runs one request at a time, honours `Retry-After`, caches every response it builds from, and publishes yesterday's file when a source refuses, as the brief's bundled fallback says.

### [CMP-05] The product keeps a local record of sites the user visited, in its allow-rules, with no retention limit
- **Severity:** low
- **Location:** the brief's learning design: "'not a spoiler' makes a local allow-rule (term + domain or container)"[^brief]
- **Reproduction:** `grep -n 'term + domain' docs/references/brief.md` prints line 106 of the brief.
- **Impact on the project:** each allow-rule stores a domain the user was on when they pressed "Not a spoiler": a fragment of browsing history, local but readable by anyone with the browser profile, and kept forever. There is no server, so there is no audit log to keep; the store's disclosure (CMP-01) covers this data too.
- **Mitigation:** the popup lists allow-rules and deletes one or all; the privacy page says they are stored and where; the architecture decides whether a rule stores the domain or only the container.

### [CMP-06] No data goes to a model provider, by the owner's decision, while three competitors send page text to one
- **Severity:** info
- **Location:** the brief's decision table; the competitor census in [the competitors area](/audit/competitors.md)
- **Reproduction:** `grep -n 'No AI or LLM API calls in the product' docs/references/brief.md` prints line 34 of the brief; `python3 -I docs/audit/probes/competitor_probe.py` names `api.openai.com`, `generativelanguage.googleapis.com` and a Cloud Run AI service in three competitors' code ([CPT-03](/audit/competitors.md)).
- **Impact on the project:** the question "what does it mean to send this data to a model provider" has the answer "it is not sent": page text never leaves the device, and the optional offline drafting of pack terms sends only public titles and names at build time. Smart mode, parked by the owner, would reopen every finding of this area.
- **Mitigation:** the privacy eval proves no request on every push; if Smart mode is ever proposed, it comes with its own audit of this area.

[^user-data-faq]: Chrome Web Store, user data FAQ
[^program-policies]: Chrome Web Store program policies
[^review-process]: Chrome Web Store review process
[^permission-warnings]: Chrome extensions, permission warning guidelines
[^tvmaze-api]: TVmaze API documentation, licensing and rate limiting
[^wikimedia-rate-limits]: Wikimedia APIs, rate limits
[^warning-probe]: The permission warning probe
[^data-profile]: The profile of the keyless data sources
[^brief]: "Spoiler Guard: the product brief"
