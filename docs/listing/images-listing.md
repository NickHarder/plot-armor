---
type: Store Listing
title: "Store listing for Plot Armor Images, drafted for the owner"
description: The draft of every field of the Chrome Web Store listing for the image add-on (name, summary, description, images, single purpose, permission justifications, data disclosures, privacy policy); the owner approves and submits it.
tags: [listing, release]
status: draft
generated: { by: claude-code/claude-opus-5-6, at: 2026-12-22T21:00:28Z }
sources:
  - id: addon-manifest
    resource: ../../src/addon/manifest.json
    title: The add-on's manifest
  - id: addon-privacy-page
    resource: ../../src/addon/privacy.html
    title: The privacy page the add-on carries
---

# What this is

The Chrome Web Store's form for Plot Armor Images, field by field, from its manifest[^addon-manifest]
and its privacy page[^addon-privacy-page]. RL-08 holds the permission rows and the data disclosure to
the manifest on every push. Plot Armor's own listing is [store-listing.md](/listing/store-listing.md).

# The listing

| Field | Draft |
|---|---|
| Name | Plot Armor Images |
| Summary (at most 132 characters) | Blurs spoilers in memes and screenshots, by reading the text in pictures for Plot Armor. Nothing about you leaves your browser. |
| Category | Entertainment |
| Language | English |
| Icon | `src/addon/icons/icon-128.png` |
| Screenshots (1280x800) | `store/addon/screenshot-1-effect.png`, `screenshot-2-before-after.png`, `screenshot-3-hover.png`, `screenshot-4-control.png`, `screenshot-5-privacy.png` |
| Small promo tile (440x280) | `store/addon/promo-tile-440x280.png` |
| Marquee promo tile (1400x560) | `store/addon/marquee-tile-1400x560.png` |
| Promo video | `store/addon/promo-trailer.mp4` (30 seconds, 1920x1080), uploaded to YouTube by the owner; `promo-video.mp4` and `promo-short.mp4` (15 seconds, wide and upright) are for social posts |
| Support URL | https://nickharder.github.io/plot-armor-site/support.html#plot-armor |
| Privacy policy | https://nickharder.github.io/plot-armor-site/plot-armor-images/privacy.html |

All of it is drawn by `node scripts/make_addon_promo.ts`, which films the real add-on beside the
real Plot Armor on invented pages. The videos tell one story in plain words: a meme gives a finale
away, Plot Armor Images blurs it, and the other pictures stay clear. The show in them is invented.

## Description

Spoilers hide in memes, and text blockers can't read pictures. Plot Armor Images can. It reads the
words in the pictures on a page and blurs the ones that name something from a show or film you
block in Plot Armor.

It needs Plot Armor, which is free: https://chromewebstore.google.com/detail/plot-armor/lgadnhmifdlafjompobnbaoogfjcjnej

- Reads English text in memes and screenshots, inside your browser. No picture is uploaded.
- Point at a blur to see why. Click it, or press Enter, to show it.
- "Not a spoiler" keeps a picture clear from then on.
- Blurs known spoiler pictures from a list people keep and review.
- Beta, off until you turn it on: blurs pictures that look like the title's posters and episodes.
- Pausing Plot Armor, or turning it off on a site, does the same here.

It is a large download, about 80 MB, because the readers come with it instead of running on someone
else's computer. It reads a video's cover, not the video itself. Banks, email and
document editors are left alone. No account, no ads, no analytics. Nothing about you leaves your browser.

## Single purpose

Blur pictures that spoil the shows and films a person blocks in Plot Armor.

## Permission justifications

| Permission | Why it is needed |
|---|---|
| `storage` | Keeps the add-on's switches, the pictures marked "Not a spoiler", two counts and the last daily files in the browser |
| `offscreen` | Reading text in a picture takes WebAssembly and a worker, which a service worker cannot run; the add-on does it in one offscreen document, for no other use |
| `alarms` | Starts the daily download of the two public, signed files (known spoiler pictures and picture references), on a timer that has nothing to do with browsing |
| `<all_urls>` | A spoiler can be in a picture on any page, and pictures are often served from another site than the page; the add-on fetches a picture's own address, without cookies, to read it inside the browser. It never runs on banks, email or document editors |

## Remote code

No. The text reader (Tesseract), its English model and the picture model (CLIP) are in the package.
The two daily files are data (fingerprints and numbers), checked against a signature and a schema
before use. `wasm-unsafe-eval` is there for the packaged WebAssembly only.

## Data disclosures

Data types ticked: Website content (the owner's choice, 2026-12-22), because the add-on reads the
pictures on a page, though only in the browser. Nothing else is ticked. No picture, text, address or
browsing activity is sent to the developer or to anyone else. A picture is asked for again from the
address the page took it from. The certifications all apply: no data is sold, none is used or
transferred for purposes unrelated to the single purpose, and none is used to determine
creditworthiness.

# Before it is submitted

1. Plot Armor 0.2.0 or later is live: the add-on follows its pause and its sites from that version on.
2. The first upload gives the add-on its id. That id goes into `src/worker/companion-ids.json`, and
   Plot Armor is released again; until then Plot Armor does not answer the add-on.

[^addon-manifest]: The add-on's manifest
[^addon-privacy-page]: The privacy page the add-on carries
