/**
 * What the promo scripts share (scripts/promo_cuts.ts): the hook's typing and the music each cut
 * plays (scripts/family_music.ts), a track synthesized from code, so no one's recording is used.
 */
import { createHash } from "node:crypto";
import { describe, expect, test } from "vitest";
import { promoMusicWav } from "../../scripts/family_music.ts";
import {
  cutFormats,
  hookText,
  musicPlanOf,
  onStage,
  typingSchedule,
} from "../../scripts/promo_cuts.ts";

const shortPlan = musicPlanOf({
  ...cutFormats.wideShort,
  subtractSeconds: 4.5,
  sceneSeconds: { hook: [0, 4], fix: [4, 10], close: [10, 15] },
});
const wavHeaderBytes = 44;

describe("the hook's typing", () => {
  test("types one character at a time, the last one when asked", () => {
    const characterSeconds = typingSchedule(3.3);
    expect(characterSeconds).toHaveLength(hookText.length);
    expect(characterSeconds[0]).toBeGreaterThan(0);
    expect(characterSeconds.at(-1)).toBeCloseTo(3.3);
    for (let characterIndex = 1; characterIndex < characterSeconds.length; characterIndex += 1) {
      expect(characterSeconds[characterIndex]).toBeGreaterThan(
        characterSeconds[characterIndex - 1] ?? Number.POSITIVE_INFINITY,
      );
    }
  });
});

describe("the music", () => {
  test("starts its full groove on the first beat after the blade, and closes with the end card", () => {
    expect(shortPlan.subtractSeconds).toBe(4.5);
    expect(shortPlan.fixSeconds).toBe(5.5);
    expect(shortPlan.closeSeconds).toBe(10);
  });

  test("lasts as long as its cut, is loud, never clips, ends quietly and is the same on every run", () => {
    const file = promoMusicWav(shortPlan);
    expect(file.toString("ascii", 0, 4)).toBe("RIFF");
    const sampleRate = file.readUInt32LE(24);
    expect(file.length).toBe(wavHeaderBytes + shortPlan.totalSeconds * sampleRate * 4);
    const samples = new Int16Array(
      file.buffer.slice(file.byteOffset + wavHeaderBytes, file.byteOffset + file.length),
    );
    let peak = 0;
    for (const sample of samples) peak = Math.max(peak, Math.abs(sample) / 32767);
    expect(peak).toBeGreaterThan(0.5);
    expect(peak).toBeLessThanOrEqual(0.9);
    const lastMoment = samples.slice(-Math.round(sampleRate * 0.02));
    expect(Math.max(...lastMoment.map(Math.abs)) / 32767).toBeLessThan(0.05);
    const fingerprint = (wav: Buffer): string => createHash("sha256").update(wav).digest("hex");
    expect(fingerprint(promoMusicWav(shortPlan))).toBe(fingerprint(file));
  }, 30_000); // it makes the track twice, which a busy CI machine does slowly
});

describe("a shot's place on the stage", () => {
  test("moves a point of the page by the crop, the scale and the corner", () => {
    const place = { crop: { x: 10, y: 20, width: 100, height: 50 }, left: 300, top: 200, scale: 2 };
    expect(onStage({ x: 15, y: 30 }, place)).toEqual({ x: 310, y: 220 });
  });
});
