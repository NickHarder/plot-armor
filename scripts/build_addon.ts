/**
 * Builds Plot Armor Images, the image add-on (docs/ARCHITECTURE.md, "The image add-on"), into
 * dist-addon/: one esbuild bundle per entry point (content script, worker, offscreen reader,
 * popup), its manifest, pages and stylesheets, Plot Armor's icons, and the text reader's files
 * from node_modules (Tesseract.js's worker, the LSTM builds of its WebAssembly core and the English
 * model), so the add-on downloads nothing while browsing.
 *
 *     node scripts/build_addon.ts                                  dist-addon/, for the store
 *     node scripts/build_addon.ts --out dist-addon-test --manifest-key tests/fixtures/test-manifest-key-image-addon.json --plot-armor-id <test id>
 *
 * The add-on asks Plot Armor by its Chrome Web Store id unless --plot-armor-id names another.
 */
import { copyFileSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { build } from "esbuild";

/** Plot Armor's id on the Chrome Web Store. */
const publishedPlotArmorId = "lgadnhmifdlafjompobnbaoogfjcjnej";

const repositoryRoot = join(import.meta.dirname, "..");
const { values: buildOptions } = parseArgs({
  options: {
    out: { type: "string", default: "dist-addon" },
    "manifest-key": { type: "string" },
    "plot-armor-id": { type: "string", default: publishedPlotArmorId },
  },
});
const distDirectory = resolve(repositoryRoot, buildOptions.out);
const addonSourceDirectory = join(repositoryRoot, "src/addon");
if (!/^[a-p]{32}$/.test(buildOptions["plot-armor-id"])) {
  throw new Error(`--plot-armor-id must be an extension id, not ${buildOptions["plot-armor-id"]}`);
}

rmSync(distDirectory, { recursive: true, force: true });
mkdirSync(distDirectory, { recursive: true });

await build({
  entryPoints: {
    content: join(addonSourceDirectory, "content.ts"),
    worker: join(addonSourceDirectory, "worker.ts"),
    offscreen: join(addonSourceDirectory, "offscreen.ts"),
    popup: join(addonSourceDirectory, "popup.ts"),
  },
  bundle: true,
  format: "iife",
  platform: "browser",
  target: "chrome120",
  outdir: distDirectory,
  legalComments: "none",
  logLevel: "warning",
  define: { PLOT_ARMOR_EXTENSION_ID: JSON.stringify(buildOptions["plot-armor-id"]) },
});

const sourceManifest = JSON.parse(
  readFileSync(join(addonSourceDirectory, "manifest.json"), "utf8"),
) as Record<string, unknown>;
const manifestKeyFile = buildOptions["manifest-key"];
const builtManifest =
  manifestKeyFile === undefined
    ? sourceManifest
    : {
        ...sourceManifest,
        key: (
          JSON.parse(readFileSync(join(repositoryRoot, manifestKeyFile), "utf8")) as {
            manifestKey: string;
          }
        ).manifestKey,
      };
writeFileSync(join(distDirectory, "manifest.json"), `${JSON.stringify(builtManifest, null, 2)}\n`);

for (const pageFile of [
  "offscreen.html",
  "popup.html",
  "popup.css",
  "privacy.html",
  "images.css",
  "hide-until-read.css",
]) {
  copyFileSync(join(addonSourceDirectory, pageFile), join(distDirectory, pageFile));
}
mkdirSync(join(distDirectory, "icons"), { recursive: true });
for (const iconFile of readdirSync(join(repositoryRoot, "src/icons"))) {
  copyFileSync(join(repositoryRoot, "src/icons", iconFile), join(distDirectory, "icons", iconFile));
}

// The text reader: its worker script, the LSTM-only builds of its core (it picks the one the
// browser's WebAssembly supports) and the English model, with their licences.
const modulesDirectory = join(repositoryRoot, "node_modules");
mkdirSync(join(distDirectory, "ocr/core"), { recursive: true });
mkdirSync(join(distDirectory, "ocr/lang"), { recursive: true });
copyFileSync(
  join(modulesDirectory, "tesseract.js/dist/worker.min.js"),
  join(distDirectory, "ocr/worker.min.js"),
);
for (const coreFile of [
  "tesseract-core-lstm.wasm.js",
  "tesseract-core-simd-lstm.wasm.js",
  "tesseract-core-relaxedsimd-lstm.wasm.js",
]) {
  copyFileSync(
    join(modulesDirectory, "tesseract.js-core", coreFile),
    join(distDirectory, "ocr/core", coreFile),
  );
}
copyFileSync(
  join(modulesDirectory, "@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz"),
  join(distDirectory, "ocr/lang/eng.traineddata.gz"),
);
copyFileSync(
  join(modulesDirectory, "tesseract.js/LICENSE.md"),
  join(distDirectory, "ocr/LICENSE-tesseract.js.txt"),
);
copyFileSync(
  join(modulesDirectory, "tesseract.js-core/LICENSE"),
  join(distDirectory, "ocr/LICENSE-tesseract-core.txt"),
);

console.log(
  `build: ${buildOptions.out}/ written (asks Plot Armor at ${buildOptions["plot-armor-id"]})`,
);
