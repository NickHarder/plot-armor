/**
 * Audit probe, not product code: what a Manifest V3 content script at `document_start` can do in
 * Chromium before the page paints, and what the page itself can see of it.
 *
 * It writes a throwaway test extension to a temporary directory, serves a local page that streams a
 * spoiler line and then stalls for two seconds, loads the extension unpacked in Playwright's
 * Chromium, and prints one JSON report. Run from the repository's root:
 *
 *     NODE_PATH=$(npm root -g) node docs/audit/probes/mv3_document_start_probe.ts
 *
 * Findings ARCH-01, ARCH-08 and SEC-01 in docs/audit/ cite its output.
 */
import { createRequire } from "node:module";
import { mkdtempSync, writeFileSync } from "node:fs";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { AddressInfo } from "node:net";

/** The few Playwright calls this probe makes, typed here because the package is global, not a dependency. */
interface ProbePage {
  goto(url: string, options: { waitUntil: string }): Promise<unknown>;
  waitForTimeout(milliseconds: number): Promise<void>;
  evaluate<Result>(pageFunction: string): Promise<Result>;
  on(event: "console", listener: (message: { text(): string }) => void): void;
}
interface ProbeContext {
  newPage(): Promise<ProbePage>;
  serviceWorkers(): Array<{ evaluate<Result>(workerFunction: string): Promise<Result> }>;
  waitForEvent(event: string): Promise<{ evaluate<Result>(workerFunction: string): Promise<Result> }>;
  close(): Promise<void>;
}
interface PlaywrightModule {
  chromium: {
    launchPersistentContext(userDataDir: string, options: Record<string, unknown>): Promise<ProbeContext>;
  };
}

const requireFromProbe = createRequire(import.meta.url);
const playwright: PlaywrightModule = requireFromProbe("playwright"); // global install, found through NODE_PATH

const extensionDirectory: string = mkdtempSync(join(tmpdir(), "audit-mv3-extension-"));
const profileDirectory: string = mkdtempSync(join(tmpdir(), "audit-mv3-profile-"));

const probeManifest = {
  manifest_version: 3,
  name: "audit probe",
  version: "0.0.1",
  permissions: ["storage"],
  background: { service_worker: "worker.js" },
  content_scripts: [
    { matches: ["<all_urls>"], js: ["content.js"], css: ["early.css"], run_at: "document_start" },
  ],
};
writeFileSync(join(extensionDirectory, "manifest.json"), JSON.stringify(probeManifest, null, 2));
writeFileSync(join(extensionDirectory, "worker.js"), "self.addEventListener('install', () => {});\n");
// The manifest's CSS hides a marked container from the first style computation.
writeFileSync(join(extensionDirectory, "early.css"), ".audit-feed { visibility: hidden; }\n");
// The content script records what exists at document_start, then blurs any paragraph naming the
// term inside a MutationObserver callback, marking it with a class and a data attribute.
writeFileSync(
  join(extensionDirectory, "content.js"),
  `
const stateAtDocumentStart = {
  readyState: document.readyState,
  hasDocumentElement: document.documentElement !== null,
  hasHead: document.head !== null,
  hasBody: document.body !== null,
  storageQuotaBytes: chrome.storage.local.QUOTA_BYTES,
};
console.log("AUDIT_STATE " + JSON.stringify(stateAtDocumentStart));
const blurStyle = document.createElement("style");
blurStyle.textContent = ".audit-blurred { filter: blur(8px); }";
document.documentElement.appendChild(blurStyle);
const spoilerObserver = new MutationObserver((mutationRecords) => {
  for (const mutationRecord of mutationRecords) {
    for (const addedNode of mutationRecord.addedNodes) {
      if (addedNode.nodeType === 1 && addedNode.matches("p") && /red wedding/i.test(addedNode.textContent || "")) {
        addedNode.classList.add("audit-blurred");
        addedNode.setAttribute("data-audit-term", "Red Wedding");
      }
    }
  }
});
spoilerObserver.observe(document.documentElement, { childList: true, subtree: true });
`,
);

/** Streams the spoiler paragraph, then holds the response open so a probe can look mid-parse. */
function serveStreamingPage(_request: IncomingMessage, response: ServerResponse): void {
  response.writeHead(200, { "content-type": "text/html; charset=utf-8" });
  response.write("<!doctype html><html><head><title>probe</title></head><body>");
  response.write('<div class="audit-feed"><p id="feed-line">Feed item, hidden by the manifest CSS</p></div>');
  response.write('<p id="spoiler-line">They all died at the Red Wedding</p>');
  response.write('<p id="innocent-line">I got lunch</p>' + " ".repeat(4096));
  setTimeout(() => {
    response.end("<p>end</p></body></html>");
  }, 2000);
}

const localServer = createServer(serveStreamingPage);
await new Promise<void>((resolveListen) => localServer.listen(0, "127.0.0.1", resolveListen));
const localPort: number = (localServer.address() as AddressInfo).port;

const browserContext: ProbeContext = await playwright.chromium.launchPersistentContext(profileDirectory, {
  headless: true,
  channel: "chromium", // the headless shell does not load extensions; the full build does
  args: [`--disable-extensions-except=${extensionDirectory}`, `--load-extension=${extensionDirectory}`],
});
const extensionWorkers = browserContext.serviceWorkers();
const extensionWorker = extensionWorkers.length > 0 ? extensionWorkers[0] : await browserContext.waitForEvent("serviceworker");
const workerStorageQuotaBytes: number = await extensionWorker.evaluate<number>("chrome.storage.local.QUOTA_BYTES");

const probePage: ProbePage = await browserContext.newPage();
const consoleLines: string[] = [];
probePage.on("console", (message) => consoleLines.push(message.text()));
await probePage.goto(`http://127.0.0.1:${localPort}/`, { waitUntil: "commit" });
await probePage.waitForTimeout(1000); // the response is still streaming: the parser has not finished

const midParseObservation = await probePage.evaluate<Record<string, unknown>>(`(() => ({
  readyStateMidParse: document.readyState,
  spoilerFilter: getComputedStyle(document.getElementById("spoiler-line")).filter,
  innocentFilter: getComputedStyle(document.getElementById("innocent-line")).filter,
  feedVisibility: getComputedStyle(document.querySelector(".audit-feed")).visibility,
  pageWorldSeesClass: document.getElementById("spoiler-line").className,
  pageWorldSeesTermAttribute: document.getElementById("spoiler-line").getAttribute("data-audit-term"),
  pageWorldSeesChromeRuntime: typeof globalThis.chrome !== "undefined" && typeof globalThis.chrome.runtime !== "undefined" && typeof globalThis.chrome.runtime.id === "string",
  firstPaintEntries: performance.getEntriesByType("paint").map((paintEntry) => paintEntry.name),
}))()`);

const stateLine: string | undefined = consoleLines.find((consoleLine) => consoleLine.startsWith("AUDIT_STATE "));
const probeReport = {
  chromiumUserAgent: await probePage.evaluate<string>("navigator.userAgent"),
  stateAtDocumentStart: stateLine === undefined ? null : JSON.parse(stateLine.slice("AUDIT_STATE ".length)),
  workerStorageQuotaBytes,
  midParseObservation,
};
console.log(JSON.stringify(probeReport, null, 2));
await browserContext.close();
localServer.close();
