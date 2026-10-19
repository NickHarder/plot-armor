/**
 * What a canary asks first (docs/audit/architecture.md, ARCH-05): did the site serve its normal
 * page, or refuse with a CAPTCHA, a block page or a login wall? A refused page says nothing about
 * an adapter, so it is reported as the site's refusal, never as a broken selector.
 */

/** What a page turned out to be. */
export type PageClassification = "captcha" | "blocked" | "login-wall" | "expected";

const captchaPattern = /unusual traffic|are you a robot|captcha/i;
const blockedPattern = /blocked by network security|429 too many requests|access denied/i;
const loginWallAddressPattern = /\/(i\/flow\/login|accounts\/login)\b/;
const loginWallTextPattern = /^\s*(sign in to x|log in to instagram)\b/im;

/** Classifies a page from its address and the text it shows. */
export function classifyPage(pageAddress: string, visibleText: string): PageClassification {
  if (pageAddress.includes("/sorry/") || captchaPattern.test(visibleText)) return "captcha";
  if (blockedPattern.test(visibleText)) return "blocked";
  if (loginWallAddressPattern.test(pageAddress) || loginWallTextPattern.test(visibleText))
    return "login-wall";
  return "expected";
}
