/**
 * Security hardening unit tests covering:
 * - PA-1: SSRF host/redirect re-validation and streaming byte cap on fetched images.
 * - PA-2: Symlink, non-regular file, containment, and 256 KiB pre-read guards in community pack
 *   checks and the packs-repository workflow template.
 * - PA-3: Top-frame-only injection for pre-existing tabs in protectOpenTabs().
 * - PA-4: Authoritative tabHostname derivation in the add-on worker, fail-closed "null"
 *   ancestorOrigins in mayProtectHere(), and bounded packId in isAddAllowRuleMessage().
 */
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, test, vi } from "vitest";
import { readSafeJsonFiles } from "../../pipeline/community_files.ts";
import { isReadableAddress, readBoundedImageResponse } from "../../src/addon/image-rules.ts";
import { authoritativeTabHostnameOf } from "../../src/addon/worker.ts";
import { mayProtectHere } from "../../src/content/page-context.ts";
import { largestPackFileBytes } from "../../src/packs/pack-files.ts";
import { protectOpenTabs } from "../../src/worker/content-scripts.ts";
import { isAddAllowRuleMessage } from "../../src/worker/messages.ts";

const repositoryRoot = join(import.meta.dirname, "..", "..");

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

/** Builds a Response with an explicit final URL, as fetch() produces after redirects. */
function responseWithUrl(
  finalUrl: string,
  body: BodyInit | null,
  init: ResponseInit = {},
): Response {
  const response = new Response(body, init);
  Object.defineProperty(response, "url", { value: finalUrl });
  return response;
}

describe("PA-1: image SSRF redirect validation and streaming byte cap", () => {
  test("allowLoopback permits only 127.0.0.1 and still blocks other private/local targets", () => {
    expect(isReadableAddress("http://127.0.0.1:41234/pictures/meme.png", false)).toBe(false);
    expect(isReadableAddress("http://127.0.0.1:41234/pictures/meme.png", true)).toBe(true);
    expect(isReadableAddress("http://localhost:41234/pictures/meme.png", true)).toBe(false);
    expect(isReadableAddress("http://169.254.169.254/latest/meta-data/", true)).toBe(false);
    expect(isReadableAddress("http://10.0.0.1/internal.png", true)).toBe(false);
    expect(isReadableAddress("http://example.com/insecure.png", true)).toBe(false);
  });

  test("readBoundedImageResponse rejects a response redirected to a private or non-https URL", async () => {
    const abortController = new AbortController();
    const redirected = responseWithUrl(
      "http://169.254.169.254/latest/meta-data/",
      new Uint8Array([1, 2, 3]),
      { status: 200, headers: { "content-type": "image/png" } },
    );
    const result = await readBoundedImageResponse(redirected, { abortController });
    expect(result).toBeUndefined();
    expect(abortController.signal.aborted).toBe(true);
  });

  test("readBoundedImageResponse aborts mid-stream when total bytes exceed maxBytes", async () => {
    let chunksPulled = 0;
    let streamCancelled = false;
    const oversizedStream = new ReadableStream<Uint8Array>({
      pull(controller) {
        chunksPulled += 1;
        controller.enqueue(new Uint8Array(64));
      },
      cancel() {
        streamCancelled = true;
      },
    });
    const abortController = new AbortController();
    const response = responseWithUrl("https://cdn.example.com/big.png", oversizedStream, {
      status: 200,
      headers: { "content-type": "image/png" },
    });
    const blob = await readBoundedImageResponse(response, { maxBytes: 100, abortController });
    expect(blob).toBeUndefined();
    expect(abortController.signal.aborted).toBe(true);
    expect(streamCancelled).toBe(true);
    expect(chunksPulled).toBeLessThanOrEqual(3);
  });

  test("readBoundedImageResponse returns a Blob for a valid bounded public https image", async () => {
    const payload = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);
    const response = responseWithUrl("https://cdn.example.com/meme.png", payload, {
      status: 200,
      headers: { "content-type": "image/png; charset=binary" },
    });
    const blob = await readBoundedImageResponse(response, { maxBytes: 1024 });
    expect(blob).toBeInstanceOf(Blob);
    expect(blob?.size).toBe(payload.byteLength);
    expect(blob?.type).toBe("image/png");
  });
});

describe("PA-2: community pack file reading and workflow template", () => {
  const validCommunityPackText = readFileSync(
    join(repositoryRoot, "evals/fixtures/community-packs/harbor-lights.json"),
    "utf8",
  );

  test("readSafeJsonFiles refuses a symlinked directory, symlinks, non-regular and oversized files", () => {
    const workDirectory = mkdtempSync(join(tmpdir(), "plot-armor-pa2-unit-"));
    const realDirectory = join(workDirectory, "real");
    mkdirSync(realDirectory);
    const linkedDirectory = join(workDirectory, "linked");
    symlinkSync(realDirectory, linkedDirectory);
    expect(readSafeJsonFiles(linkedDirectory).refusals).toHaveLength(1);

    writeFileSync(join(realDirectory, "ok.json"), '{"id":"ok"}');
    writeFileSync(join(realDirectory, "big.json"), "x".repeat(largestPackFileBytes + 1));
    mkdirSync(join(realDirectory, "dir.json"));
    const externalFile = join(workDirectory, "secret.json");
    writeFileSync(externalFile, '{"secret":true}');
    symlinkSync(externalFile, join(realDirectory, "escape.json"));

    const readResult = readSafeJsonFiles(realDirectory);
    expect(readResult.files).toEqual([{ fileName: "ok.json", text: '{"id":"ok"}' }]);
    expect(readResult.refusals.join("\n")).toMatch(/escape\.json:.*symlink/);
    expect(readResult.refusals.join("\n")).toMatch(/dir\.json:.*regular file/);
    expect(readResult.refusals.join("\n")).toMatch(/big\.json:.*256 KiB/);
  });

  test("check_community_packs refuses symlinks, non-regular files, and files over 256 KiB", () => {
    const workDirectory = mkdtempSync(join(tmpdir(), "plot-armor-pa2-"));
    const packsDirectory = join(workDirectory, "packs");
    mkdirSync(packsDirectory);

    // A valid pack stored outside packs/ and symlinked into packs/.
    const outsidePackPath = join(workDirectory, "outside.json");
    writeFileSync(outsidePackPath, validCommunityPackText);
    symlinkSync(outsidePackPath, join(packsDirectory, "harbor-lights.json"));

    // A non-regular entry ending in .json (directory).
    mkdirSync(join(packsDirectory, "directory-entry.json"));

    // A valid JSON pack padded past largestPackFileBytes (256 KiB).
    const oversizedPackText = `${validCommunityPackText}${" ".repeat(largestPackFileBytes + 1024)}`;
    writeFileSync(join(packsDirectory, "oversized.json"), oversizedPackText);

    const checkRun = spawnSync(
      process.execPath,
      [join(repositoryRoot, "scripts/check_community_packs.ts"), "--dir", packsDirectory],
      { cwd: repositoryRoot, encoding: "utf8" },
    );
    expect(checkRun.status).toBe(1);
    expect(checkRun.stdout).not.toContain("passes: harbor-lights");
    expect(checkRun.stdout).toMatch(/refused: harbor-lights\.json:.*symlink/i);
    expect(checkRun.stdout).toMatch(/refused: directory-entry\.json:.*regular file/i);
    expect(checkRun.stdout).toMatch(/refused: oversized\.json:.*(256|size|large|bytes)/i);
  });

  test("packs-repository check.yml rejects symlinks before checking out private plot-armor", () => {
    const workflowText = readFileSync(
      join(repositoryRoot, "templates/packs-repository/.github/workflows/check.yml"),
      "utf8",
    );
    const packsCheckoutIndex = workflowText.indexOf("path: packs-repository");
    const symlinkCheckIndex = workflowText.indexOf("find packs-repository -type l");
    const privateCheckoutIndex = workflowText.indexOf("repository: NickHarder/plot-armor");
    expect(packsCheckoutIndex).toBeGreaterThan(-1);
    expect(symlinkCheckIndex).toBeGreaterThan(packsCheckoutIndex);
    expect(privateCheckoutIndex).toBeGreaterThan(symlinkCheckIndex);
  });
});

describe("PA-3: protectOpenTabs avoids injecting into allow-listed child frames", () => {
  test("injects into top frame only and skips allow-listed tabs", async () => {
    const insertCssCalls: unknown[] = [];
    const executeScriptCalls: unknown[] = [];
    vi.stubGlobal("chrome", {
      tabs: {
        query: vi.fn().mockResolvedValue([
          { id: 1, url: "https://forum.example/thread" },
          { id: 2, url: "https://www.irs.gov/payments" },
          { id: 3, url: "https://js.stripe.com/v3/elements" },
        ]),
      },
      scripting: {
        insertCSS: vi.fn().mockImplementation(async (details: unknown) => {
          insertCssCalls.push(details);
        }),
        executeScript: vi.fn().mockImplementation(async (details: unknown) => {
          executeScriptCalls.push(details);
        }),
      },
    });

    await protectOpenTabs();

    expect(insertCssCalls).toEqual([{ target: { tabId: 1 }, files: ["content.css"] }]);
    expect(executeScriptCalls).toEqual([{ target: { tabId: 1 }, files: ["content.js"] }]);
  });
});

describe("PA-4: authoritative tabHostname, page-context fail-closed, and packId bounds", () => {
  test("authoritativeTabHostnameOf derives hostname from sender.tab.url and rejects missing, invalid or allow-listed senders", () => {
    expect(
      authoritativeTabHostnameOf({
        tab: { url: "https://News.Example/story" } as chrome.tabs.Tab,
        url: "https://cdn.example/frame",
      }),
    ).toBe("news.example");
    expect(authoritativeTabHostnameOf({})).toBeUndefined();
    expect(authoritativeTabHostnameOf({ tab: {} as chrome.tabs.Tab })).toBeUndefined();
    expect(
      authoritativeTabHostnameOf({ tab: { url: "not-a-url" } as chrome.tabs.Tab }),
    ).toBeUndefined();
    expect(
      authoritativeTabHostnameOf({ tab: { url: "chrome://settings" } as chrome.tabs.Tab }),
    ).toBeUndefined();
    expect(
      authoritativeTabHostnameOf({
        tab: { url: "https://www.chase.com/account" } as chrome.tabs.Tab,
      }),
    ).toBeUndefined();
    expect(
      authoritativeTabHostnameOf({ tab: { url: "https://www.irs.gov/taxes" } as chrome.tabs.Tab }),
    ).toBeUndefined();
    expect(
      authoritativeTabHostnameOf({
        tab: { url: "https://shop.example/checkout" } as chrome.tabs.Tab,
        url: "https://js.stripe.com/v3/elements-inner-card.html",
      }),
    ).toBeUndefined();
  });

  test("mayProtectHere fails closed when any ancestorOrigins entry is 'null'", () => {
    const fakeTop = {};
    vi.stubGlobal("window", { top: fakeTop });
    vi.stubGlobal("location", {
      href: "https://comments.example/widget",
      ancestorOrigins: ["null"],
    });
    expect(mayProtectHere()).toBe(false);

    vi.stubGlobal("location", {
      href: "https://comments.example/widget",
      ancestorOrigins: ["https://forum.example", "null"],
    });
    expect(mayProtectHere()).toBe(false);

    vi.stubGlobal("location", {
      href: "https://comments.example/widget",
      ancestorOrigins: ["https://forum.example"],
    });
    expect(mayProtectHere()).toBe(true);
  });

  test("isAddAllowRuleMessage enforces non-empty bounded slug packId", () => {
    const validBase = {
      type: "add-allow-rule",
      term: "Red Wedding",
      fingerprint: "a1b2c3d4",
    };
    expect(isAddAllowRuleMessage({ ...validBase, packId: "game-of-thrones" })).toBe(true);
    expect(isAddAllowRuleMessage({ ...validBase, packId: "personal" })).toBe(true);
    expect(isAddAllowRuleMessage({ ...validBase, packId: "a".repeat(100) })).toBe(true);
    expect(isAddAllowRuleMessage({ ...validBase, packId: "" })).toBe(false);
    expect(isAddAllowRuleMessage({ ...validBase, packId: "a".repeat(101) })).toBe(false);
    expect(isAddAllowRuleMessage({ ...validBase, packId: "Game-Of-Thrones" })).toBe(false);
    expect(isAddAllowRuleMessage({ ...validBase, packId: "../secret" })).toBe(false);
    expect(isAddAllowRuleMessage({ ...validBase, packId: "pack_id" })).toBe(false);
  });
});
