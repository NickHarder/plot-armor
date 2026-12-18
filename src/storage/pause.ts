/**
 * Pausing: the person can turn Plot Armor off on one site, or pause it everywhere, from the popup,
 * as Plainlink and No Sale allow. A paused page stands down at once and is left as the site sent
 * it; resuming takes effect on the next load. Kept in chrome.storage.local, never synced.
 */

/** Whether Plot Armor is paused on every site. */
export const pausedEverywhereStorageKey = "sg.pausedEverywhere";
/** The sites the person turned Plot Armor off on, as `siteOfHostname` names them. */
export const pausedSitesStorageKey = "sg.pausedSites";

/** How many sites can be turned off, so a runaway list cannot fill the storage. */
export const pausedSiteLimit = 500;

/** What is paused, as read from storage. */
export interface PauseState {
  readonly pausedEverywhere: boolean;
  readonly pausedSites: readonly string[];
}

/** A site name: letters, digits, dots and dashes, as a hostname holds. */
const siteNamePattern = /^[a-z0-9.-]{1,253}$/;

/** Names the site of a hostname: lower case, without a leading "www.". */
export function siteOfHostname(hostname: string): string | undefined {
  const lowerCaseHostname = hostname.trim().toLowerCase();
  const siteName = lowerCaseHostname.startsWith("www.")
    ? lowerCaseHostname.slice("www.".length)
    : lowerCaseHostname;
  return siteNamePattern.test(siteName) ? siteName : undefined;
}

/** Reads the pause from a storage read; anything malformed reads as not paused. */
export function pauseStateFrom(storedItems: Readonly<Record<string, unknown>>): PauseState {
  const storedSites: unknown = storedItems[pausedSitesStorageKey];
  const pausedSites = Array.isArray(storedSites)
    ? storedSites.filter(
        (storedSite): storedSite is string =>
          typeof storedSite === "string" && siteNamePattern.test(storedSite),
      )
    : [];
  return {
    pausedEverywhere: storedItems[pausedEverywhereStorageKey] === true,
    pausedSites,
  };
}

/** Returns whether a page on this hostname stands down: paused everywhere, or on its site. */
export function isPausedOn(pauseState: PauseState, hostname: string): boolean {
  if (pauseState.pausedEverywhere) return true;
  const pageSite = siteOfHostname(hostname);
  if (pageSite === undefined) return false;
  return pauseState.pausedSites.some(
    (pausedSite) => pageSite === pausedSite || pageSite.endsWith(`.${pausedSite}`),
  );
}

/** Returns the list of sites turned off with this hostname's site added, once. */
export function withSitePaused(pausedSites: readonly string[], hostname: string): string[] {
  const siteName = siteOfHostname(hostname);
  if (siteName === undefined || pausedSites.includes(siteName)) return [...pausedSites];
  return [...pausedSites, siteName].slice(-pausedSiteLimit);
}

/** Returns the list of sites turned off without this hostname's site. */
export function withSiteResumed(pausedSites: readonly string[], hostname: string): string[] {
  const siteName = siteOfHostname(hostname);
  return pausedSites.filter((pausedSite) => pausedSite !== siteName);
}
