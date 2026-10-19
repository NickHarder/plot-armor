/**
 * The daily download (docs/ARCHITECTURE.md; DV-11): once a day, on a chrome.alarms timer that has
 * nothing to do with browsing, one GET of one address with no query, no body, no cookies and no
 * referrer. The file is used only if acceptDailyBundle accepts it; otherwise the last good file
 * stays. Without a production public key, nothing is requested at all.
 */
import { acceptDailyBundle, dailyBundleAddress, isDailyPayload } from "../download/daily-bundle.ts";
import { trendingStorageKey } from "../storage/keys.ts";

/** The public key compiled into this build by scripts/build_extension.ts, or null without one. */
declare const DAILY_SIGNING_PUBLIC_KEY: JsonWebKey | null;

/** The alarm that starts the download. */
export const dailyDownloadAlarmName = "daily-download";

/** Downloads, checks and stores the daily file; any failure keeps the last good one. */
export async function runDailyDownload(): Promise<void> {
  if (DAILY_SIGNING_PUBLIC_KEY === null) return;
  const storedItems = await chrome.storage.local.get(trendingStorageKey);
  const storedTrending: unknown = storedItems[trendingStorageKey];
  const lastGoodSequence = isDailyPayload(storedTrending) ? storedTrending.sequence : 0;
  let bundleText = ""; // stays empty when the host cannot be reached
  try {
    const response = await fetch(dailyBundleAddress, {
      method: "GET",
      cache: "no-store",
      credentials: "omit",
      referrerPolicy: "no-referrer",
    });
    if (!response.ok) return;
    bundleText = await response.text();
  } catch {
    return;
  }
  const verdict = await acceptDailyBundle(bundleText, DAILY_SIGNING_PUBLIC_KEY, lastGoodSequence);
  if (!verdict.accepted) {
    console.warn("Spoiler Guard refused the daily file:", verdict.reason);
    return;
  }
  await chrome.storage.local.set({ [trendingStorageKey]: verdict.payload });
}
