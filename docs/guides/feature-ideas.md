---
type: Plan
title: "Features users may want after the first release, for the owner to pick"
description: A ranked list of features Plot Armor's users would plausibly want after the first release, each with who it serves, why, its size and how to tell whether people want it, for the owner to choose from once real users exist.
tags: [plan, roadmap]
status: draft
generated: { by: claude-code/claude-opus-5-5, at: 2026-10-19T23:45:00Z }
---

# How to read this

These are guesses until people use the product. Each one says who it is for (the personas of
[the user document](/USERS.md)), why they would want it, its size, and the signal that would show
people want it. Every idea keeps the product's promises: no AI, no account, no server of its own,
nothing about the person leaves the browser, and it stays free.

Sizes: **S** is under a day, **M** is two to four days, **L** is a week or more.

**What I would pick first:** the four in "Before anything else", then curated packs for the
shows people actually block, then Firefox for Android and sync. Everything after that should wait
for what the first users say.

**The owner's choice (2026-10-19):** "Approved, go with your recommendations. merege on green and
dont ask. just keep building until done". Built in this order: the report and request buttons,
the first-run page, the store images, Firefox for Android, sync. Curated packs for the shows people
block most wait for the first users' requests, since nothing else says which shows those are.

# Before anything else: learning what users want

With no telemetry, the product cannot learn from its users unless they tell it. These come first
because every later choice depends on them.

| Feature | For | Why | Size | Signal it is wanted |
|---|---|---|---|---|
| **"Report a problem" in the popup and the hover card**: "a spoiler got through" or "this was not a spoiler". It opens a prefilled GitHub issue or email the person can read and edit before sending, and sends nothing on its own. | Maya, Dev | The only way to hear about missed spoilers and false blurs without tracking anyone. | S | Reports arrive; each becomes a pack fix or a regression case. |
| **"Request a pack"** when a typed title has no pack: one tap opens a prefilled issue on the public packs repository. | Maya, Priya | Shows which titles people want, which is what the curated packs should follow. | S | Requests per title; the most requested get curated first. |
| **A first-run page**: pick your shows in 30 seconds, see a sample blur, learn click-to-reveal and "Not a spoiler". | Lena, Maya | People who install and block nothing get nothing. The first minute decides whether they keep it. | M | Store reviews stop asking "how do I use it"; fewer uninstalls in the store's stats. |
| **Store listing polish**: real screenshots of a blurred feed, a 20-second clip, and a clear one-line promise. | Everyone | The listing is the first thing anyone sees; the current images are placeholders. | S | Install rate on the store's dashboard. |

# Make the core better (what every user notices)

| Feature | For | Why | Size | Signal it is wanted |
|---|---|---|---|---|
| **More curated packs**, for the 30 to 50 shows people block most (from pack requests and trending). Generated packs are thinner. | Maya, Dev | Curated packs are the main reason to choose Plot Armor over a manual keyword blocker. | M, ongoing | Fewer "spoiler got through" reports per title. |
| **X and Instagram adapters** (built, waiting on your recordings). | Maya | X is where spoilers spread fastest after an episode airs. | S once recorded | Reports from those sites drop. |
| **Pause on this site, or for 10 minutes**, from the popup or a keyboard shortcut. | Everyone | When a person *wants* to read about the show, they now have to remove the block. | S | People use it rather than uninstalling. |
| **Blur style options**: lighter or stronger blur, a solid cover with "Spoiler: Game of Thrones", or collapse the post entirely. | Maya, Lena | Some find blur ugly or still too readable; a cover is calmer. | S | Which style people pick (asked in reviews; nothing is collected). |
| **Right-click "Hide this as a spoiler"** on selected text, adding it to your own terms. | Maya | Faster than typing in the popup when a missed name is right there. | S | Fewer missed-spoiler reports for the same term. |
| **Screen-reader friendly blurs**: a blurred block announces "Hidden spoiler about Game of Thrones, press to reveal". | People using screen readers | Today a blur hides text visually but not from assistive technology. | S | It is the right thing; no signal needed. |

# Reach more of people's day

| Feature | For | Why | Size | Signal it is wanted |
|---|---|---|---|---|
| **Firefox for Android** (built 2026-10-20: the Firefox build declares Android from 142): the Firefox build already exists, and Firefox on Android runs extensions. | Maya | The phone is where people scroll most, and no Chrome extension reaches it. | S to M | Installs from Android Firefox. |
| **Sync the block list across your computers** (built 2026-10-20, off by default) through the browser's own sync, with no server of ours. | Maya, Dev | Blocking a show on the laptop and not the work computer is how spoilers get through. | S | People enable it (a setting, off by default). |
| **More sites with their own adapter**: TikTok on the web, Facebook, Tumblr, Discord on the web, news sites' "trending" boxes. | Maya, Dev | The generic fallback covers them roughly; an adapter blurs whole posts and thumbnails. | M each | Reports per site decide the order. |
| **Safari on iPhone and Mac**: a Safari web extension. | iPhone users | Big reach, but a separate build, an Apple developer account (US$99 a year) and App Store review. | L | Only if many people ask for it. |

# Smarter blocking

| Feature | For | Why | Size | Signal it is wanted |
|---|---|---|---|---|
| **"New episode tonight" nudges**: when a show on your list airs (from the daily file's schedule), offer to block it until you mark it watched. | Maya | The riskiest day is the day an episode airs; the person may not think to block it. | M | People accept the nudge. |
| **Block a whole franchise at once** (all Marvel films, every Star Wars show). | Dev | Shared characters across titles mean one pack misses spoilers from another. | M | Requests that name a franchise. |
| **Video games and book series as packs**, built the same way from structured data. Spoilerproof covers games. | Priya, gamers | Game and book spoilers spread the same way and blockers rarely cover them. | M | Pack requests for games and books. |
| **Whole leagues for score hiding** ("hide all NFL scores until I mark the game watched"). | Sam | Typing every team is tedious. | S | Score hiding gets used. |
| **Spoiler-free YouTube mode**: hide "up next", end screens and comments on videos about a blocked title. | Dev, Maya | YouTube's recommendations are where film spoilers live. | M | Reports from YouTube drop. |

# Community and sharing

| Feature | For | Why | Size | Signal it is wanted |
|---|---|---|---|---|
| **Share your block list by link**, built on the pack files that exist (a household or a group chat watching the same show). | Maya's friends | Groups watch together and get spoiled together. | S | Shared links in reviews and issues. |
| **Curator credit in the popup**: each community pack names who made it. | Curators | Credit is why people contribute packs. | S | Community pull requests. |
| **The popup in other languages**, then packs in other languages. | Non-English users | The store reaches every country; packs are English today. | M, then L | Installs by country on the store's dashboard. |

# Ideas I would not do

| Idea | Why not |
|---|---|
| AI that decides what is a spoiler | Breaks the product's core promise (no AI, nothing leaves the browser) and its main difference from competitors. |
| Accounts or a server of our own | Breaks "no account", adds cost and a breach risk, for little gain: sync works through the browser. |
| Usage tracking, even anonymous | The privacy promise is a selling point; the report buttons above learn what is needed without it. |
| A paid plan | You chose to keep Plot Armor free (2026-10-19). |
