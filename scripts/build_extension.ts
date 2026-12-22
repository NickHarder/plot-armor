/**
 * Builds the unpacked extension into dist/: one esbuild bundle per entry point (content script,
 * popup, settings page, service worker), the hand-written manifest, the popup's page and style, the content
 * stylesheet, and one stylesheet per site adapter that hides its cards until they are scanned.
 * Every pack is validated and linted first (src/packs/linters.ts), so a broken pack or a common
 * word as a strong term fails the build.
 *
 *     npm run build                    dist/, with the production public key
 *     node scripts/build_extension.ts --out dist-test --signing-public-key tests/fixtures/test-signing-public-key.json
 *     npm run build:firefox            dist-firefox/, the same files with a Firefox manifest (RL-05)
 *
 * A test build may also give the manifest a fixed key (--manifest-key, a file with "manifestKey"),
 * so its extension id is known, and name more ids of the image add-on that may ask for the active
 * terms (--companion-id), beside those of src/worker/companion-ids.json.
 *
 * The public key that verifies the daily file is compiled in; a key file without "kty" (no
 * production key yet) compiles to null, and that build downloads nothing.
 */
import { copyFileSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { build } from "esbuild";
import { loadPackWordLists, slurHashListText } from "../pipeline/word_lists.ts";
import { hiddenUntilScannedStylesheet, siteAdapters } from "../src/adapters/site-adapter.ts";
import { lintPack } from "../src/packs/linters.ts";
import { validatePack } from "../src/packs/validate.ts";
import { firefoxManifestOf } from "./firefox_manifest.ts";

const repositoryRoot = join(import.meta.dirname, "..");
const { values: buildOptions } = parseArgs({
  options: {
    out: { type: "string", default: "dist" },
    browser: { type: "string", default: "chrome" },
    "signing-public-key": {
      type: "string",
      default: "src/worker/keys/daily-signing-public-key.json",
    },
    "manifest-key": { type: "string" },
    "companion-id": { type: "string", multiple: true, default: [] },
  },
});
const distDirectory = resolve(repositoryRoot, buildOptions.out);
if (buildOptions.browser !== "chrome" && buildOptions.browser !== "firefox") {
  throw new Error(`--browser must be chrome or firefox, not ${buildOptions.browser}`);
}
const signingKeyFile: unknown = JSON.parse(
  readFileSync(join(repositoryRoot, buildOptions["signing-public-key"]), "utf8"),
);
const signingPublicKey =
  typeof signingKeyFile === "object" && signingKeyFile !== null && "kty" in signingKeyFile
    ? signingKeyFile
    : null;
const packsDirectory = join(repositoryRoot, "packs");
const companionIdsFile = JSON.parse(
  readFileSync(join(repositoryRoot, "src/worker/companion-ids.json"), "utf8"),
) as { extensionIds: string[] };
const companionExtensionIds = [...companionIdsFile.extensionIds, ...buildOptions["companion-id"]];
const manifestKeyFile = buildOptions["manifest-key"];
const manifestKey =
  manifestKeyFile === undefined
    ? undefined
    : (
        JSON.parse(readFileSync(join(repositoryRoot, manifestKeyFile), "utf8")) as {
          manifestKey: string;
        }
      ).manifestKey;

const packFileNames = readdirSync(packsDirectory).filter(
  (fileName) => fileName.endsWith(".json") && fileName !== "schema.json",
);
const packWordLists = loadPackWordLists();
const lintProblems = packFileNames.flatMap((packFileName) =>
  lintPack(
    validatePack(JSON.parse(readFileSync(join(packsDirectory, packFileName), "utf8"))),
    packWordLists,
  ),
);
if (lintProblems.length > 0) {
  throw new Error(`the packs fail their linters:\n${lintProblems.join("\n")}`);
}

rmSync(distDirectory, { recursive: true, force: true });
mkdirSync(distDirectory, { recursive: true });

/** What every bundle is built with. */
const bundleOptions = {
  bundle: true,
  format: "iife",
  target: "chrome120",
  outdir: distDirectory,
  legalComments: "none",
  logLevel: "warning",
  define: {
    DAILY_SIGNING_PUBLIC_KEY: JSON.stringify(signingPublicKey),
    COMPANION_EXTENSION_IDS: JSON.stringify(companionExtensionIds),
  },
} as const;
// The content script is read by the browser on every page, so it is built as small as it gets,
// which measured about 4 ms less a page (PF-01). The others keep their names, so that a store
// reviewer can follow them, and lose only their white space.
await build({
  ...bundleOptions,
  entryPoints: { content: join(repositoryRoot, "src/content/main.ts") },
  minify: true,
});
await build({
  ...bundleOptions,
  entryPoints: {
    popup: join(repositoryRoot, "src/popup/main.ts"),
    welcome: join(repositoryRoot, "src/popup/welcome.ts"),
    settings: join(repositoryRoot, "src/popup/settings.ts"),
    worker: join(repositoryRoot, "src/worker/main.ts"),
  },
  minifyWhitespace: true,
  minifySyntax: true,
});

const sourceManifest = JSON.parse(
  readFileSync(join(repositoryRoot, "manifest.json"), "utf8"),
) as Record<string, unknown>;
const chromeManifest =
  manifestKey === undefined ? sourceManifest : { ...sourceManifest, key: manifestKey };
writeFileSync(
  join(distDirectory, "manifest.json"),
  `${JSON.stringify(buildOptions.browser === "firefox" ? firefoxManifestOf(chromeManifest) : chromeManifest, null, 2)}\n`,
);
const staticFiles: readonly (readonly [string, string])[] = [
  ["src/popup/popup.html", "popup.html"],
  ["src/popup/popup.css", "popup.css"],
  ["src/popup/privacy.html", "privacy.html"],
  ["src/popup/welcome.html", "welcome.html"],
  ["src/popup/welcome.css", "welcome.css"],
  ["src/popup/settings.html", "settings.html"],
  ["src/popup/settings.css", "settings.css"],
  ["src/content/content.css", "content.css"],
];
for (const [sourcePath, distName] of staticFiles) {
  copyFileSync(join(repositoryRoot, sourcePath), join(distDirectory, distName));
}
// The linters' word lists, which the popup reads to check a pack file before importing it; the
// slur list only as hashes (RL-04).
mkdirSync(join(distDirectory, "word-lists"), { recursive: true });
copyFileSync(
  join(repositoryRoot, "packs/common-english-words.txt"),
  join(distDirectory, "word-lists/common-english-words.txt"),
);
writeFileSync(join(distDirectory, "word-lists/slur-hashes.txt"), slurHashListText());
mkdirSync(join(distDirectory, "icons"), { recursive: true });
for (const iconFile of readdirSync(join(repositoryRoot, "src/icons"))) {
  copyFileSync(join(repositoryRoot, "src/icons", iconFile), join(distDirectory, "icons", iconFile));
}

// One stylesheet per site adapter, which the manifest injects on that site before any DOM exists.
for (const siteAdapter of siteAdapters) {
  writeFileSync(
    join(distDirectory, `${siteAdapter.siteName}.css`),
    hiddenUntilScannedStylesheet(siteAdapter),
  );
}

console.log(
  `build: ${buildOptions.out}/ written for ${buildOptions.browser} (signing key: ${signingPublicKey === null ? "none" : "present"}), ${packFileNames.length} pack(s) validated and linted`,
);
