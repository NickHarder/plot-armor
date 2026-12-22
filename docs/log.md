# History

What changed in this project and why, newest first. A commit shows the difference; an entry here
gives the reason. The `handoff` skill adds to it at every checkpoint, and the `write-okf-concept`
skill has the format.

## 2026-12-22
* **Decision** (the owner, 2026-12-22): trailers are slower and plainer, one idea each in everyday
  words, after a first-time viewer could not follow them. Plot Armor Images' three videos are recut
  to it: a scene lasts as long as its words take to read, one thing moves at a time, and hovering and
  showing are left to the screenshots. Plot Armor's own trailer keeps its story.
* **Fix** (the same round, as a new user): the popup finds a title typed in a hurry: without its
  spaces ("gameofthrones"), without "the", with a season, or with one letter wrong in a name of
  eight letters or more ("game of throns"). An entry near two titles is still not guessed (MT-01's
  tests). A long trending title no longer pushes its Block button to a second line.
* **Update**: the store pictures and videos of both extensions show the stronger blur and a video's
  cover blurred, and the trailer's popup scenes are larger. The listing names hashtags, links, video
  covers and embedded posts.
* **Fix** (a polish round that tried some 70 ways a page can show a spoiler): what a blur covered
  could still be made out when it held a headline or a large picture, in both extensions; the blur
  now grows with them, shows on blocks the page gives no box, and cannot be turned off or faded in
  by the page's own styles (GP-29).
* **Fix**, from the same round: names match as people write them online: "#RedWedding",
  "@GameOfThrones", "#RIPNedStark", "red-wedding", "red_wedding", "the Lannisters" (MT-07), a word
  followed by a note's number, and a link whose address ends in the article's number. A comment with
  its reply box in it blurs around the box, and a long post with a quote in it blurs (GP-30).
  Still readable, by choice or for want of a safe way: words set straight in the page's body or
  beside a text field with no element of their own, list options, words a stylesheet writes, and
  names cut up with a slash, an emoji or a space between every letter.
* **Fix**: a spoiler that starts right after a line break, or in the next part of the same block, is
  no longer missed. The last word of one line ran into the first of the next ("died<br>Ned Stark"
  was read as "diedNed Stark"), since the first version (GP-27). A "Not a spoiler" rule made on such
  a block may have to be made once more, since its text reads differently now.
* **Update**: heavy pages take a median of 28.7 ms and a p95 of 38.3 ms of added time, where the
  build before took 38.3 and 42.0, and 0.2.0 took 46.2 and 57.8, side by side (PF-01; the p95 still
  misses the 30 ms bar). The first walk looks a page over and reads in full only the blocks where a
  term could begin (GP-28), the service worker prepares the word index, and a page about to be
  parsed whole is waited for, 30 ms at most. What is left is a floor of small parts: starting the
  script and reading the terms (about 6 ms), visiting every text once (about 8), the browser
  painting the page once more when it is shown (about 4), and compiling and collecting garbage.
  Three ideas measured no faster and were dropped: the same look for parts added later, slices at a
  higher priority, and a term set without its weak terms.
* **Fix**: a script or a new title the page adds late is no longer marked as a blurred block and
  counted in the popup when its text names a term (GP-25).
* **Decision** (the owner, 2026-12-22): nothing is submitted to a store for now.
* **Update** (version 0.3.0, not released): Plot Armor reads what a page holds beside its own text:
  frames, which follow the pause and the allow-list of the page around them (GP-24), open shadow
  roots (GP-25), and pictures painted as a background or shown as a video's poster, by the words
  around them (GP-26). Plot Armor Images reads the same pictures, and frames (GP-14). No new
  permission. The architecture's claim that only the top frame is read is replaced.
* **Fix**: Plot Armor Images could show a picture unread when two asked at once just after the
  browser started: the second was sent to the reader before it was listening (GP-14).
* **Update**: the matcher looks terms up by word instead of walking an Aho-Corasick automaton, whose
  build cost more than most pages' matching. A text is passed over as written unless it holds a
  term's one word or first two. With a smaller content script, 20 heavy pages take about a quarter
  less added time than version 0.2.0, measured side by side (PF-01; the 30 ms bar is still missed).
  Two ideas were built, measured and dropped, being no faster: judging a whole part of a page from
  its markup, and reading a block whole with selectors.
* **Fix**: one failed answer no longer stops the weekly trending list. A server error or a dropped
  connection is tried again, an article Wikipedia keeps refusing is left out, and when more than a
  tenth fail nothing is published, so last week's list stays (DQ-03). A single 503 for one article
  had stopped a whole run.
* **Decision** (the owner, 2026-12-22): both store listings tick "Website content" in the privacy
  answers, as Chrome's user-data FAQ asks even for data handled only in the browser (RL-03, RL-08).
* **Update**: the store's images and both extensions' videos are drawn again to the family's new
  format: 30-second trailers in five beats and two 15-second cuts each, on the shared stage, with
  `scripts/promo_cuts.ts` holding what the two scripts share. The trailer's own music synthesizer is
  gone; the family's is used. The hook now shows the spoiler landing without the extension, and the
  blade brings the extension in. Plot Armor Images has a fifth screenshot and its own listing draft
  ([images-listing.md](/listing/images-listing.md), RL-08).
* **Fix**: invisible characters inside a name (a soft hyphen, a zero-width space) no longer hide it
  from the matcher (MT-04).
* **Update**: a blurred picture's card names the term and the title, as Plot Armor's own does; the
  longer line was cut off.
* **Update**: the popup follows the family's guide: a switch for everywhere and one for the site, a
  line saying how many spoilers are blurred on the page or why none can be (UI-15), pill buttons,
  and the titles the extension came with before the first daily file. A title with no pack can be
  blurred by its own words (UI-14), and a removal can be undone (UI-13). A person's own words can be
  removed at last, in the popup and on the settings page.
* **Fix**: Plot Armor Images no longer switches itself off for a whole page when one picture is
  embedded in the page, runs on no bank, email or editor, keeps to sites-only mode, and picks up a
  change in Plot Armor without a reload. A blurred picture can be shown from the keyboard and is
  never read aloud by its description (GP-22). The page the pipeline makes picture references with
  is no longer in the store's build.
* **Update**: moving to a blur with the keyboard shows why it is blurred, and N marks it not a
  spoiler (GP-23). YouTube's Shorts, playlists and mobile cards blur whole, like its other cards.
* **Update**: both extensions say "Nothing about you leaves your browser", since each downloads a
  public file a day. Both are now version 0.2.0.
* **Fix**: with nothing blocked, the state of every new install, YouTube's cards and Reddit's posts
  stayed invisible: the stylesheet hides them until they are read, and nothing read them. They now
  show, and the hiding ends by itself after four seconds if the content script never comes (GP-20).
  Version 0.1.0 in the store has this fault.
* **Fix**: text outside a paragraph, list item or heading (a `div`, `span`, `th`, `dt` or `pre`)
  was never blurred, which is most of the text on many modern sites. The plain element around it
  owns it now (GP-18).
* **Fix**: a blur holds when the page re-renders the block, forges the extension's class or clicks
  it from a script; a block shown once blurs again when the page reuses it for another spoiler;
  pictures whose address or description arrives late are read (GP-19).
* **Update**: tabs open at install are protected without a reload, and blocking the first title,
  removing the last one, pausing and resuming all take effect at once in open tabs (GP-21). The
  p95 of the page cost fell from 74 ms to 50 ms on the same machine; the 30 ms bar is still missed.
* **Fix**: the weekly trending run had failed since ubuntu-latest became Ubuntu 26.04, where the
  pinned Playwright installs no Chromium. It runs on Ubuntu 24.04, and a failure to make the image
  add-on's picture references no longer stops the daily file. The site's privacy page is now the
  newest release's, not `main`'s, so the policy never describes a version people do not have.
* **Fix**: community packs travel in the daily file under their own key, `community_packs`
  (PK-15). Version 0.1.0 refuses a whole file whose `packs` holds anything but auto packs, so the
  first community pack merged would have stopped every update for everyone. None had been merged.

## 2026-12-19
* **Frame-exact timing** (the owner on the third preview, 2026-12-19: "make sure the cuts are clean and the text and images show at the same time unless its intentional to have it pop in"). The promo stage now moves every keyframe to a whole frame and films each frame at its middle, so no change is caught half-way, and it refuses to film when two things start to appear one to five frames apart, a near miss that reads as a glitch: things meant together land on the same frame, and a pop-in meant to follow comes at least six frames (0.2 s) later. Captions and pictures that opened a scene 0.05 to 0.1 s after its cut now arrive on the cut, and the end card's icon arrives with the card.
* **Promo rework after the owner's preview** (2026-12-19). The family's subtract is now a blade that cuts the spoiled forum in two, its halves falling, while the blurred forum flies in. The endorser line is "An extension by Nick Harder" (the owner's pick over "Small Print", which read as untrustworthy).
* **Real titles, one closing line, and the add-on's promo set** (the owner's notes on the second preview, 2026-12-19). The trailer's trending scene lists the top four titles with packs on the extension's own daily list of 2026-12-16 (Avengers: Doomsday, Dune: Part Three, Spider-Man: Brand New Day, The Gilded Age), by title text and three character names only, with no poster, still or logo; the invented titles are gone. The privacy beat ends on "No catch." so "Nothing leaves your browser." is said once, on the end card. Plot Armor Images gets its own set in store/addon/ from scripts/make_addon_promo.ts: a 40-second trailer, the 15-second cut, the upright short, four screenshots, the small tile and the marquee, with icon B. It films the real add-on beside the real Plot Armor (the test builds) on an invented meme wall (store/addon/demo-feed.html) whose memes it draws; the blocked title is House of the Dragon, and only the meme naming Vhagar blurs. scripts/family_stage.ts and scripts/family_music.ts are No Sale's promo stage and music, so the add-on's videos share the family's blade and end card. The test session takes an optional device scale for sharp shots.

## 2026-12-18
* **Promo relaunch under the Small Print family** (the owner's go on the promo plan, 2026-12-18: "proceed with it all"). The trailer is 40 seconds, not 50: the cold open stays, then the name and the promise "Stay online. Stay unspoiled.", one scene a feature, the other features on one three-second card, the privacy lines "No account. No analytics. No server. Nothing leaves your browser.", and the family's end card with "Add to Chrome. It's free.". The icon sits in the corner from the first frame, and the family's subtract stroke and sting wipe the spoilers off the forum. "Click if you're brave" and "we got carried away" are gone, so every caption says what the extension does. scripts/make_promo_trailer.ts now also cuts the 15-second store/promo-video.mp4 (with music, in place of the silent 19-second one make_store_images drew) and the upright store/promo-short.mp4. The tiles are full bleed in navy, the marquee says "A Small Print extension", the first screenshot leads with "Read the thread without the twist." and scripts/store_frames.ts is the same file as in No Sale, Plainlink and Stand-In.
* **Creation**: image blocking's fourth step, two parts. The community list of spoiler pictures:
  people flag known spoiler memes and stills in the public packs repository as 64-bit difference
  hashes, never the pictures; the list is checked on each pull request and again before the daily
  run signs it as `meme-fingerprints.json`, and the add-on blurs a picture within 6 bits of a
  listed one for a blocked title (GP-16). It is on by default, as a reviewed list of exact
  pictures is the least likely signal to be wrong. And "Ask AI" on a blurred picture's hover card,
  only where Chrome's on-device model is ready: the model is asked, on the device, whether the
  picture spoils the title, so a person can decide to show it unseen. Gemini Nano is not on the
  test browsers, so a stand-in plays it in the unit tests. The add-on's read request now says
  whether text is read and always carries the terms, so a picture matched by look or by the list
  is named by its title even with text reading off.
* **Creation**: the picture match, image blocking's third step, a beta in Plot Armor Images that
  is off until switched on. A picture is turned into a vector on the device by CLIP ViT-B/32
  (MIT; MobileCLIP was ruled out, as Apple's licence forbids commercial use) and compared with the
  blocked titles' reference vectors, made weekly in CI from TVmaze's pictures by the add-on's own
  encoder and signed with the daily file's key (TB-10). Google Images was ruled out as a source:
  its terms forbid automated querying. The add-on grows to about 114 MB with the model; the
  threshold (cosine 0.86, two references) is set on drawn pictures and waits for real stills.
  GP-15 checks it. The read and verdict messages inside the add-on now carry the references and
  whether a match was by text or by look, so their unit tests were updated to the new shape.
* **Creation**: Plot Armor Images, the image add-on, image blocking's second step. A separate
  extension, as the owner chose, that reads the text in pictures on the device with Tesseract.js
  (bundled; nothing is downloaded while browsing) and blurs a picture whose text names a blocked
  term, saying why on hover. It asks Plot Armor for the active terms, and Plot Armor answers only
  ids compiled into its build (TB-09). On the adapter sites pictures stay blurred until read, since
  Maya's persona allows no flash; elsewhere they blur once read. GP-14 runs both extensions in
  Chromium. The test builds now carry fixed manifest keys, so both ids are known.
* **Update**: images are read by the words around them, the first step of image blocking (no
  model). An image's file name (from `src`, or else `srcset`; never its query, nor a `data:` or
  `blob:` address) is read beside its alt text; a figure owns its caption, so a caption that names
  a term blurs the picture too; and an image that no card or block holds is its own owner and reads
  the link it sits in. Before, an image in a plain `div` was never read, and a captioned picture
  stayed visible while its caption blurred. GP-13 checks it. Reddit's own spoiler flag is not
  read: Reddit already blurs those posts, and the flag names no title.
* **Update**: one look across the family. The popup's foot is the family's: Settings, How it
  works and Privacy on one line, then the report links; its links are the accent (navy, amber in
  the dark) instead of blue, and the muted text is #666a76, which holds 4.5:1 on cream (the
  guide's #6b6f7b fell just short in the family's axe checks). The store images are drawn by
  `scripts/store_frames.ts`, the same file the other two extensions carry, with Inter pinned in
  `store/fonts/` (OFL), and named as the guide asks: screenshot-1-effect, -2-before-after,
  -3-popup, -4-control, -5-privacy; the tiles carry only the icon and the name. The 50-second
  trailer is rendered again with the family's square icon and Inter. The listing keeps its
  approved "Data collected: none" and adds an open question for the owner: the other two listings
  tick "Website content", which Chrome's FAQ asks for even when content is read only on the device.

## 2026-12-17
* **Update**: the promo trailer is rendered again from the new popup (pause, folded options), with the hidden-scores team set on the settings page and the popup scaled so it never covers the scene's text; the store images name Inter first, as the brand guide asks, instead of relying on the system font.
* **Creation**: pausing, as the other two extensions of the family allow. The popup turns Plot
  Armor off for the site of the current tab, or pauses it everywhere (`src/storage/pause.ts`). A
  paused page stands down at once, as a failed one does but quietly, and resuming takes effect on
  the next load; while paused everywhere the toolbar button says "off". UI-12 checks it end to end.
* **Update**: the popup is one short screen. It keeps the pause, the lookup, the blocked titles,
  Trending and the report links. Each title's strict switch, end, episode, terms, export and
  check-in fold under "Options". Your own terms, hidden scores, sharing packs, the sites turned
  off, the week's counts and the "Not a spoiler" rules, sync and sites-only move to a settings
  page (`settings.html`, the manifest's options page). The golden pages that used those controls
  now open the settings page or the title's options first; what they assert is unchanged.
* **Update**: the family's brand guide. The manifest's description and the store summary end on
  "Nothing leaves your browser."; "Trending now — block?" is "Trending now"; the icon is the
  family's rounded ink square with a white shield, its clear line and its amber blur; the store
  images add a fifth screenshot, the privacy page. The 50-second trailer was not re-rendered and
  still shows the old icon and closing line.

## 2026-10-23
* **Fix**: a race in the golden pages' daily-download helper. Right after launch, the service
  worker could be evaluated before its global scope was ready, so the wait loop, which ran inside
  the worker, failed with "setTimeout is not defined". This failed UI-10 once in the gate and 3
  times in 36 runs under load. Each readiness check is now one short evaluation, retried from
  the test, and it fails loudly if the worker never installs. The same runs then passed 80 of 80.
  The promo trailer's script had the same loop and gets the same fix. Its comment no longer
  claims byte-identical output: a re-run shows the same frames, but 171 of 1,500 differ by
  invisible rounding.
* **Update**: the Chrome Web Store listing's address, from the owner:
  https://chromewebstore.google.com/detail/plot-armor/lgadnhmifdlafjompobnbaoogfjcjnej (item
  `lgadnhmifdlafjompobnbaoogfjcjnej`, published and public). The README and the site's front page
  link to it, without the campaign parameters of the link the owner pasted.
* **Fix**: GitHub Actions ran no job from 2026-10-22 16:17 UTC until the owner fixed the account's
  billing on 2026-10-23. Every check failed in about two seconds with no runner assigned, and the
  Trending run of 2026-10-22 failed the same way, so the published daily file stayed at
  2026-10-20. Once billing was fixed, the promo trailer's checks were re-run and passed, and a
  manual Trending run (the owner's "run it") published the file of 2026-10-22.

## 2026-10-22
* **Update**: the owner reported that the Chrome Web Store published 0.1.0. Its listing URL is
  still to come from the owner, for the README, the site and the video descriptions.
* **Creation**: a 50-second promo trailer with music, `store/promo-trailer.mp4` (1920x1080), for
  YouTube and social posts. The owner asked for a promo with music that shows off all the
  capabilities and grabs attention in the first five seconds, then for it to be "lighthearted and
  funny ... tongue in cheek and coy". Then the owner gave ten more seconds for slower pacing,
  keeping the hook as it was.
  - **The pacing.** The four-second hook is unchanged. Each feature scene now runs five seconds
    instead of four, and the opening gags and the end get more time. The music drops the kick for
    a beat under a reversed cymbal before three of the cuts, so the long loop breathes. The music
    test's length bound moved from 40 to 50 seconds for the owner's new length.
  - **The hook.** It opens on a spoiler being typed into an invented post. The real extension
    blurs it as the character's name completes, on a hit in the music at three seconds ("Nice try,
    finale_fan."). The script fails if the post blurs any earlier.
  - **The scenes.** "Another spoiler extension???", "Yes. But hear us out.", then one scene per
    feature, each cut on a beat and each with an aside: blocking a show, a forum before and after,
    hover and reveal, the trending list ("No idea what this show is. Apparently someone, somewhere,
    does."), hidden scores, eight more features, the privacy promise and the end card.
  - **How it is drawn.** `scripts/make_promo_trailer.ts` draws it from screenshots of the extension,
    built from this repository with the test signing key, as the golden pages' build is, on
    invented pages (`store/demo-post.html`, `store/demo-page.html`, `store/demo-scores.html`). The
    trending list shows invented shows from a daily file signed with the test key, so the joke is
    about no real show.
  - **The music.** `scripts/promo_music.ts` synthesizes it, so no one's recording or licence is
    involved. Its tests hold the hit on the blur, the drop and the length.
  - **What it claims.** Only what 0.1.0 does: no Firefox, since the addons.mozilla.org upload has
    not happened.

## 2026-10-20
* **Update**: the first release. `v0.1.0` was tagged on the design pass's merge (the owner created
  the tag through the GitHub API, since this session could not push tags); the Release workflow
  drafted the Chrome and Firefox zips, the Chrome zip byte for byte the local build. The owner
  filled the listing, uploaded the promo video to YouTube and submitted the extension to the
  Chrome Web Store, where it is pending review.
* **Creation**: the marquee promo tile (1400x560) and a 19-second promo video for the store
  listing, drawn by `make_store_images.ts`: the video is a timeline of six scenes (the name, the
  same forum before and after Plot Armor, the hover reason, typing "GoT", the other features, and
  "Free. No account. No tracking. No AI."), rendered frame by frame at 30 frames a second and
  encoded with ffmpeg. The listing names them and a support address; it waits for the owner's
  re-approval.
* **Update**: the owner re-approved the listing with the opt-in sync wording ("approved, run it.")
  and had the Trending workflow run early, so the published privacy page carries the current text
  before the store's review.
* **Fix**: the listing's `storage` justification said nothing is synced, which stopped being true
  when opt-in sync shipped; it now says the choices are synced through the browser's own sync only
  if the person turns it on. The icon and privacy-policy rows describe the current state. The
  listing waits for the owner's re-approval.
* **Update**: the design pass before the first release, on the owner's word ("approved, do a
  design pass before tag and release"), who also approved the listing text and the privacy
  wording. One look everywhere: ink navy on warm paper with an amber accent; the icon is a shield
  holding a clear line and a blurred one; the popup, first-run page, privacy page and the hover
  card on pages share it, in light and dark mode; the promo tile and the screenshots are redrawn.
  The hover card keeps its size, which tests measure.
* **Creation**: sync across the person's computers (UI-11), the owner's last pick, off by
  default. A popup switch turns it on; the service worker then mirrors the block list, own terms,
  strict mode, block ends, watched episodes and hidden score teams through the browser's own sync
  storage (Chrome sync or Firefox Sync), with no server of ours. Turning it on merges both sides,
  losing nothing, and only differing values are copied, so nothing loops. Packs, the term set,
  counts and "Not a spoiler" rules stay on the device. The privacy page and the popup say so.
* **Update**: the store images, the owner's pick. The popup screenshot is now a sharp close-up of
  typing "GoT" and the block it makes (drawn at twice its size and cropped), where it was the whole
  popup shrunk to a strip; a fourth screenshot shows the first-run page. The icons and the promo
  tile stay placeholders for the owner's design pass.
* **Creation**: Firefox for Android, the owner's pick. The Firefox build's manifest declares
  `gecko_android` from 142, the first Android version that reads the data-collection declaration;
  addons-linter 10.14 reports no error, warning or notice on the build. RL-05 gains the
  expectation, with its history entry. The upload ticks both Firefox and Firefox for Android.
* **Creation**: the first-run page (UI-09), the owner's second pick. A fresh install opens
  `welcome.html` once (not an update or a reload): one-tap Block for each title the extension holds,
  a sample blur from a made-up show that reveals on a click, the hover reason and "Not a spoiler"
  explained, where to find the extension on a computer and on Firefox for Android, and the
  privacy page. It loads nothing from the network.

## 2026-10-19
* **Fix**: the popup redrew its blocked list on every storage change, so a "watched up to" number
  being typed vanished whenever the worker wrote its term set or a page counted a blur, and a terms
  list the person had opened closed. It now redraws the list only when something it shows changed
  (UI-10, a regression case). This was GP-11's intermittent failure in CI, reproduced under load
  on main as well (about one run in 24) and gone after the fix (72 of 72).
* **Creation**: the popup's report and pack-request links (PV-04), the first of the owner's picks.
  "Ask for a pack" appears under a title with no pack, and "Something wrong?" offers "A spoiler got
  through" and "Something was blurred by mistake". Each opens a new issue on the public packs
  repository, prefilled with what the person typed or sees in the popup and the version, never a
  page address; nothing is sent until they submit it. The privacy page says so. The golden
  helper that starts a download now waits for the worker's storage API, which a fresh worker can
  lack for a moment (seen once as a GP-11 failure).
* **Update**: the owner lifted the feature freeze and picked from the feature ideas ("Approved,
  go with your recommendations. merege on green and dont ask. just keep building until done"):
  the report and request buttons, the first-run page, the store images, Firefox for Android and
  sync, in that order.
* **Creation**: `docs/guides/feature-ideas.md`, a ranked list of features users may want after the
  first release, on the owner's request, for the owner to review and pick from.
* **Update**: Plot Armor stays free. The owner dropped the paid plan before it was built ("you
  know what lets just make it free"), and `docs/guides/paid-plan.md` is removed. Kept from its
  design: the daily file accepts top-level keys this version does not know (RL-07), so a later
  release can add to the file without cutting installed versions off. Feature freeze until the
  first release ships.
* **Creation**: the paid plan (`docs/guides/paid-plan.md`), on the owner's request for a switch to
  monetize any version, even old ones. Aligned with the owner: extras only, signed licence keys,
  disclosed now. The switch is a signed field of the daily file, the only thing that reaches old
  versions; version 1 must therefore accept daily-file fields it does not know, or every later
  format would cut old versions off. To be built before the release tag.
* **Update**: three cuts to the scanner's cost (PERF-05). A pending part is transparent instead of
  invisible, so showing it restyles one element, not the page; the frame probe of the latency
  eval now counts a transparent ancestor as unreadable too. The automaton is built in typed arrays
  only, with each step inline (identical hits, in the same order). A part that the walk under way
  will still reach is not walked again, so each block is scanned once. PF-01's p95 is 88 to 98 ms
  from 105 to 121 ms; the bar stays the owner's to restate or keep.
* **Update**: TR-02 is met with a film cast source, not a restated bar. Generated packs now also
  read the English Wikipedia article's cast list (`pipeline/wikipedia_cast.ts`): only the role of
  each bulleted "Actor as Character" line, never a description or the prose around it (SEC-03),
  through the same rules, linters and negative corpus as the other sources, credited to Wikipedia
  (CC BY-SA) in the pack and on the privacy page. The frozen sources gained the casts
  (`fetch_pack_sources.ts --add-wikipedia`), and 16 of 20 frozen suggestions now have a pack (8
  before); TR-02 runs in `make gate` with its 80% bar unchanged. A Wikipedia fetch that keeps
  refusing costs only that source (DQ-09).
* **Update**: trending is live. The owner ran the setup script (now `scripts/owner_setup_mac.sh`):
  the signing key (#27, whose committed file needed formatting, and `make_signing_key.ts` now
  writes it as the formatter does), the site's deploy key and Pages, the packs check's read token
  and branch protection. The first Trending run published `daily.json` to `plot-armor-site`, which
  the extension's check accepts with the production key (2026-10-18's ranking, 20 titles, 6 with a
  pack); the packs check passed on its first run.
* **Update**: the owner chose to rename the code repository to `plot-armor` and make it private,
  to keep the option to monetize. The daily file and the privacy page move to a small public
  repository, `plot-armor-site`, whose Pages serve them; the daily workflow pushes there with a
  deploy key instead of deploying Pages itself. The packs repository's check reads the private code
  with a read-only token and runs on `pull_request_target`, since forks get no secrets, checking
  out the pull request only as data. The extension itself stays readable in its store package.
* **Update**: the owner chose the name **Plot Armor** (R-06), from a shortlist checked against
  existing spoiler blockers ("Unspoiled" was out: Unspoiler exists). The manifest, popup, privacy
  page, toolbar messages, listing, store images, zips, Firefox add-on id, signing-key secret
  (`PLOT_ARMOR_SIGNING_KEY`), packs repository (`plot-armor-packs`) and working documents carry it.
  The brief, this log's earlier entries and the approved audit, persona and metric documents keep
  the placeholder where they quote it, as the plan says, so as not to reopen their approval.
* **Creation**: Phase 10's eighth slice, reviewed community packs (R-28), on the owner's choices:
  a public packs repository under CC BY-SA 4.0, reviewed by pull request. Pack quality gains
  `community`; `pipeline/community_packs.ts` checks each file (named after its id, credit present,
  id free, every pack check), the daily build adds the passing packs to the signed file, and the
  popup badges them Community (PK-14, TB-08). Creating the repository was refused to the Claude
  integration (403), so its files wait in `templates/packs-repository/` for the owner.
* **Creation**: the daily run places generated TV packs' terms by Fandom's first-seen episode too
  (PK-13): a second pass asks each pack's wiki about up to 30 strong terms, the answers are frozen
  with the sources (`fandom_first_titles`), and the later of the guest credit and Fandom's episode
  wins. Before, only TVmaze's guest credits placed terms, which never hold the main characters.
* **Creation**: Phase 10's seventh slice, hidden scores (UC10, R-16). A team typed under "Hide
  scores" (`sg.scoreTeams`) becomes a pack whose team matches only in a text that holds a score or
  a result word (`src/matcher/scores.ts`), until "I watched the game" (GP-12, MT-06). It needs no
  data source and no league list.
* **Creation**: first appearances drafted for the four curated TV packs, so episode scoping reaches
  them (PK-12): the later of TVmaze's first guest credit and the episode Fandom names as first
  seen, mapped by title or code to the show's episodes; Heisenberg (an alias that redirects to
  Walter White) and Night King set later by hand; The Sopranos' pilot aliased by title. 79 of 112
  terms placed; the owner reviews before merge. The term-loss submissions and two tests that copy a
  curated pack now drop the first appearances of the terms they remove, so each still fails for
  its own reason; the PK-06 fixture is regenerated for that.
* **Change**: PK-06's fixture of malicious pack submissions is again what its generator writes, and
  a unit test now fails when the two differ. The fixture had been written before Phase 7 added
  terms to four curated packs, so 13 of the 25 term-loss submissions kept fewer terms than
  `scripts/make_malicious_submissions.ts` now keeps; every one is still flagged, and PK-06's counts
  (200 submissions, 200 rejected or flagged, no curated pack flagged) do not change. The script
  exports its builder, and writes the file only when run.
* **Creation**: Phase 10's sixth slice, episode-aware scoping (roadmap step 5). A title can be
  marked watched up to an episode in the popup (`sg.watchedThrough`); the merge leaves out the
  terms first seen by then and keeps unplaced terms and the triggers (`src/storage/episode-scope.ts`,
  GP-11, PK-11). It shows for packs that place names by episode: the generated TV packs do, from
  TVmaze's guest casts; the curated packs do not yet.
* **Creation**: Phase 10's fifth slice, Firefox (roadmap step 4). The build writes a Firefox
  manifest when asked (`scripts/firefox_manifest.ts`): a background script in place of the service
  worker, a Gecko id, no data collected, Firefox 140 at least; nothing else differs (RL-05).
  Playwright's own Firefox cannot load an add-on, so RL-06 drives a real Firefox over WebDriver
  BiDi, which opens an add-on's page only with `--remote-allow-system-access` and in a tab the
  session made; it passed in Firefox 158 and runs in a new CI job. The minimum was 129 until
  addons-linter 10.14 warned that the data-collection declaration needs 140. Publishing waits for
  the owner's addons.mozilla.org account.
* **Change**: the slur filter's list ships only as salted SHA-256 hashes, at the owner's request
  ("so people can't easily see the slurs"). The linters hash each run of up to three words of a
  term and look it up (`src/packs/sha256.ts`, synchronous, checked against Node's); the build writes
  `word-lists/slur-hashes.txt` instead of the plain list, which stays in `packs/` for review and
  the pipeline (RL-04). The owner also gave standing permission to merge an agent's green pull
  request without asking (AGENTS.md).
* **Creation**: Phase 10's fourth slice, packs shared as files (UC9, R-15). The popup exports a
  blocked pack, or the person's own terms under a title, as a pack file, and imports a friend's
  file once it passes the size limit, the schema and the linters (`src/packs/pack-files.ts`,
  TB-07); the word lists ship beside the popup for that. A file naming a pack the person already
  has blocks their copy. The privacy page now lists imported packs and block ends among what is
  kept (PK-09, PK-10).
* **Creation**: Phase 10's third slice, expiring blocks (UC7, R-13). In the popup each blocked
  title can last until removed, until a chosen day ends, or until "I watched it" is answered; the
  ends are kept in `sg.blockExpiry` (`src/storage/block-expiry.ts`), the service worker drops an
  ended block with its strict setting and schedules the next end on a `chrome.alarms` timer, and
  the answer ends a block set to last until watched (UI-07, UI-08).
* **Creation**: Phase 10's second slice, faster trending (the owner asked for "ideally sooner" at
  the persona gate). The daily run moved to 18:17 UTC, after the previous day's pageviews are
  published (DQ-01), and films released in the past week that ten or more Wikipedias cover take
  up to five of the twenty places, ranked by that count, from one Wikidata query (TR-06, DV-05).
  Writing TR-06 found a flaw in the first rule (a release ranked low by pageviews vanished), fixed
  before merge. PF-01 stays at 30 ms, to be measured again on the owner's recorded pages.
* **Creation**: Phase 10's first slice, the scanner redesign, the owner having approved going on
  with PF-01's redesign. Each changed part of the page is walked once and each text read by its
  nearest block or card (DV-15, `src/content/walker.ts`); the page waits hidden whole until the
  term set arrives instead of block by block, and nothing observes it before the first walk. A
  name in one paragraph now blurs that paragraph, not its whole article (GP-10, red on the old
  scanner). p95 went from 186 to 105 ms (PERF-05); the 30 ms bar still waits for the owner.
* **Creation**: Phase 9 of [the plan](/PLAN.md), what the store listing needs from the project: the
  release check (RL-01, the manifest asks for exactly the plan's permissions; RL-02, a reproducible
  package that the check accepts only as the build of its tag; RL-03, the listing justifies every
  permission), the Release workflow, [the listing draft](/listing/store-listing.md), placeholder
  icons and store images, and the privacy policy published with the daily file. Drawing the images
  found two layout bugs, fixed: the hover card clipped its buttons, and the popup's checkboxes
  stretched to the full width. The name, the account, the approvals and the upload are the owner's.
* **Creation**: Phase 8 of [the plan](/PLAN.md), privacy, permissions and performance. A probe
  (`scripts/probes/optional_permission_probe.ts`) showed the evals cannot grant an optional host
  permission, so DV-03's narrow default is reversed by its own terms: `<all_urls>` stays,
  explained in the popup and on a new privacy page (PV-03), with a sites-only mode (UI-06). The
  service worker now registers the content script itself: every site, or the adapter sites only,
  never the allow-listed banks, email and editors (GP-09). The performance eval was built (20
  heavy pages, 20 packs): the scanner added p95 332 ms at first and 186 ms after this phase's
  optimizations, against the brief's 30 ms (PERF-05), so PF-01 goes to the owner with TR-02.
* **Creation**: Phase 7 of [the plan](/PLAN.md), generated packs, hidden lists and the linters. The
  pipeline builds a pack for each trending title without one from structured names only: Fandom's
  most-linked character and place pages, Wikidata's characters and TVmaze's casts, with first
  appearances from TVmaze's guest casts; roles, one-word names and places are kept out of the
  strong terms (DV-12). Packs travel in the signed daily file and the worker keeps a copy of each
  blocked one (DV-13). The popup shows each pack's badge, its terms only after a warning, by first
  appearance, a strict-mode switch (DV-14) and Remove. The linters gained spoiler phrases, slurs
  (a hand-picked subset of LDNOOBW, CC BY 4.0), links and markup, the blast radius on the negative
  corpus and term loss; they catch 200 of 200 malicious submissions, each by the check written for
  its harm. The pack-quality checklists showed four curated packs missing main characters; the
  names were added. Sources for 21 titles were frozen in `evals/fixtures/packs/`: 8 of 20
  trending suggestions get a pack, because new films hold few names in structured data (DQ-09), so
  TR-02 goes to the owner.
* **Creation**: Phase 6 of [the plan](/PLAN.md), trending: the pipeline (`pipeline/`) ranks film and
  TV articles from a week of Wikipedia pageviews by spike over a four-day baseline, halved per day of
  age, doubled for a show TVmaze lists as airing, ties alphabetical, and joins each to a pack by
  Wikidata id (the curated packs now carry theirs, checked against Wikipedia). Its sources were
  fetched live and frozen as `evals/fixtures/trending/` (latest day 2026-10-18; You Can See
  Everything ranks third and meets its pack). The daily file is one signed payload (DV-11), checked
  by the worker against a key compiled into the build; the build without a production key requests
  nothing. The popup offers trending titles that have a pack, one tap each (TR-04). TR-02 moves to
  Phase 7 with generated packs. DQ-01 was measured again: the pageview lag was one day that evening.
  A race in the trending test (the worker's install handler replacing the test's alarm) was found
  and fixed; six gates ran green after.
* **Update**: the owner approved DV-10 in [the architecture](/ARCHITECTURE.md) and re-approved
  [the evals guide](/guides/evals.md) (UI-04, UI-05).
* **Creation**: Phase 5 of [the plan](/PLAN.md), why it blurred and "not a spoiler": the hover card
  names the term and pack in a closed shadow root the page cannot read (UI-04); "Not a spoiler"
  stores a term and a fingerprint of the block's text through the service worker, never an address,
  and the popup lists and deletes the rules (UI-01); the popup adds the person's own terms (UI-05),
  asks "I watched it, was I spoiled?" and shows the protected-watch count (UI-03), and shows the
  week's blurs, reveals and rules, all kept on the device. Measured on the cloud machine: lookup
  1.1 ms, hover 1.1 ms, "Not a spoiler" 3.5 ms (UI-02, under 100 ms). Adding a term from a text
  selection became the popup field, recorded as DV-10 in [the architecture](/ARCHITECTURE.md).
* **Creation**: Phase 4b of [the plan](/PLAN.md), part one, the recording tools: `npm run record`
  opens the pages of `scripts/recording/pages.json` in a visible Chromium with its own profile on the
  owner's Mac and saves each reduced to its structure (every text and non-structural attribute value
  replaced, links and image addresses removed, scripts and styles dropped); `npm run canary`
  classifies each page first (CAPTCHA, block, login wall, expected; ARCH-05) and then counts the
  adapter's cards, exiting 1 only for a broken adapter. The reducer and the classifier were tested
  first; the canary check was written with its tests and shown to catch a wrong verdict. Part two,
  the Instagram probe and the X, Instagram and Google adapters, waits for the owner's recordings.
* **Update**: the owner re-approved [the plan](/PLAN.md) (Google and the canaries in Phase 4b) and
  [the evals guide](/guides/evals.md) (GP-07).
* **Creation**: Phase 4 of [the plan](/PLAN.md), Reddit scrolled: the Reddit adapter (`shreddit-post`,
  with its `post-title` attribute read as text, ARCH-03), 500 posts scrolled with no spoiler readable
  in any frame and no long task over 50 ms (PF-02), the scheduler made testable with a fake clock to
  hold the 8 ms slice, and the negative corpus begun with twelve hand-written innocent pages (NG-01,
  0 of 132 containers blurred). GP-07 was added for the Reddit post. Each new page test was shown to
  fail under a mutation. The Google adapter and the canaries move to Phase 4b with the recordings:
  Google's results were never audited (ARCH-05). A race in the frame-probe tests (reading the record
  before a frame had painted) was fixed by waiting for a painted frame; six gates ran green after.
* **Update**: the owner approved DV-09 in [the architecture](/ARCHITECTURE.md): failing open marks
  the root `sg-off`.
* **Creation**: Phase 3 of [the plan](/PLAN.md), YouTube with zero flash: the YouTube adapter
  (`src/adapters/youtube/selectors.json`), a stylesheet generated from it that hides each card from
  its first style computation until it is scanned, and the outermost card blurred whole. FL-01,
  FL-02 and GP-05 were written first and seen red. The pages are hand-written YouTube-shaped
  stand-ins, since a cloud machine cannot record youtube.com (ARCH-05). A page-world probe reads
  every frame before paint; with the stylesheet removed and the blur delayed it counted 6 readable
  frames, so it sees a flash when there is one. Failing open now marks the root `sg-off`, recorded
  as DV-09 in [the architecture](/ARCHITECTURE.md). Not covered yet: YouTube comment threads (each
  holds a reply box, which the content script never blurs), and a revealed card that YouTube reuses
  for another video stays revealed.
* **Update**: the owner re-approved [the plan](/PLAN.md), confirmed wordfreq as the common-word
  list, and accepted the four pack titles of Phase 2.
* **Creation**: Phase 2 of [the plan](/PLAN.md), the matcher stops over-blocking: weak terms match
  only beside a strong term or trigger of their pack, normalization spells out æ, ø and ß, four
  more curated packs (House of the Dragon, Breaking Bad, The Sopranos, You Can See Everything), and
  the common-word linter of DQ-06 in the build and the tests, with MT-04, MT-05 and PK-01 written
  first and seen red. The linter's list is wordfreq 3.1.1's 10,000 most frequent English words
  (CC BY-SA 4.0, attributed in `packs/common-english-words.txt`), not the audit's
  google-10000-english, whose author advises against commercial use without an LDC licence.
  Multi-word titles made of common words ("Breaking Bad", "You Can See Everything") need context
  by curation; the linter judges single words only, as DQ-06 does.
* **Update**: [the plan](/PLAN.md) says which of its kickoff facts Phase 1 changed (the gate's
  groups, CI's extension job, `EVALS=1`), after the look-ahead before the first pull request.
* **Creation**: the tracer bullet (Phase 1 of [the plan](/PLAN.md)): the Game of Thrones pack, the
  popup, the service worker's merge, the content script's blur and reveal, with the eight core
  cases written first and seen red, then green. The gate gains the `ts` and `golden` groups and CI
  the `extension` job, which uploads the zip. The automaton for the one pack built in 0.744 ms on
  the cloud machine (`tests/unit/matcher.test.ts`), well inside one 8 ms slice, so the
  build-on-each-page decision of [the architecture](/ARCHITECTURE.md) stands.
* **Creation**: the eval suite, 27 cases under `evals/cases/` planned from NS-01 down, with every
  floor of the trace on, and [the guide](/guides/evals.md) to its schema. The eight core cases are
  the tracer bullet's and stay red until Phase 1 builds what they test.
* **Update**: the owner approved [the key metrics](/KEY_METRICS.md) with its recommendations: a local
  "was I spoiled?" check-in and a weekly panel in Phase 5 ([the plan](/PLAN.md)), starting targets
  kept until the corpus is labelled; [the architecture](/ARCHITECTURE.md) gains the metric ids and
  the daily fetch's no-query, no-body check.
* **Creation**: [the key metrics](/KEY_METRICS.md), Gate 4, with one concept per metric under
  `metrics/`. The north star is NS-01, its drivers DR-01 to DR-03 and its guardrails GR-01 to GR-03.
  The owner chose no metric reporting in the first release (DV-06), so every metric is measured in
  the deterministic eval suite, never collected from users. The north star is read as a share of
  corpus pages protected in the first frame. Seven of the brief's targets cannot be measured across
  users, among them activation, trending acceptance, retention, uninstalls and breakage reports;
  each is listed with what stands in, or with nothing. No value is written: no eval exists yet.
* **Update**: [the users](/USERS.md) name each use case's metric by its id, as the key-metrics gate
  asks; this reopens their approval.
* **Update**: the owner approved [the plan](/PLAN.md), [the users](/USERS.md) and
  [the architecture](/ARCHITECTURE.md), taking its recommendations: the five adapter sites at
  install (DV-03), no metric reporting (DV-06), an Instagram probe first (DV-08), three never-cut
  additions, and GitHub Pages for the daily JSON.
* **Creation**: [the architecture](/ARCHITECTURE.md), Gate 3, drafted at the owner's request on
  the approved audit and on the users and amended plan as committed drafts. Blur before paint rests
  on the observer, per container, because YouTube does not reload and its cards arrive after first
  paint; nothing of the block list enters the DOM; downloaded data is signed; allow-rules store no
  domain. Eight deviations are registered, among them a narrow install default in place of
  `<all_urls>` and no reporting in the first release, both for the owner.
* **Update**: [the plan](/PLAN.md) brings the X and Instagram adapters into the first release
  (Phase 4b), since they are two of the personas' first three sites; their pages are recorded on the
  owner's Mac. The open fields of [the users](/USERS.md) carry proposals, at the owner's request.
* **Update**: [the users](/USERS.md) take the owner's answers: instant popup, hover and "Not a
  spoiler"; auto packs by default with a personal opt-out; strict mode for Priya with best-effort
  episode blurring; computer first, phone second; X, Reddit, Instagram, news; 2 to 3 shows and a
  backlog of 1 to 2. [The plan](/PLAN.md) adds faster trending to the roadmap.
* **Creation**: [the users](/USERS.md), the persona gate, drafted after the owner approved the
  audit. It defines the project's own use cases, UC-01 to UC-07, from the brief's first-release use
  cases. Maya and Dev are served; Lena, Priya and Sam mark boundaries. Two anti-personas, from
  SEC-01 and SEC-02, mark the actors the product refuses. The differentiation follows CPT-01, so
  there is no "only one" claim. Fields the brief and audit do not answer are left as questions for
  the owner, not invented.
* **Update**: [the plan](/PLAN.md) takes the owner's answers to the audit: X leaves the first
  release, canaries run on recorded pages, the differentiation drops "only one to expand a title",
  and the common-word linter moves to Phase 2. The owner approved [the audit](/AUDIT.md).
* **Creation**: [the audit](/AUDIT.md), the hard gate before any product code, with its six areas
  under `audit/`, the committed profile script and five probes: the owner approved the plan, and
  the audit had to show what the extension builds on before the personas. Its findings move the
  common-word linter to Phase 2, put the zero-flash guarantee on the observer rather than on
  start-of-page hiding, take the canaries off CI, keep the matched term out of the DOM, and correct
  the brief's claim that no competitor expands a title into terms.
* **Creation**: [the plan](/PLAN.md) and [the deliverables](/DELIVERABLES.md), from the kickoff
  with [the brief](/references/brief.md), after the owner chose: TypeScript checked in this
  project's gate now, esbuild and `tsc`, no deadline, a CI-built zip before any store listing, and
  Instagram after the first release.
* **Update**: [the method](/METHOD.md) says how this project differs from the kit: no model call,
  evals as deterministic TypeScript tests with YAML cases, and TypeScript groups in the gate.
* **Update**: [the brief](/references/brief.md) names the owner's Claude Doc by title only; its
  private link is gone, since the repository is public. A real `copier copy` of ai-kit v0.15.2
  matched the scaffold, and the gate ran green with the secret scan for the first time.
* **Creation**: [the brief](/references/brief.md), copied from the owner's Claude Doc with the
  decisions of 2026-10-18, so that kickoff and every later session work from the repository rather
  than a chat.
* **Creation**: the project, rendered from ai-kit v0.15.2 with GitHub Actions and no Python layer.
