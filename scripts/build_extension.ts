/**
 * Builds the unpacked extension into dist/: one esbuild bundle per entry point (content script,
 * popup, service worker), the hand-written manifest, the popup's page and style, and the content
 * stylesheet. Every bundled pack is validated first, so a broken pack fails the build.
 *
 *     npm run build
 */
import { copyFileSync, mkdirSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { build } from "esbuild";
import { validatePack } from "../src/packs/validate.ts";

const repositoryRoot = join(import.meta.dirname, "..");
const distDirectory = join(repositoryRoot, "dist");
const packsDirectory = join(repositoryRoot, "packs");

const packFileNames = readdirSync(packsDirectory).filter(
  (fileName) => fileName.endsWith(".json") && fileName !== "schema.json",
);
for (const packFileName of packFileNames) {
  validatePack(JSON.parse(readFileSync(join(packsDirectory, packFileName), "utf8")));
}

rmSync(distDirectory, { recursive: true, force: true });
mkdirSync(distDirectory, { recursive: true });

await build({
  entryPoints: {
    content: join(repositoryRoot, "src/content/main.ts"),
    popup: join(repositoryRoot, "src/popup/main.ts"),
    worker: join(repositoryRoot, "src/worker/main.ts"),
  },
  bundle: true,
  format: "iife",
  target: "chrome120",
  outdir: distDirectory,
  legalComments: "none",
  logLevel: "warning",
});

const staticFiles: readonly (readonly [string, string])[] = [
  ["manifest.json", "manifest.json"],
  ["src/popup/popup.html", "popup.html"],
  ["src/popup/popup.css", "popup.css"],
  ["src/content/content.css", "content.css"],
];
for (const [sourcePath, distName] of staticFiles) {
  copyFileSync(join(repositoryRoot, sourcePath), join(distDirectory, distName));
}

console.log(`build: dist/ written, ${packFileNames.length} pack(s) validated`);
