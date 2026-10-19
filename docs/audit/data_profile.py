"""Audit profile of the keyless data sources Spoiler Guard would build on.

Audit tooling, not product code. It reads TVmaze, the Wikimedia pageviews API, Wikidata (its SPARQL
endpoint and its Linked Data pages), Fandom's MediaWiki API and a public list of the 10,000 most
common English words, and prints one JSON report: null rates, duplicates, implausible values, date
sanity and the publishing lag of each source, as the data-quality area of docs/AUDIT.md needs them.

Run it from the repository's root with the standard library only:

    python3 -I docs/audit/data_profile.py > profile.json

The sources change daily, so the report records when it was run. A source that refuses a request
(429, 403) is recorded in `request_failures`, which is itself a finding, rather than retried past
the limits Wikimedia publishes.
"""

from __future__ import annotations

import datetime
import json
import re
import time
import urllib.error
import urllib.parse
import urllib.request
from collections import Counter
from typing import Any

# Wikimedia's User-Agent policy asks for a name and a contact URL; the others accept it too.
AUDIT_USER_AGENT: str = "shield-guard-audit/0.1 (https://github.com/NickHarder/shield-guard) python-urllib"
REQUEST_TIMEOUT_SECONDS: float = 30.0
MAXIMUM_RETRY_AFTER_SECONDS: float = 20.0
GAME_OF_THRONES_WIKIDATA_ID: str = "Q23572"
COMMON_WORDS_URL: str = (
    "https://raw.githubusercontent.com/first20hours/google-10000-english/master/google-10000-english.txt"
)
# Classes whose instances count as film or television when the pageviews list is filtered.
FILM_CLASS_ID: str = "Q11424"
TELEVISION_PROGRAM_CLASS_ID: str = "Q15416"
TELEVISION_SERIES_CLASS_ID: str = "Q5398426"
TELEVISION_SEASON_CLASS_ID: str = "Q3464665"
TELEVISION_EPISODE_CLASS_ID: str = "Q21191270"
PAGEVIEW_TITLES_CLASSIFIED: int = 200
SECONDS_BETWEEN_SPARQL_BATCHES: float = 5.0
SECONDS_BETWEEN_ENTITY_REQUESTS: float = 0.5
# MediaWiki leaves these characters as they are when it writes a page's URL (wfUrlencode).
MEDIAWIKI_UNENCODED_CHARACTERS: str = ";@$!*(),/~:"
PLACEHOLDER_EPISODE_NAME: re.Pattern[str] = re.compile(r"^(episode|chapter|part)\s*\d+$", re.IGNORECASE)
HTML_TAG: re.Pattern[str] = re.compile(r"<[a-z/][^>]*>", re.IGNORECASE)

request_failures: list[dict[str, Any]] = []


def fetch_json(request_url: str) -> Any | None:
    """Return the decoded JSON at the URL, or None after recording why the source refused it.

    One retry is made on a 429 when the source's Retry-After is short; a longer wait is recorded
    instead of honoured, because the report is about whether the source serves us at all.
    """
    for attempt_number in (1, 2):
        http_request = urllib.request.Request(
            request_url, headers={"User-Agent": AUDIT_USER_AGENT, "Accept": "application/json"}
        )
        try:
            with urllib.request.urlopen(http_request, timeout=REQUEST_TIMEOUT_SECONDS) as http_response:
                response_body: bytes = http_response.read()
                return json.loads(response_body.decode("utf-8"))
        except urllib.error.HTTPError as http_error:
            retry_after_header: str | None = http_error.headers.get("Retry-After")
            retry_after_seconds: float = float(retry_after_header) if (retry_after_header or "").isdigit() else 5.0
            should_retry: bool = (
                http_error.code == 429 and attempt_number == 1 and retry_after_seconds <= MAXIMUM_RETRY_AFTER_SECONDS
            )
            if should_retry:
                time.sleep(retry_after_seconds)
                continue
            request_failures.append(
                {"url": request_url[:200], "status": http_error.code, "retry_after": retry_after_header}
            )
            return None
        except (urllib.error.URLError, TimeoutError, json.JSONDecodeError) as transport_error:
            request_failures.append({"url": request_url[:200], "status": None, "error": str(transport_error)[:200]})
            return None
    return None


def fetch_text(request_url: str) -> str | None:
    """Return the text at the URL, or None after recording the failure."""
    http_request = urllib.request.Request(request_url, headers={"User-Agent": AUDIT_USER_AGENT})
    try:
        with urllib.request.urlopen(http_request, timeout=REQUEST_TIMEOUT_SECONDS) as http_response:
            return http_response.read().decode("utf-8")
    except (urllib.error.URLError, TimeoutError) as transport_error:
        request_failures.append({"url": request_url[:200], "status": None, "error": str(transport_error)[:200]})
        return None


def share(part_count: int, whole_count: int) -> float | None:
    """Return part over whole rounded to three places, or None when there is no whole."""
    return round(part_count / whole_count, 3) if whole_count > 0 else None


def run_sparql(sparql_query: str) -> list[dict[str, Any]]:
    """Run a query on Wikidata's SPARQL endpoint and return its result rows, empty on refusal."""
    query_url: str = "https://query.wikidata.org/sparql?" + urllib.parse.urlencode(
        {"query": sparql_query, "format": "json"}
    )
    sparql_response: Any | None = fetch_json(query_url)
    if sparql_response is None:
        return []
    result_rows: list[dict[str, Any]] = sparql_response["results"]["bindings"]
    return result_rows


def profile_tvmaze_schedule(schedule_label: str, schedule_url: str, requested_date: str) -> dict[str, Any]:
    """Profile one day of TVmaze's schedule: volume, duplicates, null rates and date sanity."""
    schedule_items: Any | None = fetch_json(schedule_url)
    if not isinstance(schedule_items, list):
        return {"schedule": schedule_label, "url": schedule_url, "refused": True}
    episode_ids: list[int] = [schedule_item["id"] for schedule_item in schedule_items]
    shows: list[dict[str, Any]] = [
        schedule_item.get("show") or schedule_item.get("_embedded", {}).get("show") or {}
        for schedule_item in schedule_items
    ]
    distinct_show_ids: set[int] = {show["id"] for show in shows if "id" in show}
    episode_count: int = len(schedule_items)
    return {
        "schedule": schedule_label,
        "url": schedule_url,
        "episode_count": episode_count,
        "distinct_show_count": len(distinct_show_ids),
        "duplicate_episode_id_count": episode_count - len(set(episode_ids)),
        "episodes_per_show_maximum": max(Counter(show.get("id") for show in shows).values(), default=0),
        "null_rate_episode_name": share(
            sum(1 for schedule_item in schedule_items if not schedule_item.get("name")), episode_count
        ),
        "placeholder_episode_name_rate": share(
            sum(
                1
                for schedule_item in schedule_items
                if PLACEHOLDER_EPISODE_NAME.match((schedule_item.get("name") or "").strip())
            ),
            episode_count,
        ),
        "null_rate_show_genres": share(sum(1 for show in shows if not show.get("genres")), episode_count),
        "null_rate_show_type": share(sum(1 for show in shows if not show.get("type")), episode_count),
        "null_rate_show_language": share(sum(1 for show in shows if not show.get("language")), episode_count),
        "null_rate_network_and_web_channel": share(
            sum(1 for show in shows if not show.get("network") and not show.get("webChannel")), episode_count
        ),
        "null_rate_episode_runtime": share(
            sum(1 for schedule_item in schedule_items if not schedule_item.get("runtime")), episode_count
        ),
        "html_in_episode_summary_rate": share(
            sum(1 for schedule_item in schedule_items if HTML_TAG.search(schedule_item.get("summary") or "")),
            episode_count,
        ),
        "html_in_show_summary_rate": share(
            sum(1 for show in shows if HTML_TAG.search(show.get("summary") or "")), episode_count
        ),
        "airdate_not_requested_date_count": sum(
            1 for schedule_item in schedule_items if schedule_item.get("airdate") != requested_date
        ),
        "show_premiered_after_airdate_count": sum(
            1
            for schedule_item, show in zip(schedule_items, shows)
            if show.get("premiered") and schedule_item.get("airdate") and show["premiered"] > schedule_item["airdate"]
        ),
        "show_type_counts": dict(Counter(show.get("type") for show in shows).most_common(8)),
    }


def profile_tvmaze_title(search_text: str, common_words: set[str]) -> dict[str, Any]:
    """Profile what TVmaze holds for one title: cast, characters, episode names, common-word collisions."""
    title_url: str = "https://api.tvmaze.com/singlesearch/shows?" + urllib.parse.urlencode(
        [("q", search_text), ("embed[]", "cast"), ("embed[]", "episodes")]
    )
    title_record: Any | None = fetch_json(title_url)
    if not isinstance(title_record, dict):
        return {"search_text": search_text, "found": False}
    cast_entries: list[dict[str, Any]] = title_record.get("_embedded", {}).get("cast", [])
    episode_entries: list[dict[str, Any]] = title_record.get("_embedded", {}).get("episodes", [])
    character_names: list[str] = [cast_entry["character"]["name"] for cast_entry in cast_entries]
    episode_names: list[str] = [episode_entry.get("name") or "" for episode_entry in episode_entries]
    character_name_tokens: list[str] = sorted(
        {token for character_name in character_names for token in re.findall(r"[a-z']+", character_name.lower())}
    )
    common_character_tokens: list[str] = [token for token in character_name_tokens if token in common_words]
    common_episode_names: list[str] = [
        episode_name for episode_name in episode_names if episode_name.lower() in common_words
    ]
    return {
        "search_text": search_text,
        "found": True,
        "name": title_record.get("name"),
        "type": title_record.get("type"),
        "cast_count": len(cast_entries),
        "distinct_character_name_count": len(set(character_names)),
        "episode_count": len(episode_entries),
        "duplicate_episode_name_count": len(episode_names) - len(set(episode_names)),
        "null_rate_episode_name": share(sum(1 for episode_name in episode_names if not episode_name), len(episode_names)),
        "character_name_token_count": len(character_name_tokens),
        "character_name_tokens_in_common_words": common_character_tokens,
        "episode_names_that_are_one_common_word": common_episode_names,
        "html_in_summary": bool(HTML_TAG.search(title_record.get("summary") or "")),
    }


def profile_tvmaze_search(search_text: str) -> dict[str, Any]:
    """Return what TVmaze's show search finds for a title, to show which titles it does not cover."""
    search_url: str = "https://api.tvmaze.com/search/shows?" + urllib.parse.urlencode({"q": search_text})
    search_results: Any | None = fetch_json(search_url)
    if not isinstance(search_results, list):
        return {"search_text": search_text, "refused": True}
    return {
        "search_text": search_text,
        "result_count": len(search_results),
        "results": [
            {"name": search_result["show"].get("name"), "type": search_result["show"].get("type"),
             "premiered": search_result["show"].get("premiered")}
            for search_result in search_results[:5]
        ],
    }


def latest_pageviews_day(today: datetime.date) -> tuple[datetime.date | None, Any | None]:
    """Walk back from yesterday to the newest day the pageviews API has published."""
    for days_back in range(1, 8):
        candidate_day: datetime.date = today - datetime.timedelta(days=days_back)
        candidate_url: str = (
            "https://wikimedia.org/api/rest_v1/metrics/pageviews/top/en.wikipedia/all-access/"
            f"{candidate_day:%Y/%m/%d}"
        )
        failures_before: int = len(request_failures)
        pageviews_response: Any | None = fetch_json(candidate_url)
        if pageviews_response is not None:
            return candidate_day, pageviews_response
        # A 404 for a day not yet published is the expected answer, not a failure of the source.
        if len(request_failures) > failures_before and request_failures[-1].get("status") == 404:
            request_failures.pop()
    return None, None


def classify_titles_on_wikidata(article_titles: list[str]) -> dict[str, str]:
    """Map each English Wikipedia title to film, television, other, no Wikidata item, or refused."""
    classification_by_title: dict[str, str] = {article_title: "no-item" for article_title in article_titles}
    for batch_start in range(0, len(article_titles), 50):
        title_batch: list[str] = article_titles[batch_start : batch_start + 50]
        article_values: str = " ".join(
            "<https://en.wikipedia.org/wiki/" + urllib.parse.quote(article_title, safe=MEDIAWIKI_UNENCODED_CHARACTERS) + ">"
            for article_title in title_batch
        )
        classification_query: str = f"""
SELECT ?article ?isFilm ?isTelevision WHERE {{
  VALUES ?article {{ {article_values} }}
  ?article schema:about ?item ; schema:isPartOf <https://en.wikipedia.org/> .
  BIND(IF(EXISTS {{ ?item wdt:P31/wdt:P279* wd:{FILM_CLASS_ID} }}, 1, 0) AS ?isFilm)
  BIND(IF(EXISTS {{ ?item wdt:P31/wdt:P279* wd:{TELEVISION_PROGRAM_CLASS_ID} }}
       || EXISTS {{ ?item wdt:P31 wd:{TELEVISION_SERIES_CLASS_ID} }}
       || EXISTS {{ ?item wdt:P31 wd:{TELEVISION_SEASON_CLASS_ID} }}
       || EXISTS {{ ?item wdt:P31 wd:{TELEVISION_EPISODE_CLASS_ID} }}, 1, 0) AS ?isTelevision)
}}"""
        failures_before_batch: int = len(request_failures)
        batch_rows: list[dict[str, Any]] = run_sparql(classification_query)
        if len(request_failures) > failures_before_batch:
            # A refused batch says nothing about the titles in it: label them so, not "no-item".
            for refused_title in title_batch:
                classification_by_title[refused_title] = "refused"
        for result_row in batch_rows:
            article_url: str = result_row["article"]["value"]
            article_title: str = urllib.parse.unquote(article_url.rsplit("/wiki/", 1)[1])
            if article_title not in classification_by_title:
                continue
            is_film: bool = result_row["isFilm"]["value"] == "1"
            is_television: bool = result_row["isTelevision"]["value"] == "1"
            classification_by_title[article_title] = (
                "film" if is_film else "television" if is_television else "other"
            )
        time.sleep(SECONDS_BETWEEN_SPARQL_BATCHES)
    return classification_by_title


def profile_wikipedia_pageviews(today: datetime.date) -> dict[str, Any]:
    """Profile the daily top-pageviews list: publishing lag, noise, and how much of it is film or TV."""
    published_day, pageviews_response = latest_pageviews_day(today)
    if published_day is None or pageviews_response is None:
        return {"refused_or_unpublished_for_seven_days": True}
    ranked_articles: list[dict[str, Any]] = pageviews_response["items"][0]["articles"]
    article_titles: list[str] = [ranked_article["article"] for ranked_article in ranked_articles]
    non_article_titles: list[str] = [
        article_title
        for article_title in article_titles
        if article_title == "Main_Page" or re.match(r"^(Special|Wikipedia|Portal|File|Help|Talk|User|Category|Template):", article_title)
    ]
    classified_titles: list[str] = [
        article_title for article_title in article_titles if article_title not in non_article_titles
    ][:PAGEVIEW_TITLES_CLASSIFIED]
    classification_by_title: dict[str, str] = classify_titles_on_wikidata(classified_titles)
    classification_counts: Counter[str] = Counter(classification_by_title.values())
    return {
        "published_day": published_day.isoformat(),
        "publishing_lag_days": (today - published_day).days,
        "ranked_article_count": len(ranked_articles),
        "duplicate_title_count": len(article_titles) - len(set(article_titles)),
        "non_article_title_count": len(non_article_titles),
        "non_article_titles_in_top_ten": [article_title for article_title in article_titles[:10] if article_title in non_article_titles],
        "classified_title_count": len(classified_titles),
        "classification_counts": dict(classification_counts),
        "film_or_television_share_of_answered": share(
            classification_counts["film"] + classification_counts["television"],
            len(classified_titles) - classification_counts["refused"],
        ),
        "film_or_television_titles": [
            article_title for article_title in classified_titles if classification_by_title[article_title] in ("film", "television")
        ][:25],
    }


def fetch_wikidata_entity(entity_id: str) -> dict[str, Any] | None:
    """Return one Wikidata entity from its Linked Data page, which served this audit when SPARQL refused."""
    entity_url: str = f"https://www.wikidata.org/wiki/Special:EntityData/{entity_id}.json"
    entity_response: Any | None = fetch_json(entity_url)
    if not isinstance(entity_response, dict):
        return None
    entities: dict[str, Any] = entity_response.get("entities", {})
    # A redirected id comes back under its new id: take the only entity there is.
    entity_record: dict[str, Any] | None = next(iter(entities.values()), None)
    return entity_record


def claim_target_ids(entity_record: dict[str, Any], property_id: str) -> list[str]:
    """Return the item ids a property's statements point to, in statement order."""
    target_ids: list[str] = []
    for claim in entity_record.get("claims", {}).get(property_id, []):
        data_value: dict[str, Any] = claim.get("mainsnak", {}).get("datavalue", {}).get("value", {})
        if isinstance(data_value, dict) and "id" in data_value:
            target_ids.append(data_value["id"])
    return target_ids


def profile_wikidata_title(item_id: str, common_words: set[str]) -> dict[str, Any]:
    """Profile what Wikidata holds for one title: aliases, cast, characters, missing English labels.

    The title and each of its characters are read from their Linked Data pages, one at a time, well
    under the 200 requests a minute Wikimedia allows a client with a compliant User-Agent.
    """
    title_record: dict[str, Any] | None = fetch_wikidata_entity(item_id)
    if title_record is None:
        return {"item_id": item_id, "refused": True}
    aliases: list[str] = [alias["value"] for alias in title_record.get("aliases", {}).get("en", [])]
    cast_ids: list[str] = claim_target_ids(title_record, "P161")
    character_ids: list[str] = claim_target_ids(title_record, "P674")
    character_labels: list[str | None] = []
    for character_id in character_ids:
        character_record: dict[str, Any] | None = fetch_wikidata_entity(character_id)
        english_label: str | None = (
            None if character_record is None else character_record.get("labels", {}).get("en", {}).get("value")
        )
        character_labels.append(english_label)
        time.sleep(SECONDS_BETWEEN_ENTITY_REQUESTS)
    present_labels: list[str] = [label for label in character_labels if label is not None]
    label_tokens: set[str] = {token for label in present_labels for token in re.findall(r"[a-z']+", label.lower())}
    return {
        "item_id": item_id,
        "english_label": title_record.get("labels", {}).get("en", {}).get("value"),
        "english_aliases": aliases,
        "has_alias_got": any(alias.lower() == "got" for alias in aliases),
        "cast_statement_count": len(cast_ids),
        "distinct_cast_member_count": len(set(cast_ids)),
        "character_statement_count": len(character_ids),
        "distinct_character_count": len(set(character_ids)),
        "null_rate_character_english_label": share(len(character_labels) - len(present_labels), len(character_labels)),
        "duplicate_character_label_count": len(present_labels) - len(set(present_labels)),
        "character_labels_that_are_one_common_word": sorted(
            {label for label in present_labels if label.lower() in common_words}
        ),
        "character_label_token_count": len(label_tokens),
        "character_label_tokens_in_common_words": sorted(token for token in label_tokens if token in common_words),
        "character_label_examples": present_labels[:8],
    }


def profile_wikidata_search(search_text: str) -> dict[str, Any]:
    """Return the Wikidata items whose English label is the search text, with their classes."""
    search_rows: list[dict[str, Any]] = run_sparql(
        f"""SELECT ?item ?classLabel WHERE {{
  ?item rdfs:label "{search_text}"@en .
  OPTIONAL {{ ?item wdt:P31 ?class . ?class rdfs:label ?classLabel . FILTER(LANG(?classLabel) = "en") }}
}} LIMIT 20"""
    )
    return {
        "search_text": search_text,
        "items": sorted({row["item"]["value"].rsplit("/", 1)[1] + " " + row.get("classLabel", {}).get("value", "?") for row in search_rows}),
    }


def profile_fandom_wiki(wiki_host: str, category_title: str) -> dict[str, Any]:
    """Profile a Fandom wiki through its MediaWiki API: size, licence, and one category's naming noise."""
    siteinfo_url: str = f"https://{wiki_host}/api.php?" + urllib.parse.urlencode(
        {"action": "query", "meta": "siteinfo", "siprop": "statistics|rightsinfo", "format": "json"}
    )
    siteinfo_response: Any | None = fetch_json(siteinfo_url)
    category_url: str = f"https://{wiki_host}/api.php?" + urllib.parse.urlencode(
        {"action": "query", "list": "categorymembers", "cmtitle": category_title, "cmlimit": "500",
         "cmnamespace": "0", "format": "json"}
    )
    category_response: Any | None = fetch_json(category_url)
    if siteinfo_response is None or category_response is None:
        return {"wiki_host": wiki_host, "refused": True}
    member_titles: list[str] = [member["title"] for member in category_response["query"]["categorymembers"]]
    return {
        "wiki_host": wiki_host,
        "article_count": siteinfo_response["query"]["statistics"]["articles"],
        "licence": siteinfo_response["query"]["rightsinfo"].get("text"),
        "licence_url": siteinfo_response["query"]["rightsinfo"].get("url"),
        "category": category_title,
        "category_members_first_page": len(member_titles),
        "category_has_more_pages": "continue" in category_response,
        "parenthesised_title_rate": share(sum(1 for title in member_titles if "(" in title), len(member_titles)),
        "parenthesised_title_examples": [title for title in member_titles if "(" in title][:5],
    }


def main() -> None:
    """Run every profile and print the report as JSON."""
    run_started_at: datetime.datetime = datetime.datetime.now(datetime.timezone.utc)
    today: datetime.date = run_started_at.date()
    yesterday: str = (today - datetime.timedelta(days=1)).isoformat()
    common_words_text: str | None = fetch_text(COMMON_WORDS_URL)
    common_words: set[str] = set((common_words_text or "").split())
    profile_report: dict[str, Any] = {
        "run_started_at": run_started_at.isoformat(timespec="seconds"),
        "common_word_count": len(common_words),
        "tvmaze_schedules": [
            profile_tvmaze_schedule(
                "broadcast-us", f"https://api.tvmaze.com/schedule?country=US&date={yesterday}", yesterday
            ),
            profile_tvmaze_schedule("web", f"https://api.tvmaze.com/schedule/web?date={yesterday}", yesterday),
        ],
        "tvmaze_game_of_thrones": profile_tvmaze_title("game of thrones", common_words),
        "tvmaze_film_coverage": [
            profile_tvmaze_search("You Can See Everything"),
            profile_tvmaze_search("Oppenheimer"),
        ],
        # The title's Wikidata profile reads Linked Data pages; the classification below uses SPARQL.
        "wikidata_game_of_thrones": profile_wikidata_title(GAME_OF_THRONES_WIKIDATA_ID, common_words),
        "wikidata_you_can_see_everything": profile_wikidata_search("You Can See Everything"),
        "wikipedia_top_pageviews": profile_wikipedia_pageviews(today),
        "fandom_game_of_thrones": profile_fandom_wiki("gameofthrones.fandom.com", "Category:Individuals appearing in Game of Thrones"),
        "request_failures": request_failures,
    }
    print(json.dumps(profile_report, indent=2, ensure_ascii=False))


if __name__ == "__main__":
    main()
