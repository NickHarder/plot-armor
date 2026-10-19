/**
 * Makes the ECDSA P-256 key pair that signs the daily file (docs/ARCHITECTURE.md, TB-05).
 *
 *     node scripts/make_signing_key.ts          the production pair, run once by the owner:
 *                                               writes the public key into the extension
 *                                               (src/worker/keys/daily-signing-public-key.json) and
 *                                               prints the private key, which goes into the
 *                                               repository's Actions secret PLOT_ARMOR_SIGNING_KEY
 *                                               and nowhere else
 *     node scripts/make_signing_key.ts --test   the test pair for the golden pages (tests/fixtures/),
 *                                               which signs nothing but test fixtures
 */
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { parseArgs } from "node:util";

const repositoryRoot = join(import.meta.dirname, "..");

/**
 * Returns a key as the repository's formatter writes JSON: two-space indents, with a short list of
 * strings ("key_ops": ["verify"]) kept on one line, so the committed key passes `make gate`.
 */
function formattedKeyText(key: unknown): string {
  const indentedText = JSON.stringify(key, null, 2);
  const listsOnOneLine = indentedText.replace(
    /\[([^[\]{}]+)\]/g,
    (_list, contents: string) =>
      `[${contents
        .split(",")
        .map((item) => item.trim())
        .join(", ")}]`,
  );
  return `${listsOnOneLine}\n`;
}
const { values: options } = parseArgs({ options: { test: { type: "boolean", default: false } } });

const keyPair = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, [
  "sign",
  "verify",
]);
const publicKey = await crypto.subtle.exportKey("jwk", keyPair.publicKey);
const privateKey = await crypto.subtle.exportKey("jwk", keyPair.privateKey);

if (options.test) {
  writeFileSync(
    join(repositoryRoot, "tests/fixtures/test-signing-public-key.json"),
    formattedKeyText(publicKey),
  );
  writeFileSync(
    join(repositoryRoot, "tests/fixtures/test-signing-private-key.json"),
    formattedKeyText({
      purpose: "test fixtures only; never trusted by a released extension",
      ...privateKey,
    }),
  );
  console.log("make_signing_key: test key pair written to tests/fixtures/");
} else {
  writeFileSync(
    join(repositoryRoot, "src/worker/keys/daily-signing-public-key.json"),
    formattedKeyText(publicKey),
  );
  console.log(
    "make_signing_key: public key written to src/worker/keys/daily-signing-public-key.json (commit it).",
  );
  console.log(
    "Add this private key as the repository secret PLOT_ARMOR_SIGNING_KEY, then clear your terminal:\n",
  );
  console.log(JSON.stringify(privateKey));
}
