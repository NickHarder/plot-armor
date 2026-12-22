---
type: Store Listing
title: "Store listing: what the Chrome Web Store form asks, drafted for the owner"
description: The draft of every field of the Chrome Web Store listing for Plot Armor (name, summary, description, images, single purpose, permission justifications, data disclosures, privacy policy), and how a release reaches the store; the owner chooses the name and approves the rest.
tags: [listing, release]
status: stable
generated: { by: claude-code/claude-opus-5-5, at: 2026-12-18T05:44:18Z }
sources:
  - id: brief
    resource: /references/brief.md
    title: "Spoiler Guard: the product brief"
  - id: manifest
    resource: ../../manifest.json
    title: The extension's manifest
  - id: privacy-page
    resource: ../../src/popup/privacy.html
    title: The privacy page the extension carries
verified:
  - { by: human:nickharder, at: 2026-10-20T00:33:25Z }
  - { by: human:nickharder, at: 2026-10-20T02:07:51Z }
approved_sha256: 29f86fccb3c4b67e9d8b38ce00e4ac9aa507c77ec062faaa5c661eec655b31a6
---

# What this is

The Chrome Web Store's listing form, field by field, drafted from [the brief](/references/brief.md),
the manifest[^manifest] and the privacy page[^privacy-page]. Every field is the owner's to approve,
and the name is the owner's choice: **Plot Armor**, chosen on 2026-10-19 (CPT-04: "SpoilerGuard"
and "Fandom Spoiler Guard" exist already, so the placeholder could not ship; no published
extension is named Plot Armor). RL-03 holds the permission rows and the data disclosure
to the manifest on every push.

# The listing

| Field | Draft |
|---|---|
| Name | Plot Armor, the owner's choice; the manifest, the popup, the privacy page and the store images carry it |
| Summary (at most 132 characters) | Blurs spoilers for the shows and films you choose, before you read them. Nothing about you leaves your browser. |
| Category | Entertainment |
| Language | English |
| Icon | `src/icons/icon-128.png`, the shield of the design pass |
| Screenshots (1280x800) | In the brand guide's order and names: `store/images/screenshot-1-effect.png` (a thread with its spoilers blurred), `screenshot-2-before-after.png`, `screenshot-3-popup.png` (the popup, close up), `screenshot-4-control.png` (hover to see why, click to show it), `screenshot-5-privacy.png` ("Nothing about you leaves your browser." over four short facts) |
| Small promo tile (440x280) | `store/images/promo-tile-440x280.png` |
| Marquee promo tile (1400x560) | `store/images/marquee-tile-1400x560.png` |
| Promo video | `store/promo-trailer.mp4` (30 seconds, 1920x1080, with music), uploaded to YouTube by the owner; the field takes its YouTube address. `store/promo-video.mp4` (15 seconds, 1280x720, with music) is for X and LinkedIn, and `store/promo-short.mp4` (15 seconds, 1080x1920) for Shorts, Reels and TikTok |
| Support URL | https://nickharder.github.io/plot-armor-site/support.html#plot-armor, the family's support page, whose links open the same prefilled issues in plot-armor-packs as the popup's report links |
| Privacy policy | https://nickharder.github.io/plot-armor-site/privacy.html, published with the daily file |

The images are drawn by `node scripts/make_store_images.ts` on an invented page
(`store/demo-page.html`), in the family's shared frames (`scripts/store_frames.ts`, the same file
in every extension of the family) with Inter pinned in `store/fonts/` (SIL Open Font License); the
tiles are full bleed in the family's navy and carry the icon and the name only, as Chrome's image
rules ask, with "An extension by Nick Harder" on the marquee. The videos are drawn by
`node scripts/make_promo_trailer.ts`: a post being typed that ends on a character's name, the
family's blade cutting it in two while the same post flies in blurred, a feed, a show added, the
trending list, a blur shown again, and the family's end card.

## Description

Type the name of a show or a film, even "GoT", and Plot Armor blurs what could spoil it: its
characters, places and events, on any page, before you read them. Hover a blur to see why it is
blurred; click to show it, or mark it "Not a spoiler" and it stays visible.

- Curated packs for popular shows, and packs built every week for what is trending, from names only.
- "Trending now": one tap blocks a show everyone is talking about.
- Strict mode blurs whole pages about a show, for the episodes you have not seen yet.
- The term list stays hidden until you ask, because a list of names can spoil by itself.
- Your own words, for anything a pack misses. A title with no pack can be blurred by its own words.
- One switch for every site, one for the site you are on, and Undo when you remove a title.

Private by design: it reads pages only to compare their text with your blocked titles, inside your
browser. It keeps your choices in your browser (and, only if you turn on sync, in your browser's own
sync) and sends nothing about you anywhere else. Once a day it downloads one public file of trending
titles and packs. Banks, email and document editors are left alone, and sites-only mode keeps it to
YouTube and Reddit. No account, no tracking, no AI. Nothing about you leaves your browser.

## Single purpose

Blur spoilers, on the pages a person reads, for the shows and films that person chooses to block.

## Permission justifications

| Permission | Why it is needed |
|---|---|
| `storage` | Keeps the person's blocked titles, own terms, strict-mode choices, when each block ends, the episode watched up to, the teams whose scores are hidden, packs imported from files, "Not a spoiler" rules, counts and the last daily file in the browser; the person's choices are synced through the browser's own sync only if they turn sync on, and nothing is sent anywhere else |
| `alarms` | Starts the one daily download of the public trending file, on a timer that has nothing to do with browsing |
| `scripting` | Registers the content script on every site, or only on YouTube and Reddit in sites-only mode, and never on banks, email or document editors |
| `<all_urls>` | A spoiler can appear on any page; the content script reads a page's text to compare it with the blocked titles inside the browser, and changes the page only by blurring parts of it |

## Remote code

No. All code is in the package; the daily file is data (titles and term lists), checked against
a signature and a schema before use.

## Data disclosures

Data collected: none. No personally identifiable information, health, financial, authentication,
personal communications, location, web history, user activity or website content is collected
or transmitted. The certifications all apply: no data is sold, none is used or transferred for
purposes unrelated to the single purpose, and none is used to determine creditworthiness.

Open for the owner: Chrome's user-data FAQ asks that data handled only on the device be disclosed
too ("Extensions are required to disclose how they handle user data, even when data is processed
or stored locally"), and Plainlink's and No Sale's drafts tick "Website content" for that reason.
Plot Armor reads page text in the same way. Whether to tick it here is the owner's call; the line
above, and the eval case RL-03 that checks it, stay as approved until then.

# How a release reaches the store

1. The production signing key is committed (`node scripts/make_signing_key.ts`); the release
   refuses a build without one, which would never download the daily file.
2. The version in `manifest.json` is raised, merged, and tagged `v<version>` on `main`.
3. The Release workflow builds, packages reproducibly, checks that the zip is exactly the build and
   that its version is the tag's (RL-02), and drafts a GitHub release with the zip and its SHA-256.
4. The owner uploads that zip in the developer dashboard, with this listing; the first version goes
   through review before it is public.

[^manifest]: The extension's manifest
[^privacy-page]: The privacy page the extension carries
[^brief]: "Spoiler Guard: the product brief"
