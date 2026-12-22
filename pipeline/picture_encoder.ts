/**
 * The add-on's picture encoder, run outside the add-on: the built add-on's folder is served from
 * this machine and its picture-encoder-page.html is opened in Chromium, so the pipeline and the
 * golden pages compute vectors with exactly the code and files the add-on reads pictures with.
 */
import { readFileSync } from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { extname, join, normalize } from "node:path";
import { chromium } from "@playwright/test";

/** A running encoder. */
export interface RunningPictureEncoder {
  /** Returns a picture's vector, encoded as the references file carries it. */
  encode(pictureBytes: Uint8Array): Promise<string>;
  /** Returns a picture's fingerprint, as the community list writes it; undefined if unreadable. */
  fingerprint(pictureBytes: Uint8Array): Promise<string | undefined>;
  /** Stops the browser and the server. */
  close(): Promise<void>;
}

const contentTypes: Readonly<Record<string, string>> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript",
  ".mjs": "text/javascript",
  ".wasm": "application/wasm",
  ".onnx": "application/octet-stream",
};

/** Starts the encoder over a folder scripts/build_addon.ts built with --with-encoder-page. */
export async function startPictureEncoder(
  builtAddonDirectory: string,
  chromiumExecutablePath?: string,
): Promise<RunningPictureEncoder> {
  const server = createServer((request, response) => {
    const requestedPath = normalize((request.url ?? "/").split("?")[0] ?? "/");
    if (requestedPath.includes("..")) {
      response.writeHead(400).end();
      return;
    }
    try {
      const fileBytes = readFileSync(join(builtAddonDirectory, requestedPath));
      response.writeHead(200, {
        "content-type": contentTypes[extname(requestedPath)] ?? "application/octet-stream",
      });
      response.end(fileBytes);
    } catch {
      response.writeHead(404).end();
    }
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as AddressInfo;
  // The full Chromium, as the golden pages run it, rather than the headless shell.
  const browser = await chromium.launch(
    chromiumExecutablePath === undefined
      ? { channel: "chromium" }
      : { executablePath: chromiumExecutablePath },
  );
  const page = await browser.newPage();
  await page.goto(`http://127.0.0.1:${port}/picture-encoder-page.html`);
  return {
    encode(pictureBytes: Uint8Array): Promise<string> {
      const pictureBase64 = Buffer.from(pictureBytes).toString("base64");
      return page.evaluate(
        (base64) =>
          (
            globalThis as unknown as { encodePictureBytes(base64: string): Promise<string> }
          ).encodePictureBytes(base64),
        pictureBase64,
      );
    },
    fingerprint(pictureBytes: Uint8Array): Promise<string | undefined> {
      const pictureBase64 = Buffer.from(pictureBytes).toString("base64");
      return page.evaluate(
        (base64) =>
          (
            globalThis as unknown as {
              fingerprintPictureBytes(base64: string): Promise<string | undefined>;
            }
          ).fingerprintPictureBytes(base64),
        pictureBase64,
      );
    },
    async close(): Promise<void> {
      await browser.close();
      server.close();
    },
  };
}
