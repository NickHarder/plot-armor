---
type: Audit Area
title: "Audit, security: what the page can see of the extension, the daily download, and untrusted source text"
description: What a site's own scripts can read of a content script's work, how the daily pack download can be tampered with, the HTML that arrives inside the keyless sources, and the state of secrets in a repository with no code yet.
tags: [audit, security]
status: stable
generated: { by: claude-code/claude-opus-5-5, at: 2026-10-19T03:28:47Z }
sources:
  - id: mv3-probe
    resource: probes/mv3_document_start_probe.ts
    title: The Manifest V3 document_start probe
  - id: data-profile
    resource: data_profile.py
    title: The profile of the keyless data sources
  - id: brief
    resource: /references/brief.md
    title: "Spoiler Guard: the product brief"
  - id: plan
    resource: /PLAN.md
    title: "Plan: Spoiler Guard, from the gate ladder to the first release"
verified:
  - { by: human:nickharder, at: 2026-10-19T13:31:07Z }
approved_sha256: 7c49c2b2ef038cf69e574635fb2d6531a30cd5d2b1f29b9bad367e9469e4bc7d
---

# What this area covers

With no codebase, the security questions are about the platform and the data: what leaks from the
extension into a page, how the one network call the product makes could be abused, and what the
sources put into the pipeline. The brief's privacy promise is that no page text, URL or history
leaves the device and that packs are data checked against a schema, never code.[^brief] The plan's
invariants add blur by CSS class only and fail open.[^plan] Authentication does not apply: the
product has no account and no server of its own.

# Findings

### [SEC-01] A page's own scripts can read every class and attribute the content script writes, including the term that matched
- **Severity:** medium
- **Location:** `docs/audit/probes/mv3_document_start_probe.ts`, the page-world reads in `midParseObservation`
- **Reproduction:** `NODE_PATH=$(npm root -g) node docs/audit/probes/mv3_document_start_probe.ts`. Output: `"pageWorldSeesClass": "audit-blurred"`, `"pageWorldSeesTermAttribute": "Red Wedding"`, and `"pageWorldSeesChromeRuntime": false`: the content script's JavaScript is isolated from the page's, but the DOM they share is not.
- **Impact on the project:** a design that marks a blurred block with its term or pack (for the hover of UC4, say) hands the user's block list to the site and to every analytics script on it, which can then collect which shows a person has not seen yet. Even without the term, a site can see which blocks were blurred, and from their text infer the show. That breaks the spirit of "nothing leaves the device" without any network call by the extension.
- **Mitigation:** the architecture keeps the term, pack and score of each blur in the content script's memory (a `WeakMap` keyed by element), never in an attribute, and draws the hover inside a closed shadow root. The class name is fixed and carries nothing. The residual leak, that a blurred block is visible as blurred, is stated on the privacy page. The golden-page eval asserts that no attribute or text node added to the page contains a term.

### [SEC-02] The daily download is a file anyone with the publishing account can change, and its content hash travels beside it
- **Severity:** medium
- **Location:** the plan's Phase 6: a daily GitHub Action publishes `trending.json` and packs "with a content hash"; a likely host is `raw.githubusercontent.com` or GitHub Pages
- **Reproduction:** `curl -sI https://raw.githubusercontent.com/first20hours/google-10000-english/master/google-10000-english.txt | grep -iE '^(access-control-allow-origin|cache-control|etag)'` prints `cache-control: max-age=300`, `etag: "f386…"` and `access-control-allow-origin: *`: a file there is readable by the extension without a host permission, and a change reaches every user within five minutes of a push.
- **Impact on the project:** a hash published at the same origin catches corruption, not an attacker: whoever can push a pack can push its hash. A malicious pack cannot run code (packs are data), but it can do the two harms the product exists to prevent: add common words as strong terms, blurring the web for every user, or remove a show's terms, silently under-blocking. The sources the pipeline reads (Fandom, Wikidata, Wikipedia) are edited by anyone, so the same harm can enter upstream, through the nightly build, with no account compromised.
- **Mitigation:** the extension checks every downloaded pack against its schema and runs the common-word and spoiler-phrase linters on the device before using it; packs are signed in CI with a key whose public half ships inside the extension, as the brief's "signed releases" asks; a pack that fails keeps the last good one (fail open to the previous state, never to nothing). The architecture records the host and the signing scheme.

### [SEC-03] The sources send HTML in their text fields, and summaries are plot text
- **Severity:** medium
- **Location:** TVmaze `summary` fields of the schedule and show endpoints
- **Reproduction:** `python3 -I docs/audit/data_profile.py`. Output (03:18:35Z): in the US broadcast schedule for 2026-10-18, `html_in_show_summary_rate` 1.0 and `html_in_episode_summary_rate` 0.698; in the web schedule 0.722 and 0.181; Game of Thrones' own summary has HTML (`"html_in_summary": true`).
- **Impact on the project:** any source text that reaches the popup through `innerHTML` is an injection path into an extension page, which holds the extension's privileges; Manifest V3's default policy blocks inline script, not markup. Summaries are also plot text, which the brief forbids in generated packs and which would spoil on its own in the trending list.
- **Mitigation:** the pipeline keeps only names, ids, dates and a genre tag, strips any markup, and never ships a summary; the popup writes text with `textContent` only. The pack schema rejects a field with `<` in it.

### [SEC-04] There is nothing in the repository to leak yet, and the secret scan runs on every push
- **Severity:** info
- **Location:** the repository at commit `953b4bd`, `scripts/gate.sh` group `secrets`
- **Reproduction:** `make gate` prints `gate: secrets ok … secrets: no commit in origin/feat/kit-and-tracer-bullet..HEAD adds a line; nothing to scan` and `gate: green`; `ls src package.json` reports neither exists.
- **Impact on the project:** the product needs no secret at all: the sources are keyless, and the store's developer account lives outside the repository. The risk starts with Phase 6, when a workflow publishes files.
- **Mitigation:** the publishing workflow uses the repository's built-in token with the narrowest write permission; the signing key of SEC-02 is an Actions secret, never a file.

[^mv3-probe]: The Manifest V3 document_start probe
[^data-profile]: The profile of the keyless data sources
[^brief]: "Spoiler Guard: the product brief"
[^plan]: "Plan: Spoiler Guard, from the gate ladder to the first release"
