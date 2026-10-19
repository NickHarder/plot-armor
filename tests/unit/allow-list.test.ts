/**
 * The allow-list's host check (GP-09 runs it whole in the browser): banks, email and document
 * editors are left alone; an ordinary site, or a word that only looks like one, is not.
 */
import { describe, expect, test } from "vitest";
import { isAllowListedAddress } from "../../src/content/allow-list.ts";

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
  ])("%s is allow-listed", (address) => {
    expect(isAllowListedAddress(address)).toBe(true);
  });

  test.each([
    "https://www.reddit.com/r/gameofthrones",
    "https://www.youtube.com/watch?v=1",
    "https://news.example/banking-reform-explained",
    "https://forum.spoiler-guard.test/thread",
    "https://docs.python.org/3/",
    "not an address",
  ])("%s is not", (address) => {
    expect(isAllowListedAddress(address)).toBe(false);
  });
});
