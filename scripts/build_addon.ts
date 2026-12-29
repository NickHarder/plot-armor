/**
 * Builds Plot Armor Images, the image add-on (docs/ARCHITECTURE.md, "The image add-on"), into
 * dist-addon/: one esbuild bundle per entry point (content script, worker, offscreen reader,
 * popup), its manifest, pages and stylesheets, its own icons, and the text reader's files
 * from node_modules (Tesseract.js's worker, the LSTM builds of its WebAssembly core and the English
 * model), and the picture matcher's files: ONNX Runtime Web's WebAssembly and CLIP's image encoder,
 * downloaded once from Hugging Face at a pinned revision, checked against its SHA-256 and kept in
 * .cache/models/. So the add-on downloads no code and no model while browsing.
 *
 *     node scripts/build_addon.ts                                  dist-addon/, for the store
 *     node scripts/build_addon.ts --out dist-addon-test --manifest-key tests/fixtures/test-manifest-key-image-addon.json --plot-armor-id <test id>
 *
 * --with-encoder-page adds the page the weekly pipeline makes the picture references with
 * (pipeline/picture_encoder.ts); the store's build leaves it out.
 *
 * The add-on asks Plot Armor by its Chrome Web Store id unless --plot-armor-id names another.
 */
import { createHash } from "node:crypto";
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { build } from "esbuild";
import { allowListMatchPatterns } from "../src/content/allow-list.ts";

/** The picture encoder: CLIP ViT-B/32's image half, int8, at a pinned revision (MIT licence). */
export const pictureEncoderModel = {
  address:
    "https://huggingface.co/Xenova/clip-vit-base-patch32/resolve/6b7c523703ae26e39be4b03774966f8571c7f523/onnx/vision_model_quantized.onnx",
  sha256: "583fd1110a514667812fee7d684952aaf82a99b959760c8d7dca7e0ab9839299",
  fileName: "clip-vit-base-patch32-vision-int8.onnx",
} as const;

/** Returns the encoder's path in .cache/models/, downloading and checking it the first time. */
export async function cachedPictureEncoderPath(repositoryRootPath: string): Promise<string> {
  const cacheDirectory = join(repositoryRootPath, ".cache", "models");
  const cachedPath = join(cacheDirectory, pictureEncoderModel.fileName);
  if (!existsSync(cachedPath)) {
    const response = await fetch(pictureEncoderModel.address);
    if (!response.ok)
      throw new Error(`the picture encoder could not be downloaded: ${response.status}`);
    mkdirSync(cacheDirectory, { recursive: true });
    writeFileSync(cachedPath, Buffer.from(await response.arrayBuffer()));
  }
  const fileHash = createHash("sha256").update(readFileSync(cachedPath)).digest("hex");
  if (fileHash !== pictureEncoderModel.sha256) {
    rmSync(cachedPath);
    throw new Error("the picture encoder's SHA-256 is not the pinned one; it was removed");
  }
  return cachedPath;
}

/** Plot Armor's id on the Chrome Web Store. */
const publishedPlotArmorId = "lgadnhmifdlafjompobnbaoogfjcjnej";

const repositoryRoot = join(import.meta.dirname, "..");
const { values: buildOptions } = parseArgs({
  options: {
    out: { type: "string", default: "dist-addon" },
    "manifest-key": { type: "string" },
    "with-encoder-page": { type: "boolean", default: false },
    "allow-loopback-pictures": { type: "boolean", default: false },
    "plot-armor-id": { type: "string", default: publishedPlotArmorId },
    "signing-public-key": {
      type: "string",
      default: "src/worker/keys/daily-signing-public-key.json",
    },
  },
});
const distDirectory = resolve(repositoryRoot, buildOptions.out);
const addonSourceDirectory = join(repositoryRoot, "src/addon");
if (!/^[a-p]{32}$/.test(buildOptions["plot-armor-id"])) {
  throw new Error(`--plot-armor-id must be an extension id, not ${buildOptions["plot-armor-id"]}`);
}

// The daily file's public key also verifies the picture references; a key file without "kty"
// compiles to null, and that build downloads no references.
const signingKeyFile: unknown = JSON.parse(
  readFileSync(join(repositoryRoot, buildOptions["signing-public-key"]), "utf8"),
);
const signingPublicKey =
  typeof signingKeyFile === "object" && signingKeyFile !== null && "kty" in signingKeyFile
    ? signingKeyFile
    : null;

rmSync(distDirectory, { recursive: true, force: true });
mkdirSync(distDirectory, { recursive: true });

await build({
  entryPoints: {
    content: join(addonSourceDirectory, "content.ts"),
    worker: join(addonSourceDirectory, "worker.ts"),
    offscreen: join(addonSourceDirectory, "offscreen.ts"),
    popup: join(addonSourceDirectory, "popup.ts"),
    ...(buildOptions["with-encoder-page"]
      ? { "picture-encoder-page": join(addonSourceDirectory, "picture-encoder-page.ts") }
      : {}),
  },
  bundle: true,
  minifyWhitespace: true,
  minifySyntax: true,
  format: "iife",
  platform: "browser",
  target: "chrome120",
  outdir: distDirectory,
  legalComments: "none",
  logLevel: "warning",
  define: {
    PLOT_ARMOR_EXTENSION_ID: JSON.stringify(buildOptions["plot-armor-id"]),
    DAILY_SIGNING_PUBLIC_KEY: JSON.stringify(signingPublicKey),
    ALLOW_LOOPBACK_PICTURES: JSON.stringify(buildOptions["allow-loopback-pictures"]),
  },
});

const sourceManifest = JSON.parse(
  readFileSync(join(addonSourceDirectory, "manifest.json"), "utf8"),
) as Record<string, unknown>;
// The sites Plot Armor never reads (banks, email, editors) are left out of every content script.
const contentScripts = (sourceManifest.content_scripts as Record<string, unknown>[]).map(
  (contentScript) => ({ ...contentScript, exclude_matches: allowListMatchPatterns }),
);
sourceManifest.content_scripts = contentScripts;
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
  "privacy.css",
  "images.css",
  "hide-until-read.css",
  ...(buildOptions["with-encoder-page"] ? ["picture-encoder-page.html"] : []),
]) {
  copyFileSync(join(addonSourceDirectory, pageFile), join(distDirectory, pageFile));
}
mkdirSync(join(distDirectory, "icons"), { recursive: true });
// The add-on's own icons (scripts/make_addon_icons.ts): Plot Armor's shield, holding a picture.
for (const iconFile of readdirSync(join(addonSourceDirectory, "icons"))) {
  copyFileSync(
    join(addonSourceDirectory, "icons", iconFile),
    join(distDirectory, "icons", iconFile),
  );
}

// The text reader: its worker script, the LSTM-only builds of its core and the English model, with
// their licences. It picks the core the processor supports: every Chrome from 114 on that has SIMD
// has relaxed SIMD too, so the build between that one and the plain one is never asked for.
const modulesDirectory = join(repositoryRoot, "node_modules");
mkdirSync(join(distDirectory, "ocr/core"), { recursive: true });
mkdirSync(join(distDirectory, "ocr/lang"), { recursive: true });
copyFileSync(
  join(modulesDirectory, "tesseract.js/dist/worker.min.js"),
  join(distDirectory, "ocr/worker.min.js"),
);
for (const coreFile of ["tesseract-core-lstm.wasm.js", "tesseract-core-relaxedsimd-lstm.wasm.js"]) {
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

// The picture matcher: ONNX Runtime Web's single-threaded WebAssembly and the encoder.
mkdirSync(join(distDirectory, "picture"), { recursive: true });
for (const runtimeFile of ["ort-wasm-simd-threaded.wasm", "ort-wasm-simd-threaded.mjs"]) {
  copyFileSync(
    join(modulesDirectory, "onnxruntime-web/dist", runtimeFile),
    join(distDirectory, "picture", runtimeFile),
  );
}
copyFileSync(
  await cachedPictureEncoderPath(repositoryRoot),
  join(distDirectory, "picture/encoder.onnx"),
);

console.log(
  `build: ${buildOptions.out}/ written (asks Plot Armor at ${buildOptions["plot-armor-id"]})`,
);
