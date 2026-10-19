---
type: Audit Area
title: "Audit, data quality: TVmaze, Wikipedia pageviews, Wikidata and Fandom, profiled"
description: Null rates, duplicates, implausible values, date sanity, publishing lag, coverage and refusals of the four keyless sources the trending pipeline and the generated packs would read, from the committed profile script.
tags: [audit, data-quality, trending, packs]
status: stable
generated: { by: claude-code/claude-opus-5-5, at: 2026-10-19T21:00:00Z }
sources:
  - id: data-profile
    resource: data_profile.py
    title: The profile of the keyless data sources
  - id: brief
    resource: /references/brief.md
    title: "Spoiler Guard: the product brief"
verified:
  - { by: human:nickharder, at: 2026-10-19T13:31:08Z }
approved_sha256: ee85ed5f1d038e9b3d4b671e1e95141157eaef313d9fa71277667a015c02c444
---

# What this area covers

The product has no database; its data is what the daily pipeline reads from four keyless sources to
rank trending titles and build packs.[^brief] The profile is the committed, re-runnable script
[data_profile.py](data_profile.py), run with `python3 -I docs/audit/data_profile.py`.[^data-profile]
It ran three times on 2026-10-19: 03:18:35Z, 03:36:14Z and 03:37:38Z (the run of record, after the
script was changed to read Wikidata's Linked Data pages when its SPARQL endpoint refused). The
schedule numbers are for 2026-10-18 and were the same in all three runs. The common-word list is the
10,000 most frequent English words of `first20hours/google-10000-english`.

# Findings

### [DQ-01] Wikipedia's pageviews are published three to four days late
- **Severity:** high
- **Location:** `https://wikimedia.org/api/rest_v1/metrics/pageviews/top/en.wikipedia/all-access/<yyyy>/<mm>/<dd>`
- **Reproduction:** `python3 -I docs/audit/data_profile.py | jq '.wikipedia_top_pageviews | {published_day, publishing_lag_days}'` prints `"published_day": "2026-10-15"` and `"publishing_lag_days": 4` on 2026-10-19; the days 2026-10-16 to 2026-10-18 answer 404 (`curl -s -A 'shield-guard-audit/0.1 (https://github.com/NickHarder/shield-guard)' -o /dev/null -w '%{http_code}' https://wikimedia.org/api/rest_v1/metrics/pageviews/top/en.wikipedia/all-access/2026/10/16` prints `404`).
- **Impact on the project:** a pageview spike is visible three to four days after it starts. Dev's win condition, "nudged to block it the week it trends", is met only for a film whose interest lasts past its opening days; a film that trends over a weekend is suggested midweek, when reviews are already out. The ranking formula's "recency decay" is measured from a day that is already old.
- **Mitigation:** the personas and key metrics state the lag; TV titles also rank from TVmaze's same-day schedule; films may use a release-date source when one is found that is keyless. Trending acceptance is measured knowing that a suggestion arrives late.
- **Measured again, 2026-10-19 16:50 UTC:** the day 2026-10-18 answered 200, so by that evening the lag was one day, not four; the audit's run at about 03:00 UTC saw the 16th to the 18th answer 404. The pipeline uses the latest published day, so a run late in the UTC day suggests titles one day old (`pipeline/sources.ts`; `evals/fixtures/trending/raw-sources.json`, latest day 2026-10-18).
- **Answered in Phase 10:** the daily run moved to 18:17 UTC, after the previous day's pageviews appear, and films released in the past week that Wikipedias in at least ten languages cover take up to five of the twenty places (TR-06), from one Wikidata query with no lag. On the frozen 2026-10-18 sources, 19 films were dated in the week; Fjord (28 Wikipedias), La bola negra (21), Fatherland and Teenage Sex and Death at Camp Miasma (18) joined the list before their pageviews, and Whalefall moved from the pageview places to the releases.

### [DQ-02] A quarter of the top-pageview titles are film or television, and three of the top ten are not articles
- **Severity:** medium
- **Location:** the top-1,000 list for 2026-10-15, classified on Wikidata by `instance of`
- **Reproduction:** `python3 -I docs/audit/data_profile.py | jq '.wikipedia_top_pageviews'`. Output: 1,000 ranked titles, no duplicates, 14 that are not articles, 3 of them in the top ten (`Main_Page`, `Special:Search`, `Wikipedia:Featured_pictures`). Of the top 200 articles, Wikidata classified 100 in two runs, and refused the rest (DQ-03): 28 film or TV of 100 at 03:18:35Z, 25 of 100 at 03:36:14Z. "You_Can_See_Everything", the brief's own example, is among them.
- **Impact on the project:** the list is mostly not film or TV, so the filter decides the result, and it depends on a Wikidata query per batch that this machine was refused. A filter by title text alone ("(film)", "(TV series)") would miss titles such as `MobLand`, `Slow_Horses` and `Avengers:_Doomsday`, all classified film or TV.
- **Mitigation:** the pipeline drops non-article namespaces first, classifies by Wikidata id with results cached by id (a title's class rarely changes), and keeps the brief's neutral genre tag only when one is known.

### [DQ-03] Wikidata's query service refused most queries from this machine, for 1,000 seconds at a time
- **Severity:** high
- **Location:** `https://query.wikidata.org/sparql` and `https://www.wikidata.org/w/api.php`
- **Reproduction:** `python3 -I docs/audit/data_profile.py | jq '.request_failures'`. Output: SPARQL refused 4 of 7 queries at 03:18:35Z, 4 of 7 at 03:36:14Z and 5 of 5 at 03:37:38Z, each with HTTP 429, and `retry_after` "1000" on all but one ("120"). The action API refused the first request of the session: `curl -s -A 'shield-guard-audit/0.1 (https://github.com/NickHarder/shield-guard)' 'https://www.wikidata.org/w/api.php?action=wbgetentities&ids=Q23572&props=labels&format=json'` printed "You are making too many requests to the API". The Linked Data pages (`/wiki/Special:EntityData/<id>.json`) served all 84 requests of the run of record.
- **Impact on the project:** a daily job on shared cloud addresses, as GitHub's runners are, may get no classification and no generated pack on a given day, through no fault of its own. Refusals were intermittent and did not track query cost: the two cheapest queries were refused while heavier ones passed.
- **Mitigation:** the pipeline reads entities from the Linked Data pages, caches every entity by id, classifies only titles not seen before, honours `Retry-After`, and publishes the previous day's file when a source refuses. Phase 6's first live run records whether the runners are refused too.

### [DQ-04] TVmaze's schedule is clean on keys and dates, but genres and episode names are often empty or placeholders
- **Severity:** medium
- **Location:** `https://api.tvmaze.com/schedule?country=US&date=2026-10-18` and `https://api.tvmaze.com/schedule/web?date=2026-10-18`
- **Reproduction:** `python3 -I docs/audit/data_profile.py | jq '.tvmaze_schedules'`. Output, broadcast then web: 53 and 72 episodes; 0 duplicate episode ids; 0 airdates other than the requested day; 0 shows premiering after their own airdate; genres missing on 56.6% and 23.6%; episode names that are placeholders ("Episode 3") on 18.9% and 48.6%; runtime missing on 5.7% and 51.4%; language missing on 1.9% and 19.4%.
- **Impact on the project:** ids and dates can be trusted as keys, so the ranking can join on them. The "neutral genre tag" the brief wants on each trending title is missing for half the broadcast schedule, and episode titles, one of the brief's pack inputs, are placeholders for half of the web schedule.
- **Mitigation:** the trending list shows a genre only when TVmaze or Wikidata has one, and the type ("Scripted", "Reality") otherwise; the pack builder drops placeholder episode names by pattern.

### [DQ-05] TVmaze has no films, and a film's name can find a different show
- **Severity:** high
- **Location:** `https://api.tvmaze.com/search/shows?q=...`
- **Reproduction:** `python3 -I docs/audit/data_profile.py | jq '.tvmaze_film_coverage'`. Output: "You Can See Everything" returns 0 results; "Oppenheimer" returns one, a "Scripted" series that premiered on 1980-10-29. Wikidata has the brief's example as `Q141336617`, a film (03:36:14Z run).
- **Impact on the project:** everything Dev needs (trending films and their packs) must come from Wikipedia and Wikidata; TVmaze serves Maya's shows only. Resolving a trending title by name against TVmaze would attach a 1980 series' cast to the film.
- **Mitigation:** the pipeline identifies every title by its Wikidata id and reaches TVmaze only through the TVmaze id on the Wikidata item, or by a match on name and premiere year; films get packs from Wikidata cast and characters only.

### [DQ-06] Character names are full of common words, so a name's single words cannot be strong terms
- **Severity:** high
- **Location:** Game of Thrones on TVmaze (`singlesearch` with cast) and on Wikidata (`Q23572`, its `P674` characters)
- **Reproduction:** `python3 -I docs/audit/data_profile.py | jq '.tvmaze_game_of_thrones.character_name_tokens_in_common_words, .wikidata_game_of_thrones.character_label_tokens_in_common_words'`. Output: 15 of the 71 words in TVmaze's 42 character names are among the 10,000 most common English words (`commander`, `grey`, `high`, `jon`, `king`, `lady`, `lord`, `of`, `prince`, `queen`, `robert`, `sand`, `ser`, `snow`, `worm`); 12 of the 122 words in Wikidata's 83 character labels are (`grey`, `high`, `jon`, `of`, `reed`, `robert`, `sand`, `snow`, `the`, `walker`, `white`, `worm`). No full character label is itself one common word.
- **Impact on the project:** a pack that blurs on "Snow", "Grey Worm" split into words, or "Walker" would blur weather reports, paint colours and half the web: the over-blocking the brief names as a known failure. The full names are safe; their parts are not.
- **Mitigation:** a strong term is a full name or a word outside the common list; a common single word is weak at most; the common-word linter checks every pack, curated ones included, from Phase 2, when the five curated packs are written, not from Phase 7.

### [DQ-07] Wikidata holds enough for a first pack: the alias "GOT", 133 cast members and 83 characters, all labelled in English
- **Severity:** info
- **Location:** `https://www.wikidata.org/wiki/Special:EntityData/Q23572.json` and each character's page
- **Reproduction:** `python3 -I docs/audit/data_profile.py | jq '.wikidata_game_of_thrones'`. Output (03:37:38Z): label "Game of Thrones", aliases `["GOT"]`, 133 cast statements (133 distinct), 83 character statements (83 distinct), English label missing on 0.0 of them, 0 duplicate labels. TVmaze, by comparison, lists 42 cast entries and 73 episodes for the same show.
- **Impact on the project:** layer A of the brief (structured data) gives about 83 character names and 133 actor names for a major show, inside the brief's 150 to 300 terms once places and Fandom's ranking are added, and the alias that UC1 resolves ("GoT") is already on the item. The figure is for one of the best-documented shows; a new show will have far fewer.
- **Mitigation:** the pack quality eval measures a generated pack per title, and the quality badge ("auto") says when a pack is thin.

### [DQ-08] Fandom's character category is large and partly split by episode
- **Severity:** low
- **Location:** `https://gameofthrones.fandom.com/api.php`, `Category:Individuals appearing in Game of Thrones`
- **Reproduction:** `python3 -I docs/audit/data_profile.py | jq '.fandom_game_of_thrones'`. Output: 5,602 articles; the category returns 500 members on its first page and has more (594 in the wiki's category list); 8.2% of the first page are titles with a parenthesis, such as "Aggo (The North Remembers)" and "Baratheon soldier (Mother's Mercy)"; licence CC-BY-SA.
- **Impact on the project:** layer B can reach the brief's cap of 300 terms for a major show, but some of its titles name an extra by the episode they appear in, which would add episode titles and generic roles ("Baratheon soldier") as terms.
- **Mitigation:** the pack builder pages through the whole category, strips parentheses, drops generic roles through the common-word linter, and ranks by inbound links as the brief says.

### [DQ-09] New films hold too few character names in the keyless structured sources for a pack
- **Severity:** high
- **Location:** Wikidata's query service (characters through P674, P1441 and the P453 roles of P161), TVmaze (`/shows/{id}/cast`, `/episodes/{id}/guestcast`, through Wikidata's P8600) and Fandom (`api.php` most-linked pages, through Wikidata's P4073), for the trending titles frozen in `evals/fixtures/trending/`
- **Reproduction:** `node scripts/fetch_pack_sources.ts` froze the sources into `evals/fixtures/packs/` on 2026-10-19 (17:20 to 17:33Z); `node pipeline/run.ts --from evals/fixtures/trending/raw-sources.json --packs-from evals/fixtures/packs` prints "7 packs generated; 8 of 20 trending titles have a pack". Of the 19 titles without a curated pack, the 4 TV shows all reach a pack from TVmaze's casts (Slow Horses 113 strong terms, East of Eden 41, Below 39, Carrie 29) and 3 of 15 films from Wikidata (Spider-Man: Brand New Day 11, Backrooms 8, Street Fighter 6); 10 films have no character in Wikidata and 2 have three; none of the 19 has a Fandom wiki on Wikidata. Wikipedia's page HTML, where cast lists live, answered 429 to this cloud machine, and its cast lists are prose, not structured data.
- **Impact on the project:** TR-02's bar (80% of suggestions with a pack) cannot be met from structured data while the list is mostly new films; the generated packs reach every trending show and a fifth of the films. The checklist titles do well: the Game of Thrones pack covers 80% of its checklist and Breaking Bad's 100% (PK-05).
- **Mitigation:** trending offers only titles with a pack, so a tap always blocks names, not a title alone; TR-02 moves to Phase 10 for the owner to decide between a film cast source and a restated bar.
- **Update (Phase 10):** a film cast source, keyless: the English Wikipedia article's cast list, read from its wikitext (`index.php?action=raw`, which answers this cloud machine where the page HTML answered 429). `pipeline/wikipedia_cast.ts` keeps only the role of each bulleted "Actor as Character" line of the cast section, never the description after it or the prose around the list (SEC-03); the names then pass the same rules, linters and negative corpus as every other source, and the pack credits Wikipedia (CC BY-SA). `node scripts/fetch_pack_sources.ts --add-wikipedia` added the casts to the frozen sources, and the same pipeline command now prints "15 packs generated; 16 of 20 trending titles have a pack" (80%, TR-02's bar). The four titles still without one list their characters by first name only (Love of Your Life, Buddy, Resident Evil, Ramayana: Part 1), which stay weak terms.

[^data-profile]: The profile of the keyless data sources
[^brief]: "Spoiler Guard: the product brief"
