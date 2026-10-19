---
type: Plan
title: "The paid plan: a disclosed switch, built into the first release"
description: How Plot Armor ships a dormant paid plan (for example $5 a month) in its first release, so the owner can turn it on later for every installed version through the signed daily file, with offline licence keys and the core kept free.
tags: [plan, monetization, release]
status: draft
generated: { by: claude-code/claude-opus-5-5, at: 2026-10-19T23:26:30Z }
sources:
  - id: daily-bundle
    resource: ../../src/download/daily-bundle.ts
    title: The daily file's checks in the extension
  - id: listing
    resource: ../listing/store-listing.md
    title: The store listing draft
---

# What the owner asked for

On 2026-10-19 the owner asked, word for word: "write a plan to give me a backdoor i can flip if i
ever waanted to monitize the extension. for example $5/month. i need to be able to do this on any
version even old ones, so it needs to be in the first release."

The plan below is that switch, built so the stores and the users can see it exists: a
**disclosed, dormant paid plan** that the owner turns on from the signed daily file.

# Decisions locked with the owner (2026-10-19)

| Question | The owner's answer, word for word |
|---|---|
| When you flip the switch, what should become paid? | "Extras only (Recommended)" |
| How should a paying user prove they paid? | "Signed licence key (Recommended)" |
| Should the store listing and privacy page say a paid plan may come? | "Disclose now (Recommended)" |

# What the repository already settles

- **Only the daily file reaches old versions.** Every installed version downloads the signed
  daily file once a day and checks it with the bundled production key. A field in that file is
  the only way to change the behaviour of a version already installed, so it carries the switch.
- **The first release must accept fields it does not know.** Today the extension rejects a daily
  file whose payload has any key beyond `format_version`, `sequence`, `for_date`, `trending` and
  `packs`.[^daily-bundle] If version 1 ships that way, a later daily file that adds the plan, or
  anything else, is refused by every old version, which would then stop getting trending titles.
- **The product promises no account and no tracking.** The listing says "No account, no tracking,
  no AI".[^listing] An offline licence key keeps that promise: no account, no login, no server
  call to check a key. The renewal call below is made only for someone who bought, and the
  privacy page says so.
- **The code can be patched out of a local copy.** The store package is readable; anyone can edit
  their own copy. That is true of every extension, costs little, and is not worth defending
  further.

# How it works

## The switch: a signed `plan` field in the daily file

An optional field of the payload, signed with everything else. Version 1 reads it; a malformed
plan is ignored and the extension stays as it is (free), never locked by mistake.

| Field | What it holds |
|---|---|
| `state` | `off` or `on`. Absent means `off`. |
| `paid_features` | The ids of the features that need a licence while `on`, from the list below. An id the version does not know is ignored. |
| `price_label` | What the popup shows, such as "$5 a month". Data, so the price changes without a release. |
| `checkout_url` | The https page where a person buys. Opened only on their click. |
| `renewal_url` | Optional: the https address a bought licence renews from (below). |
| `trial_days`, `grace_days` | A trial from the moment the plan is first seen on, and the days a lapsed licence keeps working. |
| `licence_keys` | Extra public keys licences may be signed with, so the licence key can be rotated without a release. |
| `revoked` | Hashes of licence ids refunded or charged back. |

## What stays free, and what can be locked

The core is never locked, as the owner chose: the curated packs, blurring and revealing, "Not a
spoiler", personal terms, the allow-list and sites-only mode. Version 1 knows these feature ids,
so a plan can name any of them as paid:

| Feature id | What it locks |
|---|---|
| `trending` | Trending suggestions in the popup |
| `generated-packs` | Blocking a title through a generated pack |
| `community-packs` | Blocking a title through a community pack |
| `strict` | Strict mode |
| `episode-scope` | "Watched through" episode scoping |
| `hidden-scores` | Hiding sports scores |
| `pack-files` | Importing and exporting pack files |
| `expiring-blocks` | Blocks that end on a date |

A feature added after version 1 checks the plan in its own code.

**Nothing already blocked stops blurring.** When a feature becomes paid, a pack the person
already blocks keeps blurring; only adding a new one asks for the licence. A spoiler blocker that
lets spoilers through after an update would break its one promise.

## The licence key

- **What it is:** a short text, `<payload>.<signature>`, base64url. The payload holds a random
  licence id, the plan, when it was issued and when it runs out. It holds no email and no name.
  The signature is ECDSA over `P-256`, checked offline with Web Crypto, the same way as the daily file.
- **How a person gets one:** they click "Get Plus", buy on the hosted checkout, and receive the
  key by email. They paste it once into the popup.
- **Who signs it:** one small function the owner runs, called by the payment provider's webhook
  on each payment. Its private key lives only in that function's secret store, never in a
  repository or a chat, like the daily signing key.
- **Monthly renewal:** a key runs out a few days after the paid month. A version that holds a key
  and sees a `renewal_url` asks it for a fresh key once a day, sending only the licence id; a
  cancelled subscription gets no new key, and the key lapses after `grace_days`. This is the only
  request the extension makes besides the daily file, and only for someone who bought.

## What the person sees

- **Plan off** (the first release, and until the owner flips it): nothing changes. No badge, no
  upsell. The listing and the privacy page say a paid plan may come.
- **Plan on:** a locked feature shows its name, the price label and a "Get Plus" button; a trial,
  if any, counts down in the popup. Paste a key, and the features unlock at once.
- **Plan switched back off:** everything unlocks for everyone.

# Disclosure (drafts for the owner to approve)

- **Listing, one line:** "Free today. A paid plan for extra features may be offered later; what
  you use now stays free."
- **Privacy page, one paragraph:** the daily file can turn on a paid plan; a licence key is checked
  in the browser; if you buy, the extension renews your key once a day from the seller's address,
  sending only the key's random id, never your email or your browsing.

# The work, in order (all before the first release tag)

1. **The daily file accepts fields it does not know** (a forward-compatible payload), with a test
   that a future file carrying an unknown key still verifies and keeps its trending titles.
2. **The plan field:** read, checked, stored; a malformed plan is ignored; tests for each state.
3. **Feature gates:** each feature id above checks the plan; tests that `off` changes nothing, that
   `on` locks only the listed features, and that a pack already blocked keeps blurring.
4. **Licence keys:** the format, offline verification, expiry, grace, rotation and revocation, with
   a test key; the popup's "Get Plus" and paste field.
5. **Renewal:** the once-a-day renewal request when a key and a `renewal_url` exist, and the
   privacy page's paragraph.
6. **Disclosure:** the listing and privacy lines above, once the owner approves their wording.
7. **The owner's side, ready but switched off:** `scripts/make_licence_key.ts` (like the daily
   signing key script), and the webhook function, written and tested but not deployed until the
   owner chooses a payment provider and flips the plan.

**Effort:** about 12 hours for steps 1 to 6. **Cost:** $0 until the owner deploys the function and
opens a payment account; a merchant-of-record provider (which handles sales tax) takes a share of
each sale.

# What still needs the owner

- **Approve the disclosure wording** in the listing and privacy page (creative call).
- **Approve which features are paid when the time comes.** The list is data in the daily file, so
  this can wait until the flip.
- **Choose the payment provider and deploy the function** when monetizing; nothing is needed
  before the first release.

[^daily-bundle]: The daily file's checks in the extension
[^listing]: The store listing draft
