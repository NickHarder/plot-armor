/** Vitest runs the unit tests only; whole pages run in Playwright (playwright.config.ts). */
import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["tests/unit/**/*.test.ts"],
  },
});
