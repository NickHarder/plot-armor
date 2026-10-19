/**
 * The canary's first question (ARCH-05): is this page what the site normally serves, or a CAPTCHA,
 * a block page or a login wall? Only an expected page can say anything about an adapter.
 */
import { describe, expect, test } from "vitest";
import { classifyPage } from "../../scripts/recording/classify_page.ts";

describe("page classification", () => {
  test("Google's unusual-traffic page is a CAPTCHA", () => {
    expect(
      classifyPage(
        "https://www.google.com/sorry/index?continue=x",
        "Our systems have detected unusual traffic from your computer network.",
      ),
    ).toBe("captcha");
  });

  test("Reddit's network-security page is a block", () => {
    expect(
      classifyPage(
        "https://www.reddit.com/r/television/",
        "You've been blocked by network security.",
      ),
    ).toBe("blocked");
  });

  test("a rate-limit answer is a block", () => {
    expect(classifyPage("https://www.youtube.com/watch?v=x", "429 Too Many Requests")).toBe(
      "blocked",
    );
  });

  test("X's and Instagram's sign-in walls are login walls", () => {
    expect(classifyPage("https://x.com/i/flow/login", "Sign in to X")).toBe("login-wall");
    expect(classifyPage("https://www.instagram.com/accounts/login/", "Log in to Instagram")).toBe(
      "login-wall",
    );
  });

  test("an ordinary page is expected", () => {
    expect(
      classifyPage(
        "https://www.reddit.com/r/television/",
        "Weekly rewatch thread and 25 more posts",
      ),
    ).toBe("expected");
  });
});
