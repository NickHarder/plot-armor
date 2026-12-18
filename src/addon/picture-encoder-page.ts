/**
 * The picture encoder as a page (picture-encoder-page.html in the built add-on): the pipeline
 * (pipeline/picture_references.ts) and the golden pages serve the built add-on's folder over
 * http, open this page in Chromium and call encodePictureBytes, so the reference vectors come from
 * exactly the code and files the add-on reads pictures with.
 */
import { createPictureEmbedder, type PictureEmbedder } from "./picture-embedding.ts";
import { encodeVector } from "./picture-references.ts";

let embedder: Promise<PictureEmbedder> | undefined; // loaded on the first picture

/** Returns a picture's vector, encoded as the references file carries it, from its bytes in base64. */
async function encodePictureBytes(pictureBase64: string): Promise<string> {
  embedder ??= createPictureEmbedder(
    "picture/encoder.onnx",
    new URL("picture/", location.href).href,
  );
  const pictureBytes = Uint8Array.from(atob(pictureBase64), (character) => character.charCodeAt(0));
  const picture = await createImageBitmap(new Blob([pictureBytes]));
  const vector = await (await embedder).embed(picture);
  picture.close();
  return encodeVector(vector);
}

Object.assign(globalThis, { encodePictureBytes });
