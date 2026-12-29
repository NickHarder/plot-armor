/**
 * The allow-list's host check (GP-09 runs it whole in the browser): banks, email and document
 * editors are left alone; an ordinary site, or a word that only looks like one, is not.
 */
import { describe, expect, test } from "vitest";
import { allowListMatchPatterns, isAllowListedAddress } from "../../src/content/allow-list.ts";

describe("isAllowListedAddress", () => {
  test.each([
    "https://www.chase.com/account",
    "https://secure.bankofamerica.com/login",
    "https://online.examplebank.com/home",
    "https://www.paypal.com/myaccount",
    "https://mail.google.com/mail/u/0/#inbox",
    "https://outlook.live.com/mail/0/",
    "https://outlook.office.com/mail/",
    "https://mail.yahoo.com/d/compose/",
    "https://docs.google.com/document/d/x/edit",
    "https://www.notion.so/page",
    "https://www.overleaf.com/project/x",
    "https://onedrive.live.com/edit",
    "https://www.irs.gov/payments",
    "https://login.gov/sign-in",
    "https://www.defense.mil/news",
    "https://js.stripe.com/v3/elements-inner-card.html",
    "https://assets.braintreegateway.com/web/dropin",
    "https://checkoutshopper-live.adyen.com/checkout",
    "https://web.squarecdn.com.squareup.com/pay",
    "https://squareup.com/us/en",
    "https://pay.google.com/gp/p/ui/pay",
    "https://x.klarnacdn.net.klarna.com/pay",
    "https://js.klarna.com/web-sdk",
    "https://js.checkout.com/frames",
    "https://shop.app/pay/session",
    "https://www.icloud.com/mail/",
    "https://mail.protonmail.com/inbox",
    "https://app.tuta.com/mail",
    "https://mail.tutanota.com/mail",
    "https://mail.zoho.com/zm/",
    "https://app.hey.com/imbox",
  ])("%s is allow-listed", (address) => {
    expect(isAllowListedAddress(address)).toBe(true);
  });

  test.each([
    "https://www.reddit.com/r/gameofthrones",
    "https://www.youtube.com/watch?v=1",
    "https://news.example/banking-reform-explained",
    "https://forum.plot-armor.test/thread",
    "https://docs.python.org/3/",
    "https://gov.example.com/news",
    "https://mil.example.com/news",
    "not an address",
  ])("%s is not", (address) => {
    expect(isAllowListedAddress(address)).toBe(false);
  });

  test("allowListMatchPatterns excludes .gov, .mil, payment iframes and webmail domains", () => {
    expect(allowListMatchPatterns).toContain("*://*.gov/*");
    expect(allowListMatchPatterns).toContain("*://*.mil/*");
    expect(allowListMatchPatterns).toContain("*://stripe.com/*");
    expect(allowListMatchPatterns).toContain("*://*.stripe.com/*");
    expect(allowListMatchPatterns).toContain("*://pay.google.com/*");
    expect(allowListMatchPatterns).toContain("*://icloud.com/*");
    expect(allowListMatchPatterns).toContain("*://hey.com/*");
  });
});
