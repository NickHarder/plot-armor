/**
 * Playwright runs the golden pages in Chromium with the unpacked extension from dist/ loaded. Pages
 * are served from committed files through request routing, so nothing reaches the network.
 */
import { defineConfig } from "@playwright/test";

// Requests made by the extension's service worker reach the request log only with this set.
process.env.PW_EXPERIMENTAL_SERVICE_WORKER_NETWORK_EVENTS = "1";

export default defineConfig({
  testDir: "tests/golden",
  workers: 1,
  timeout: 30_000,
  reporter: [["list"]],
});
