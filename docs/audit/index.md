# Audit Area

* [Audit, architecture: Manifest V3 and the pages of YouTube, Reddit, X and Google](architecture.md) - What a Manifest V3 content script can do before paint in Chromium 141, and the integration points the four sites' pages offer, or do not offer, to a logged-out browser on a cloud machine.
* [Audit, competitors: the spoiler extensions in the Chrome Web Store, read from their packages](competitors.md) - Forty-six spoiler-related listings found by nine store searches, with their users, update dates and what their published packages actually do, against the brief's claim of what none of them does.
* [Audit, compliance: the store's user-data rules, install warnings, data licences and source etiquette](compliance.md) - What the Chrome Web Store requires of an extension that reads every page even when nothing leaves the device, the install warnings Chromium shows for each permission choice, the licences of the data the packs derive from, what the product stores and for how long, and the absence of any model provider.
* [Audit, data quality: TVmaze, Wikipedia pageviews, Wikidata and Fandom, profiled](data-quality.md) - Null rates, duplicates, implausible values, date sanity, publishing lag, coverage and refusals of the four keyless sources the trending pipeline and the generated packs would read, from the committed profile script.
* [Audit, performance: page sizes, mutation rates, card timing and matching cost](performance.md) - The size and churn of the pages the content script must scan, when YouTube's cards arrive relative to first paint, and what matching 6,000 terms costs, measured before any matcher exists.
* [Audit, security: what the page can see of the extension, the daily download, and untrusted source text](security.md) - What a site's own scripts can read of a content script's work, how the daily pack download can be tampered with, the HTML that arrives inside the keyless sources, and the state of secrets in a repository with no code yet.

# Subdirectories

* [probes](probes/index.md) - 5 files.

# Files

* [data_profile.py](data_profile.py)
