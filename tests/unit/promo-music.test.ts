/**
 * The promo trailer's music (scripts/promo_music.ts): a track synthesized from code, so no one's
 * recording is used, on the same timeline as the trailer's pictures (scripts/make_promo_trailer.ts).
 * The hit lands on the frame the spoiler blurs, after a beat of silence, and the track is the same
 * on every run.
 */
import { createHash } from "node:crypto";
import { describe, expect, test } from "vitest";
import { hookText, promoTimeline, renderPromoMusic, wavFile } from "../../scripts/promo_music.ts";

const music = renderPromoMusic();

/** Returns the loudness (root mean square of both channels) between two times, in seconds. */
function loudnessBetween(startSeconds: number, endSeconds: number): number {
  const startIndex = Math.round(startSeconds * music.sampleRate);
  const endIndex = Math.round(endSeconds * music.sampleRate);
  let sumOfSquares = 0;
  for (let sampleIndex = startIndex; sampleIndex < endIndex; sampleIndex += 1) {
    sumOfSquares += (music.left[sampleIndex] ?? 0) ** 2 + (music.right[sampleIndex] ?? 0) ** 2;
  }
  return Math.sqrt(sumOfSquares / (2 * (endIndex - startIndex)));
}

describe("the promo trailer's music", () => {
  // The owner asked for 30 to 40 seconds, then gave ten more for slower pacing (2026-10-22).
  test("lasts as long as the trailer, which is 30 to 50 seconds", () => {
    expect(promoTimeline.totalSeconds).toBeGreaterThanOrEqual(30);
    expect(promoTimeline.totalSeconds).toBeLessThanOrEqual(50);
    expect(music.left.length).toBe(promoTimeline.totalSeconds * music.sampleRate);
    expect(music.right.length).toBe(music.left.length);
  });

  test("is loud but never clips", () => {
    let peak = 0;
    for (const channel of [music.left, music.right]) {
      for (const sample of channel) peak = Math.max(peak, Math.abs(sample));
    }
    expect(peak).toBeLessThanOrEqual(0.9);
    expect(peak).toBeGreaterThan(0.5);
  });

  test("goes quiet just before the spoiler blurs, and hits when it does", () => {
    const silenceBefore = loudnessBetween(
      promoTimeline.blurSeconds - 0.04,
      promoTimeline.blurSeconds,
    );
    const hit = loudnessBetween(promoTimeline.blurSeconds, promoTimeline.blurSeconds + 0.1);
    expect(hit).toBeGreaterThan(4 * silenceBefore);
  });

  test("drops the beat after the hit, and ends quietly", () => {
    const afterHit = loudnessBetween(
      promoTimeline.dropSeconds - 0.4,
      promoTimeline.dropSeconds - 0.2,
    );
    const drop = loudnessBetween(promoTimeline.dropSeconds, promoTimeline.dropSeconds + 0.2);
    expect(drop).toBeGreaterThan(2 * afterHit);
    const lastMoment = loudnessBetween(
      promoTimeline.totalSeconds - 0.05,
      promoTimeline.totalSeconds,
    );
    expect(lastMoment).toBeLessThan(0.01);
  });

  test("types the hook one character at a time, the last one on the blur", () => {
    const characterSeconds = promoTimeline.typedCharacterSeconds;
    expect(characterSeconds).toHaveLength(hookText.length);
    for (let characterIndex = 1; characterIndex < characterSeconds.length; characterIndex += 1) {
      expect(characterSeconds[characterIndex]).toBeGreaterThan(
        characterSeconds[characterIndex - 1] ?? Number.POSITIVE_INFINITY,
      );
    }
    expect(characterSeconds[0]).toBeGreaterThan(0);
    expect(characterSeconds.at(-1)).toBe(promoTimeline.blurSeconds);
  });

  test("is the same on every run", () => {
    const fingerprint = (file: Buffer): string => createHash("sha256").update(file).digest("hex");
    expect(fingerprint(wavFile(renderPromoMusic()))).toBe(fingerprint(wavFile(music)));
  }, 30_000); // it makes the whole track a second time, which a busy CI machine does slowly

  test("is written as a 16-bit stereo WAV file", () => {
    const file = wavFile(music);
    expect(file.toString("ascii", 0, 4)).toBe("RIFF");
    expect(file.toString("ascii", 8, 12)).toBe("WAVE");
    expect(file.readUInt16LE(22)).toBe(2);
    expect(file.readUInt32LE(24)).toBe(music.sampleRate);
    expect(file.readUInt16LE(34)).toBe(16);
    expect(file.readUInt32LE(40)).toBe(music.left.length * 4);
    expect(file.length).toBe(44 + music.left.length * 4);
  });
});
