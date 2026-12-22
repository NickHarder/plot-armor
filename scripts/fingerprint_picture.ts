/**
 * Prints the fingerprint of each picture given, as the community list of spoiler pictures writes
 * it (src/addon/meme-fingerprints.ts), for a contributor to put in a fingerprints/ file of the
 * packs repository. The pictures stay on this machine: they are read by the built add-on's own
 * code in Chromium (pipeline/picture_encoder.ts), so the fingerprint is the one the add-on makes.
 *
 *     node scripts/build_addon.ts --with-encoder-page
 *     node scripts/fingerprint_picture.ts meme.jpg still.png
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { startPictureEncoder } from "../pipeline/picture_encoder.ts";
import { isSpecificFingerprint } from "../src/addon/meme-fingerprints.ts";

const { values: options, positionals: picturePaths } = parseArgs({
  allowPositionals: true,
  options: { addon: { type: "string", default: join(import.meta.dirname, "..", "dist-addon") } },
});
if (picturePaths.length === 0) throw new Error("name at least one picture file");
const encoder = await startPictureEncoder(options.addon);
try {
  for (const picturePath of picturePaths) {
    const fingerprint = await encoder.fingerprint(new Uint8Array(readFileSync(picturePath)));
    if (fingerprint === undefined) {
      console.log(`${picturePath}: could not be read as a picture`);
    } else if (!isSpecificFingerprint(fingerprint)) {
      console.log(`${picturePath}: ${fingerprint} is too plain to list (a nearly flat picture)`);
    } else {
      console.log(`${picturePath}: ${fingerprint}`);
    }
  }
} finally {
  await encoder.close();
}
