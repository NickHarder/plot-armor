/**
 * The image add-on's pure rules and messages (src/addon): which pictures are read, at what size,
 * how their text is tidied for the matcher, what each side accepts, and who may ask Plot Armor for
 * the active terms (TB-09).
 */
import { describe, expect, test } from "vitest";
import {
  isReadableAddress,
  isWorthReading,
  longestReadSidePixels,
  readingSizeOf,
  tidyReadText,
} from "../../src/addon/image-rules.ts";
import {
  isAllowImageRequest,
  isCheckImageRequest,
  isImageVerdict,
  isReadImageRequest,
} from "../../src/addon/messages.ts";
import { allowedImageLimit, imageCountsFrom, withAllowedImage } from "../../src/addon/settings.ts";
import { buildMatcher } from "../../src/matcher/matcher.ts";
import { emptyActiveTermSet } from "../../src/packs/active-term-set.ts";
import {
  isActiveTermsAnswer,
  isActiveTermsRequest,
  isCompanionSender,
} from "../../src/worker/companion.ts";

describe("which pictures are read", () => {
  test("icons, avatars and thin rules are never read", () => {
    expect(isWorthReading(48, 48)).toBe(false);
    expect(isWorthReading(600, 20)).toBe(false);
    expect(isWorthReading(320, 180)).toBe(true);
  });

  test("only public https addresses are fetched; private, loopback, link-local and non-https are blocked", () => {
    expect(isReadableAddress("https://i.example/meme.jpg")).toBe(true);
    expect(isReadableAddress("https://cdn.example.com:8443/path/meme.jpg?v=1")).toBe(true);
    expect(isReadableAddress("https://172.15.0.1/public.jpg")).toBe(true);
    expect(isReadableAddress("https://172.32.0.1/public.jpg")).toBe(true);
    expect(isReadableAddress("data:image/png;base64,AAAA")).toBe(false);
    expect(isReadableAddress("blob:https://x.example/123")).toBe(false);
    expect(isReadableAddress("http://i.example/meme.jpg")).toBe(false);
    expect(isReadableAddress("file:///etc/passwd")).toBe(false);
    expect(isReadableAddress("not a url")).toBe(false);
    expect(isReadableAddress("https://localhost/meme.jpg")).toBe(false);
    expect(isReadableAddress("https://sub.localhost/meme.jpg")).toBe(false);
    expect(isReadableAddress("https://localhost./meme.jpg")).toBe(false);
    expect(isReadableAddress("https://printer.local/meme.jpg")).toBe(false);
    expect(isReadableAddress("https://127.0.0.1/meme.jpg")).toBe(false);
    expect(isReadableAddress("https://127.255.0.1/meme.jpg")).toBe(false);
    expect(isReadableAddress("https://2130706433/meme.jpg")).toBe(false);
    expect(isReadableAddress("https://0x7f000001/meme.jpg")).toBe(false);
    expect(isReadableAddress("https://10.0.0.1/meme.jpg")).toBe(false);
    expect(isReadableAddress("https://172.16.0.1/meme.jpg")).toBe(false);
    expect(isReadableAddress("https://172.31.255.254/meme.jpg")).toBe(false);
    expect(isReadableAddress("https://192.168.1.1/meme.jpg")).toBe(false);
    expect(isReadableAddress("https://169.254.169.254/latest/meta-data/")).toBe(false);
    expect(isReadableAddress("https://0.0.0.0/meme.jpg")).toBe(false);
    expect(isReadableAddress("https://[::1]/meme.jpg")).toBe(false);
    expect(isReadableAddress("https://[0:0:0:0:0:0:0:1]/meme.jpg")).toBe(false);
    expect(isReadableAddress("https://[::]/meme.jpg")).toBe(false);
    expect(isReadableAddress("https://[fc00::1]/meme.jpg")).toBe(false);
    expect(isReadableAddress("https://[fd12:3456::1]/meme.jpg")).toBe(false);
    expect(isReadableAddress("https://[fe80::1]/meme.jpg")).toBe(false);
    expect(isReadableAddress("https://[::ffff:127.0.0.1]/meme.jpg")).toBe(false);
    expect(isReadableAddress("https://[::ffff:169.254.169.254]/meme.jpg")).toBe(false);
    expect(isReadableAddress("https://[::ffff:10.0.0.1]/meme.jpg")).toBe(false);
    expect(isReadableAddress(`https://i.example/${"a".repeat(5000)}.jpg`)).toBe(false);
  });
});

describe("the size a picture is read at", () => {
  test("a large picture is scaled down to the longest side", () => {
    const readingSize = readingSizeOf({ widthPixels: 4000, heightPixels: 2000 });
    expect(readingSize).toEqual({ widthPixels: longestReadSidePixels, heightPixels: 640 });
  });

  test("a small picture is doubled, so its text reads better", () => {
    expect(readingSizeOf({ widthPixels: 300, heightPixels: 200 })).toEqual({
      widthPixels: 600,
      heightPixels: 400,
    });
  });

  test("doubling never passes the longest side", () => {
    const readingSize = readingSizeOf({ widthPixels: 400, heightPixels: 1000 });
    expect(Math.max(readingSize.widthPixels, readingSize.heightPixels)).toBe(longestReadSidePixels);
  });
});

describe("the text read from a picture", () => {
  test("a phrase broken across a meme's lines reads as one line, without stray marks", () => {
    expect(tidyReadText("WHEN THE RED\nWEDDING |\n  STARTS _~")).toBe(
      "WHEN THE RED WEDDING STARTS",
    );
  });

  test("tidied text matches a term the matcher knows, in any case", () => {
    const matcher = buildMatcher({
      formatVersion: 1,
      packs: [
        {
          packId: "game-of-thrones",
          title: "Game of Thrones",
          triggers: [],
          strong: ["Red Wedding"],
          weak: [],
          requireContextFor: [],
          excludePhrases: [],
        },
      ],
    });
    const matches = matcher.findMatches(tidyReadText("NOBODY:\nTHE RED\nWEDDING:"));
    expect(matches[0]).toEqual({ term: "Red Wedding", packId: "game-of-thrones" });
  });
});

describe("the messages inside the add-on", () => {
  test("a check names a picture and a host, and nothing longer than an address", () => {
    expect(
      isCheckImageRequest({
        kind: "pai/check-image",
        imageAddress: "https://i.example/a.jpg",
        pageHostname: "news.example",
      }),
    ).toBe(true);
    expect(
      isCheckImageRequest({
        kind: "pai/check-image",
        imageAddress: "x".repeat(5000),
        pageHostname: "news.example",
      }),
    ).toBe(false);
    expect(isCheckImageRequest({ kind: "pai/check-image", imageAddress: 1 })).toBe(false);
  });

  test("a read carries a well-formed term set, whether to read text, and the titles' references and fingerprints", () => {
    expect(
      isReadImageRequest({
        kind: "pai/read-image",
        imageAddress: "https://i.example/a.jpg",
        activeTermSet: emptyActiveTermSet,
        readsText: true,
        titleReferences: [],
        titleFingerprints: [],
      }),
    ).toBe(true);
    expect(
      isReadImageRequest({
        kind: "pai/read-image",
        imageAddress: "https://i.example/a.jpg",
        activeTermSet: { packs: "all" },
        readsText: true,
        titleReferences: [],
        titleFingerprints: [],
      }),
    ).toBe(false);
    expect(
      isReadImageRequest({
        kind: "pai/read-image",
        imageAddress: "https://i.example/a.jpg",
        activeTermSet: emptyActiveTermSet,
        readsText: true,
        titleReferences: [{ packId: "game-of-thrones", vectors: [7] }],
        titleFingerprints: [],
      }),
    ).toBe(false);
    expect(
      isReadImageRequest({
        kind: "pai/read-image",
        imageAddress: "https://i.example/a.jpg",
        activeTermSet: emptyActiveTermSet,
        readsText: true,
        titleReferences: [],
        titleFingerprints: [{ packId: "game-of-thrones", fingerprints: ["not-hex"] }],
      }),
    ).toBe(false);
    expect(
      isReadImageRequest({
        kind: "pai/read-image",
        imageAddress: "https://i.example/a.jpg",
        activeTermSet: emptyActiveTermSet,
        titleReferences: [],
        titleFingerprints: [],
      }),
    ).toBe(false);
  });

  test("a verdict is blur with its reason, clear, or stand down", () => {
    expect(isImageVerdict({ kind: "clear" })).toBe(true);
    expect(isImageVerdict({ kind: "stand-down" })).toBe(true);
    expect(
      isImageVerdict({
        kind: "blur",
        match: {
          term: "Red Wedding",
          packId: "game-of-thrones",
          title: "Game of Thrones",
          by: "text",
        },
      }),
    ).toBe(true);
    expect(
      isImageVerdict({
        kind: "blur",
        match: { term: "", packId: "game-of-thrones", title: "Game of Thrones", by: "look" },
      }),
    ).toBe(true);
    expect(
      isImageVerdict({
        kind: "blur",
        match: { term: "x", packId: "game-of-thrones", title: "Game of Thrones", by: "smell" },
      }),
    ).toBe(false);
    expect(isImageVerdict({ kind: "blur" })).toBe(false);
    expect(isImageVerdict("blur")).toBe(false);
  });

  test("a 'Not a spoiler' note names one picture", () => {
    expect(isAllowImageRequest({ kind: "pai/allow-image", imageAddress: "https://a/b.png" })).toBe(
      true,
    );
    expect(isAllowImageRequest({ kind: "pai/allow-image" })).toBe(false);
  });
});

describe("what the add-on keeps", () => {
  test("the 'Not a spoiler' list keeps each picture once, the newest last, up to its limit", () => {
    const fullList = Array.from({ length: allowedImageLimit }, (_, index) => `https://a/${index}`);
    const withOneMore = withAllowedImage(fullList, "https://a/new");
    expect(withOneMore).toHaveLength(allowedImageLimit);
    expect(withOneMore.at(-1)).toBe("https://a/new");
    expect(withOneMore[0]).toBe("https://a/1");
    expect(withAllowedImage(["https://a/1", "https://a/2"], "https://a/1")).toEqual([
      "https://a/2",
      "https://a/1",
    ]);
  });

  test("malformed counts read as none", () => {
    expect(imageCountsFrom({ "pai.imageCounts": "lots" })).toEqual({
      readCount: 0,
      blurredCount: 0,
    });
  });
});

describe("Plot Armor's door for the add-on (TB-09)", () => {
  test("only the exact request is answered", () => {
    expect(isActiveTermsRequest({ kind: "plot-armor/active-terms" })).toBe(true);
    expect(isActiveTermsRequest({ kind: "plot-armor/active-terms", extra: 1 })).toBe(false);
    expect(isActiveTermsRequest("plot-armor/active-terms")).toBe(false);
  });

  test("only an id compiled into the build may ask", () => {
    const companionIds = ["ojjaoeckmbngmlicmnngmeoagennaggi"];
    expect(isCompanionSender("ojjaoeckmbngmlicmnngmeoagennaggi", companionIds)).toBe(true);
    expect(isCompanionSender("aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa", companionIds)).toBe(false);
    expect(isCompanionSender(undefined, companionIds)).toBe(false);
  });

  test("the add-on reads only a well-formed answer", () => {
    expect(
      isActiveTermsAnswer({
        kind: "plot-armor/active-terms-answer",
        activeTermSet: emptyActiveTermSet,
        pauseState: { pausedEverywhere: false, pausedSites: [] },
      }),
    ).toBe(true);
    expect(
      isActiveTermsAnswer({
        kind: "plot-armor/active-terms-answer",
        activeTermSet: emptyActiveTermSet,
      }),
    ).toBe(false);
  });
});
