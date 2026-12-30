# Privacy Policy — Plot Armor & Plot Armor Images

This privacy policy applies to both Chrome extensions in this repository:

- **Plot Armor** (`manifest.json`)
- **Plot Armor Images** (`src/addon/manifest.json`)

**Summary:** Both extensions blur spoilers locally inside your browser. Neither extension creates user accounts, collects analytics or telemetry, transmits your browsing history or tracked titles to any server, or sells or transfers user data to third parties.

---

## 1. Plot Armor

### What it reads locally
- Reads page text (including image descriptions/alt text and link addresses) inside your browser as pages load, compares it locally against the shows, films, books, and custom terms you chose to block, and blurs matching blocks.
- Does not run on banking sites, email, or document editors.
- Optional **Sites-only** mode restricts execution to YouTube and Reddit.

### Permissions (`manifest.json`)
- `storage`: Saves your settings and cached spoiler packs locally in `chrome.storage`.
- `alarms`: Schedules periodic refreshes of the public daily pack file.
- `scripting` and `<all_urls>`: Injects spoiler-blurring logic on web pages because spoilers can appear on any site. Pages are modified only to blur matched content locally.

### What it stores locally (`chrome.storage`)
- Your blocked titles, custom terms, strict-mode settings, block expiration dates, episode progress, hidden sports teams, imported pack files, "Not a spoiler" rules (stores the matched term and a short hash of the blurred text, never page URLs), feedback counts, disabled sites, pause state, and the most recent downloaded daily file.
- Imported and exported pack files are read from or saved to your device only and are never uploaded.
- If you explicitly enable browser sync in Settings, your blocked titles, custom terms, and their settings sync through your browser's own built-in sync (`chrome.storage.sync`); spoiler packs, counts, and "Not a spoiler" rules remain on your device.
- Uninstalling the extension deletes all local extension storage.

### Network requests
- **Public spoiler packs:** Once per day (when configured with a public signing key), Plot Armor downloads one public, cryptographically signed file (`https://nickharder.github.io/plot-armor-site/daily.json`) containing trending titles and public CC BY-SA 4.0 spoiler packs. This is a plain, cookie-less GET request that includes nothing about you, your blocked titles, or your browsing history. As with any standard HTTP request, the hosting server receives standard connection metadata such as your IP address.
- **Voluntary GitHub reports:** Clicking "Report" or "Ask for a pack" opens a pre-filled GitHub issue form in your browser; nothing is submitted unless you choose to post it on GitHub.
- No remote AI APIs are called.

---

## 2. Plot Armor Images

### What it reads locally
- Reads images on pages you visit as they approach the viewport, running on-device OCR (bundled Tesseract.js) inside an extension offscreen document to detect and blur memes or screenshots mentioning a title you blocked in Plot Armor.
- Communicates locally inside your browser with Plot Armor to read your list of blocked titles.
- Does not run on banking sites, email, document editors, or sites where you disabled Plot Armor.

### Permissions (`src/addon/manifest.json`)
- `storage`: Stores add-on preferences, local counters, "Not a spoiler" image addresses, and cached daily reference files in `chrome.storage`.
- `offscreen`: Runs local OCR and optional on-device image matching inside an offscreen browser document.
- `alarms`: Schedules periodic refreshes of public daily reference files.
- `<all_urls>`: Reads and blurs matching images across websites.

### Optional on-device image features
- **Known spoiler pictures (on by default):** Computes a 64-bit perceptual fingerprint locally for page images and compares it against community-reviewed spoiler picture fingerprints for your blocked titles.
- **Picture match (beta, off by default):** Computes local image embeddings using a bundled on-device CLIP model (via ONNX Runtime Web) and compares them locally against reference embeddings for your blocked titles.
- **Ask AI (optional, user-triggered):** Only available where Chrome's built-in on-device Gemini Nano model is enabled. When you click "Ask AI" on a blurred image, the image and blocked title name are passed strictly to Chrome's local on-device model.

### What it stores locally (`chrome.storage`)
- Your feature toggles, addresses of images you marked "Not a spoiler", local counts of images read and blurred, and the latest public daily reference files.
- OCR text extracted from images is held in memory only until the browser closes.
- Uninstalling the add-on deletes all stored data.

### Network requests
- **Public reference files:** Once per day, Plot Armor Images downloads two public, signed files from `nickharder.github.io` (known spoiler picture fingerprints and picture-match reference embeddings) via plain, cookie-less requests containing no user data or browsing history.
- **Page images:** To analyze an image in the offscreen document, the add-on requests the image from its own origin URL without cookies. As with any network request, the image host and `nickharder.github.io` see standard connection metadata such as your IP address.

---

## 3. Data Collection, Analytics, and Third-Party Sharing

- **No accounts:** Neither extension requires sign-up or authentication.
- **No analytics or telemetry:** Neither extension uses analytics SDKs, crash trackers, or advertising pixels.
- **No transmission of browsing data:** Your browsing history, page contents, OCR text, and blocked titles are never transmitted to the developer or any third party.
- **No sale or transfer of data:** User data is never sold, rented, or shared with third parties.
- **What a website can observe:** A website's own scripts can observe that an element or image on its page is visually blurred, but cannot read your blocked titles, matched terms, or extension storage.

---

## 4. Contact

If you have questions about this privacy policy or either extension, contact Nick Harder at [me@nickharder.dev](mailto:me@nickharder.dev) or open an issue at [https://github.com/NickHarder/plot-armor/issues](https://github.com/NickHarder/plot-armor/issues).
