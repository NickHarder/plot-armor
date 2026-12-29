/**
 * The allow-list (the brief's safety guardrail: banking, email compose and document editors are
 * allow-listed): on these sites the content script is never injected (the service worker excludes
 * them, src/worker/content-scripts.ts) and, should it run, it does nothing. Email is left alone
 * whole, inbox included, because a compose window opens over the inbox on the same page.
 */

/** Banks and payment services, by domain; any host with "bank" in a label is one too. */
const bankDomains: readonly string[] = [
  "chase.com",
  "bankofamerica.com",
  "wellsfargo.com",
  "citi.com",
  "capitalone.com",
  "usbank.com",
  "pnc.com",
  "ally.com",
  "americanexpress.com",
  "discover.com",
  "schwab.com",
  "fidelity.com",
  "vanguard.com",
  "paypal.com",
  "venmo.com",
  "wise.com",
  "revolut.com",
  "monzo.com",
  "hsbc.com",
  "hsbc.co.uk",
  "barclays.co.uk",
  "lloydsbank.com",
  "natwest.com",
  "santander.co.uk",
  "td.com",
  "rbc.com",
  "stripe.com",
  "braintreegateway.com",
  "adyen.com",
  "squareup.com",
  "pay.google.com",
  "klarna.com",
  "checkout.com",
  "shop.app",
];

/** Email, where a person writes; the whole site, inbox included. */
const emailDomains: readonly string[] = [
  "mail.google.com",
  "outlook.live.com",
  "outlook.office.com",
  "outlook.office365.com",
  "mail.yahoo.com",
  "mail.proton.me",
  "mail.aol.com",
  "fastmail.com",
  "icloud.com",
  "protonmail.com",
  "tuta.com",
  "tutanota.com",
  "mail.zoho.com",
  "hey.com",
];

/** Document editors. */
const editorDomains: readonly string[] = [
  "docs.google.com",
  "notion.so",
  "overleaf.com",
  "onedrive.live.com",
  "office.com",
  "sharepoint.com",
  "paper.dropbox.com",
  "coda.io",
  "quip.com",
];

/** Top-level domains (government and military) always left alone. */
const allowListedTopLevelDomains: readonly string[] = ["gov", "mil"];

const allowListedDomains: readonly string[] = [...bankDomains, ...emailDomains, ...editorDomains];

/** Returns whether a host is a domain of the list or under one. */
function isUnderDomain(hostname: string, domain: string): boolean {
  return hostname === domain || hostname.endsWith(`.${domain}`);
}

/** Returns whether the content script must leave this address alone. */
export function isAllowListedAddress(address: string): boolean {
  let hostname: string; // set only when the address parses
  try {
    hostname = new URL(address).hostname.toLowerCase().replace(/\.+$/, "");
  } catch {
    return false;
  }
  if (allowListedTopLevelDomains.some((tld) => hostname.endsWith(`.${tld}`))) return true;
  if (hostname.split(".").some((label) => label.includes("bank"))) return true;
  return allowListedDomains.some((domain) => isUnderDomain(hostname, domain));
}

/** The allow-listed domains as match patterns, for the content script's registration. */
export const allowListMatchPatterns: readonly string[] = [
  ...allowListedDomains.flatMap((domain) => [`*://${domain}/*`, `*://*.${domain}/*`]),
  ...allowListedTopLevelDomains.map((tld) => `*://*.${tld}/*`),
];
