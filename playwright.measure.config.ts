/**
 * Playwright for measurements that are not in the gate yet: PF-01, the performance eval, whose bar
 * waits for the owner (docs/audit/performance.md, PERF-05). The same unpacked test build, the same
 * routing; `npm run measure:performance` prints the numbers.
 */
import { defineConfig } from "@playwright/test";

process.env.PW_EXPERIMENTAL_SERVICE_WORKER_NETWORK_EVENTS = "1";

export default defineConfig({
  testDir: "tests/measurements",
  globalSetup: "./tests/support/build-test-extension.ts",
  workers: 1,
  timeout: 240_000,
  reporter: [["list"]],
});
