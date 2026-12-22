/** The stylesheet a shadow root is given says what the page's own does: one blur, everywhere. */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "vitest";
import { shadowRootStyle } from "../../src/content/shadow-roots.ts";

test("a shadow root's blur has the rules of content.css", () => {
  const pageStyle = readFileSync(
    join(import.meta.dirname, "../../src/content/content.css"),
    "utf8",
  );
  expect(shadowRootStyle.trim()).toBe(pageStyle.replace(/\/\*[\s\S]*?\*\//g, "").trim());
});
