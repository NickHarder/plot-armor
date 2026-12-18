/**
 * The picture embedder (docs/ARCHITECTURE.md, "The image add-on", picture match): OpenAI's CLIP
 * ViT-B/32 image encoder (MIT licence; the int8 ONNX export of Xenova/clip-vit-base-patch32),
 * run by ONNX Runtime Web's WebAssembly backend, turns a picture into 512 numbers whose direction
 * says what it shows. The add-on's offscreen document and the pipeline's page (which computes the
 * reference vectors in Chromium) run this same code, so their vectors agree.
 */
import * as onnxRuntime from "onnxruntime-web/wasm";

/** How many numbers a picture's vector has. */
export const embeddingDimensionCount = 512;
/** The side, in pixels, of the square the encoder reads. */
export const encoderInputSidePixels = 224;
/** CLIP's per-channel mean and spread, for red, green and blue, from its preprocessor. */
const channelMeans = [0.48145466, 0.4578275, 0.40821073] as const;
const channelSpreads = [0.26862954, 0.26130258, 0.27577711] as const;

/** A picture that can be drawn on a canvas, with its size. */
export type DrawablePicture = CanvasImageSource & {
  readonly width: number;
  readonly height: number;
};

/** A loaded encoder. */
export interface PictureEmbedder {
  /** Returns the picture's vector, of unit length. */
  embed(picture: DrawablePicture): Promise<Float32Array>;
}

/**
 * Returns the encoder's input for a picture: CLIP's own preparation, the shortest side scaled to
 * 224 and the centre cropped to a square, then each channel normalised, laid out channel by
 * channel.
 */
export function encoderInputOf(picture: DrawablePicture): Float32Array {
  const squareSidePixels = Math.min(picture.width, picture.height);
  const cropLeftPixels = Math.floor((picture.width - squareSidePixels) / 2);
  const cropTopPixels = Math.floor((picture.height - squareSidePixels) / 2);
  const inputCanvas = new OffscreenCanvas(encoderInputSidePixels, encoderInputSidePixels);
  const drawingContext = inputCanvas.getContext("2d", { willReadFrequently: true });
  if (drawingContext === null) throw new Error("no 2D canvas to prepare the picture on");
  drawingContext.imageSmoothingEnabled = true;
  drawingContext.imageSmoothingQuality = "high";
  drawingContext.drawImage(
    picture,
    cropLeftPixels,
    cropTopPixels,
    squareSidePixels,
    squareSidePixels,
    0,
    0,
    encoderInputSidePixels,
    encoderInputSidePixels,
  );
  const rgbaValues = drawingContext.getImageData(
    0,
    0,
    encoderInputSidePixels,
    encoderInputSidePixels,
  ).data;
  const pixelCount = encoderInputSidePixels * encoderInputSidePixels;
  const encoderInput = new Float32Array(3 * pixelCount);
  for (let pixelIndex = 0; pixelIndex < pixelCount; pixelIndex += 1) {
    for (let channelIndex = 0; channelIndex < 3; channelIndex += 1) {
      const channelValue = (rgbaValues[pixelIndex * 4 + channelIndex] ?? 0) / 255;
      encoderInput[channelIndex * pixelCount + pixelIndex] =
        (channelValue - (channelMeans[channelIndex] ?? 0)) / (channelSpreads[channelIndex] ?? 1);
    }
  }
  return encoderInput;
}

/** Returns a vector scaled to unit length. */
export function unitLengthOf(vector: Float32Array): Float32Array {
  const length = Math.hypot(...vector);
  return length === 0 ? vector : vector.map((value) => value / length);
}

/**
 * Loads the encoder from the model file's address, with ONNX Runtime's WebAssembly files read from
 * a directory of the extension (or the pipeline's page), on one thread.
 */
export async function createPictureEmbedder(
  modelAddress: string,
  runtimeFilesDirectory: string,
): Promise<PictureEmbedder> {
  onnxRuntime.env.wasm.wasmPaths = runtimeFilesDirectory;
  onnxRuntime.env.wasm.numThreads = 1;
  const session = await onnxRuntime.InferenceSession.create(modelAddress, {
    executionProviders: ["wasm"],
  });
  return {
    async embed(picture: DrawablePicture): Promise<Float32Array> {
      const inputTensor = new onnxRuntime.Tensor("float32", encoderInputOf(picture), [
        1,
        3,
        encoderInputSidePixels,
        encoderInputSidePixels,
      ]);
      const outputs = await session.run({ pixel_values: inputTensor });
      const imageEmbeds = outputs.image_embeds;
      if (imageEmbeds === undefined) throw new Error("the encoder gave no image_embeds");
      return unitLengthOf(Float32Array.from(imageEmbeds.data as Float32Array));
    },
  };
}
