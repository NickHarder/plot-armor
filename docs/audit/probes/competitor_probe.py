"""Audit probe, not product code: what the spoiler-blocking extensions in the Chrome Web Store do.

For each store search in SEARCH_QUERIES it collects the listings, reads each listing's user count,
rating, version and last update from the store page, downloads the published package from the
store's public update endpoint, and reads its manifest and code: the manifest version, permissions,
when its content scripts run, and whether its code observes mutations, calls the network, uses
`innerHTML` or `eval`, or mentions aliases, packs or trending. It prints one JSON report. Run from
the repository's root:

    python3 -I docs/audit/probes/competitor_probe.py > competitors.json

The store changes daily: the report records when it was run. Findings CPT-01 to CPT-04 cite it.
"""

from __future__ import annotations

import datetime
import html
import io
import json
import re
import urllib.error
import urllib.parse
import urllib.request
import zipfile
from typing import Any

BROWSER_USER_AGENT: str = (
    "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Safari/537.36"
)
SEARCH_QUERIES: list[str] = [
    "spoiler",
    "spoiler blocker",
    "hide spoilers",
    "anti spoiler",
    "spoiler shield",
    "no more spoil",
    "no youtube spoilers",
    "gta 6 spoiler",
    "spoiler slayer",
]
PACKAGE_URL_TEMPLATE: str = (
    "https://clients2.google.com/service/update2/crx?response=redirect&prodversion=141.0"
    "&acceptformat=crx2,crx3&x=id%3D{extension_id}%26uc"
)
REQUEST_TIMEOUT_SECONDS: float = 30.0
CODE_FEATURE_PATTERNS: dict[str, re.Pattern[str]] = {
    "mutation_observer": re.compile(r"MutationObserver"),
    "network_call": re.compile(r"\bfetch\s*\(|XMLHttpRequest|\$\.ajax|axios"),
    "inner_html_write": re.compile(r"\.innerHTML\s*=|insertAdjacentHTML"),
    "eval_or_function_constructor": re.compile(r"\beval\s*\(|new\s+Function\s*\("),
    "removes_nodes": re.compile(r"\.remove\s*\(\s*\)|removeChild\s*\("),
    "blur_filter": re.compile(r"blur\s*\("),
    "mentions_trending": re.compile(r"trending", re.IGNORECASE),
    "mentions_alias_or_pack": re.compile(r"\balias(es)?\b|\bpacks?\b|synonym", re.IGNORECASE),
}
URL_PATTERN: re.Pattern[str] = re.compile(r"https?://([a-z0-9.-]+\.[a-z]{2,})", re.IGNORECASE)


def fetch_bytes(request_url: str) -> bytes | None:
    """Return the body at the URL, or None when the request fails."""
    http_request = urllib.request.Request(request_url, headers={"User-Agent": BROWSER_USER_AGENT})
    try:
        with urllib.request.urlopen(http_request, timeout=REQUEST_TIMEOUT_SECONDS) as http_response:
            return http_response.read()
    except (urllib.error.URLError, TimeoutError):
        return None


def page_text(page_html: str) -> str:
    """Return the visible text of a store page with tags removed and whitespace collapsed."""
    without_tags: str = re.sub(r"<[^>]+>", " ", page_html)
    return html.unescape(re.sub(r"\s+", " ", without_tags))


def search_listing_paths(search_query: str) -> list[str]:
    """Return the detail paths the store's server-rendered search page lists for a query."""
    search_url: str = "https://chromewebstore.google.com/search/" + urllib.parse.quote(search_query)
    search_body: bytes | None = fetch_bytes(search_url)
    if search_body is None:
        return []
    detail_paths: list[str] = re.findall(r"\./detail/([a-z0-9-]+/[a-p]{32})", search_body.decode("utf-8", "replace"))
    return list(dict.fromkeys(detail_paths))


def read_listing(detail_path: str) -> dict[str, Any]:
    """Read the name, users, rating, version and last update from a listing's page."""
    detail_body: bytes | None = fetch_bytes("https://chromewebstore.google.com/detail/" + detail_path)
    if detail_body is None:
        return {"detail_path": detail_path, "refused": True}
    detail_html: str = detail_body.decode("utf-8", "replace")
    visible_text: str = page_text(detail_html)
    title_match = re.search(r"<title>([^<]*)</title>", detail_html)
    users_match = re.search(r"([\d,]+)\s+users?\b", visible_text)
    rating_match = re.search(r"([\d.]+) out of 5\s+([\d,.K]+) ratings?", visible_text)
    version_match = re.search(r"Version\s+([\w.\-]+)\s+Updated\s+([A-Z][a-z]+ \d{1,2}, \d{4})", visible_text)
    return {
        "detail_path": detail_path,
        "name": html.unescape(title_match.group(1)).replace(" - Chrome Web Store", "") if title_match else None,
        "users": int(users_match.group(1).replace(",", "")) if users_match else None,
        "rating": float(rating_match.group(1)) if rating_match else None,
        "rating_count": rating_match.group(2) if rating_match else "0",
        "version": version_match.group(1) if version_match else None,
        "updated": version_match.group(2) if version_match else None,
    }


def read_package(extension_id: str) -> dict[str, Any]:
    """Download the published package and summarize its manifest and the features of its code."""
    package_body: bytes | None = fetch_bytes(PACKAGE_URL_TEMPLATE.format(extension_id=extension_id))
    if package_body is None or not package_body.startswith(b"Cr24"):
        return {"package": "unavailable"}
    try:
        # zipfile finds the archive after the CRX header, as it does for self-extracting archives.
        package_archive = zipfile.ZipFile(io.BytesIO(package_body))
    except zipfile.BadZipFile:
        return {"package": "unreadable"}
    manifest_names: list[str] = [name for name in package_archive.namelist() if name.endswith("manifest.json")]
    if not manifest_names:
        return {"package": "no-manifest"}
    manifest_text: str = package_archive.read(min(manifest_names, key=len)).decode("utf-8-sig", "replace")
    manifest: dict[str, Any] = json.loads(re.sub(r"^\s*//.*$", "", manifest_text, flags=re.MULTILINE))
    code_text: str = "\n".join(
        package_archive.read(name).decode("utf-8", "replace")
        for name in package_archive.namelist()
        if name.endswith((".js", ".mjs", ".html"))
    )
    content_scripts: list[dict[str, Any]] = manifest.get("content_scripts", [])
    contacted_hosts: list[str] = sorted(
        {host.lower() for host in URL_PATTERN.findall(code_text)}
        - {"www.w3.org", "w3.org", "reactjs.org", "github.com", "fb.me", "developer.mozilla.org"}
    )
    return {
        "package": "read",
        "manifest_version": manifest.get("manifest_version"),
        "permissions": manifest.get("permissions", []),
        "host_permissions": manifest.get("host_permissions", []),
        "content_script_run_at": sorted({script.get("run_at", "document_idle") for script in content_scripts}),
        "content_script_matches": sorted({match for script in content_scripts for match in script.get("matches", [])})[:8],
        "code_features": {
            feature_name: bool(feature_pattern.search(code_text))
            for feature_name, feature_pattern in CODE_FEATURE_PATTERNS.items()
        },
        "hosts_named_in_code": contacted_hosts[:12],
    }


def main() -> None:
    """Search the store, read every listing found and its package, and print the report."""
    run_started_at: str = datetime.datetime.now(datetime.timezone.utc).isoformat(timespec="seconds")
    found_paths: dict[str, list[str]] = {}
    for search_query in SEARCH_QUERIES:
        for detail_path in search_listing_paths(search_query):
            found_paths.setdefault(detail_path, []).append(search_query)
    competitor_reports: list[dict[str, Any]] = []
    for detail_path, matching_queries in found_paths.items():
        extension_id: str = detail_path.rsplit("/", 1)[1]
        listing_report: dict[str, Any] = read_listing(detail_path)
        package_report: dict[str, Any] = read_package(extension_id)
        competitor_reports.append({**listing_report, "found_by": matching_queries, **package_report})
    print(json.dumps({"run_started_at": run_started_at, "listing_count": len(competitor_reports),
                      "competitors": competitor_reports}, indent=2, ensure_ascii=False))


if __name__ == "__main__":
    main()
