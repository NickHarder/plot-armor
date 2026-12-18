/**
 * Signs the daily payload, and the picture references, in CI (docs/ARCHITECTURE.md, TB-05): the payload's exact text and an
 * ECDSA P-256 signature over it, in one file. The private key comes from the Actions secret and
 * is never written anywhere.
 */
import type { DailyPayload } from "../src/download/daily-bundle.ts";

/** Returns the daily file: the payload's text and its signature, both as JSON strings. */
export function signDailyPayload(payload: DailyPayload, privateKey: JsonWebKey): Promise<string> {
  return signPayload(payload, privateKey);
}

/**
 * Returns a signed file for any payload: its text and its signature. The image add-on's picture
 * references are signed this way too, with the same key.
 */
export async function signPayload(payload: object, privateKey: JsonWebKey): Promise<string> {
  const payloadText = JSON.stringify(payload);
  const signingKey = await crypto.subtle.importKey(
    "jwk",
    privateKey,
    { name: "ECDSA", namedCurve: "P-256" },
    false,
    ["sign"],
  );
  const signatureBytes = new Uint8Array(
    await crypto.subtle.sign(
      { name: "ECDSA", hash: "SHA-256" },
      signingKey,
      new TextEncoder().encode(payloadText),
    ),
  );
  const signature = btoa(String.fromCharCode(...signatureBytes));
  return `${JSON.stringify({ payload: payloadText, signature }, null, 2)}\n`;
}
