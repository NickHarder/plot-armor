/**
 * The promo trailer's music, synthesized from code so no one's recording is used: a tense opening
 * under the spoiler being typed (a heartbeat, a key click for each character, a drone and a riser),
 * a beat of silence, a hit on the frame the spoiler blurs, then a 120-beats-a-minute track in A
 * minor (A minor, F, C, G) under the features, stabs under the privacy lines and a C major chord
 * under the end card, with the family's sting on the subtract and on the end card. Every cut of the trailer (scripts/make_promo_trailer.ts) falls on a beat of
 * this timeline. Noise comes from a seeded generator, so the track is the same on every run.
 */

const sampleRate = 44100;
const beatSeconds = 0.5;
const barSeconds = 4 * beatSeconds;

/** What the hook types; the extension blurs it as the character's name completes. */
export const hookText = "No spoilers, but in the finale, Rhaenyra";
const spoiledName = "Rhaenyra";

/** Returns a generator of numbers in [0, 1), the same sequence for the same seed (mulberry32). */
function seededRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Returns when each character of the hook appears: the words before the name at a person's
 * uneven typing speed, a hesitation, then the name, its last letter on the blur.
 */
function typingSchedule(blurSeconds: number): number[] {
  const random = seededRandom(7);
  const nameStart = hookText.indexOf(spoiledName);
  const firstCharacterSeconds = 0.2;
  const lastWordSeconds = 2.3;
  const nameStartSeconds = 2.6;
  const leadStep = (lastWordSeconds - firstCharacterSeconds) / (nameStart - 1);
  const nameStep = (blurSeconds - nameStartSeconds) / (spoiledName.length - 1);
  return [...hookText].map((_character, characterIndex) =>
    characterIndex < nameStart
      ? firstCharacterSeconds + characterIndex * leadStep + (random() - 0.5) * leadStep * 0.5
      : nameStartSeconds + (characterIndex - nameStart) * nameStep,
  );
}

const blurSeconds = 3;

/** The trailer's timeline, in seconds; the pictures and the music both follow it. */
export const promoTimeline = {
  beatSeconds,
  barSeconds,
  /** The spoiler blurs, and the hit lands. */
  blurSeconds,
  /** The beat drops under the name and the promise. */
  dropSeconds: 4,
  /** The name of the extension and its promise. */
  logoSeconds: 4,
  /** Blocking a show in the popup; the arpeggio joins. */
  blockSeconds: 7,
  liftSeconds: 7,
  /** The forum before and after. */
  forumSeconds: 11,
  /** The family's subtract stroke wipes the spoilers off the forum, with the family's sting. */
  subtractSeconds: 12.5,
  /** Hover to see why, click to reveal. */
  revealSeconds: 15,
  /** The trending list. */
  trendingSeconds: 18,
  /** Hidden scores. */
  scoresSeconds: 22,
  /** One card of the other features, over double-time hats. */
  featuresSeconds: 26,
  /** A two-beat build before the privacy lines. */
  buildSeconds: 28,
  /** One stab a second under the privacy lines. */
  privacySeconds: 29,
  /** The last hit and chord, under the family's end card. */
  endCardSeconds: 33,
  totalSeconds: 40,
  typedCharacterSeconds: typingSchedule(blurSeconds),
} as const;

/** A stereo buffer the length of the trailer. */
interface StereoBus {
  readonly left: Float32Array;
  readonly right: Float32Array;
}

/** The finished track. */
export interface PromoMusic extends StereoBus {
  readonly sampleRate: number;
}

const totalSamples = promoTimeline.totalSeconds * sampleRate;

/**
 * The 15-second cut (store/promo-video.mp4 and store/promo-short.mp4): the hook, the forum and
 * the end card, each cut on a bar of this timeline so the music joins without a stumble.
 */
export const shortCutSpans = [
  [0, 4],
  [promoTimeline.forumSeconds, promoTimeline.revealSeconds],
  [promoTimeline.endCardSeconds, promoTimeline.totalSeconds],
] as const;

/** Returns a silent bus the length of the trailer. */
function silentBus(): StereoBus {
  return { left: new Float32Array(totalSamples), right: new Float32Array(totalSamples) };
}

/** Returns the frequency of a MIDI note number, in hertz. */
function noteFrequency(midiNote: number): number {
  return 440 * 2 ** ((midiNote - 69) / 12);
}

/** Adds a mono voice to a bus at a time, with a gain and a pan from -1 (left) to 1 (right). */
function place(
  bus: StereoBus,
  voice: Float32Array,
  startSeconds: number,
  gain: number,
  pan = 0,
): void {
  const startIndex = Math.round(startSeconds * sampleRate);
  const leftGain = gain * Math.cos(((pan + 1) * Math.PI) / 4);
  const rightGain = gain * Math.sin(((pan + 1) * Math.PI) / 4);
  for (let voiceIndex = 0; voiceIndex < voice.length; voiceIndex += 1) {
    const busIndex = startIndex + voiceIndex;
    if (busIndex < 0 || busIndex >= totalSamples) continue;
    const sample = voice[voiceIndex] ?? 0;
    bus.left[busIndex] = (bus.left[busIndex] ?? 0) + sample * leftGain;
    bus.right[busIndex] = (bus.right[busIndex] ?? 0) + sample * rightGain;
  }
}

/** Returns a voice of a length, each sample computed from its time in seconds. */
function voiceOf(lengthSeconds: number, sampleAt: (timeSeconds: number) => number): Float32Array {
  const voice = new Float32Array(Math.round(lengthSeconds * sampleRate));
  for (let sampleIndex = 0; sampleIndex < voice.length; sampleIndex += 1) {
    voice[sampleIndex] = sampleAt(sampleIndex / sampleRate);
  }
  return voice;
}

/** The correction that keeps a sawtooth's jump from aliasing (polyBLEP). */
function bandLimitStep(phase: number, phaseStep: number): number {
  if (phase < phaseStep) {
    const position = phase / phaseStep;
    return position + position - position * position - 1;
  }
  if (phase > 1 - phaseStep) {
    const position = (phase - 1) / phaseStep;
    return position * position + position + position + 1;
  }
  return 0;
}

/** Returns a band-limited sawtooth of a length, at a frequency that may change over time. */
function sawtooth(
  lengthSeconds: number,
  frequencyAt: (timeSeconds: number) => number,
): Float32Array {
  let phase = 0;
  return voiceOf(lengthSeconds, (timeSeconds) => {
    const phaseStep = frequencyAt(timeSeconds) / sampleRate;
    phase += phaseStep;
    if (phase >= 1) phase -= 1;
    return 2 * phase - 1 - bandLimitStep(phase, phaseStep);
  });
}

/** Returns a sine of a length, at a frequency that may change over time. */
function sine(lengthSeconds: number, frequencyAt: (timeSeconds: number) => number): Float32Array {
  let phase = 0;
  return voiceOf(lengthSeconds, (timeSeconds) => {
    phase += frequencyAt(timeSeconds) / sampleRate;
    return Math.sin(2 * Math.PI * phase);
  });
}

/** Returns white noise of a length, from a seed. */
function noise(lengthSeconds: number, seed: number): Float32Array {
  const random = seededRandom(seed);
  return voiceOf(lengthSeconds, () => random() * 2 - 1);
}

type FilterMode = "lowpass" | "bandpass" | "highpass";

/**
 * Filters a voice with a state-variable filter (the trapezoidal form, stable at any cutoff), whose
 * cutoff, in hertz, may change over time.
 */
function filtered(
  voice: Float32Array,
  mode: FilterMode,
  cutoffAt: (timeSeconds: number) => number,
  resonance = 0.7,
): Float32Array {
  const damping = 1 / resonance;
  let firstState = 0;
  let secondState = 0;
  const output = new Float32Array(voice.length);
  for (let sampleIndex = 0; sampleIndex < voice.length; sampleIndex += 1) {
    const cutoff = Math.min(cutoffAt(sampleIndex / sampleRate), sampleRate * 0.45);
    const tuning = Math.tan((Math.PI * cutoff) / sampleRate);
    const firstCoefficient = 1 / (1 + tuning * (tuning + damping));
    const secondCoefficient = tuning * firstCoefficient;
    const thirdCoefficient = tuning * secondCoefficient;
    const input = voice[sampleIndex] ?? 0;
    const highInput = input - secondState;
    const band = firstCoefficient * firstState + secondCoefficient * highInput;
    const low = secondState + secondCoefficient * firstState + thirdCoefficient * highInput;
    firstState = 2 * band - firstState;
    secondState = 2 * low - secondState;
    output[sampleIndex] =
      mode === "lowpass" ? low : mode === "bandpass" ? band : input - damping * band - low;
  }
  return output;
}

/** Multiplies a voice by an envelope of its time, in place, and returns it. */
function shaped(voice: Float32Array, envelopeAt: (timeSeconds: number) => number): Float32Array {
  for (let sampleIndex = 0; sampleIndex < voice.length; sampleIndex += 1) {
    voice[sampleIndex] = (voice[sampleIndex] ?? 0) * envelopeAt(sampleIndex / sampleRate);
  }
  return voice;
}

/** Adds two voices into a new one as long as the longer. */
function mixed(...voices: readonly Float32Array[]): Float32Array {
  const output = new Float32Array(Math.max(...voices.map((voice) => voice.length)));
  for (const voice of voices) {
    for (let sampleIndex = 0; sampleIndex < voice.length; sampleIndex += 1) {
      output[sampleIndex] = (output[sampleIndex] ?? 0) + (voice[sampleIndex] ?? 0);
    }
  }
  return output;
}

/** An envelope that rises in `attack` seconds, holds, and falls in `release` seconds at the end. */
function gate(lengthSeconds: number, attack: number, release: number) {
  return (timeSeconds: number): number =>
    Math.min(1, timeSeconds / attack, Math.max(0, (lengthSeconds - timeSeconds) / release));
}

// The instruments.

/** A kick drum: a sine falling from 155 to 45 hertz, and a click. */
function kick(): Float32Array {
  const body = shaped(
    sine(0.45, (timeSeconds) => 45 + 110 * Math.exp(-timeSeconds * 30)),
    (timeSeconds) => Math.exp(-timeSeconds * 7),
  );
  const click = shaped(noise(0.02, 11), (timeSeconds) => Math.exp(-timeSeconds * 400) * 0.25);
  return mixed(body, click).map((sample) => Math.tanh(1.6 * sample));
}

/** A clap: three quick bursts of band-passed noise and a short tail. */
function clap(seed: number): Float32Array {
  const burst = filtered(noise(0.25, seed), "bandpass", () => 1300, 1.2);
  return shaped(burst, (timeSeconds) => {
    const flutter = timeSeconds < 0.03 ? Math.exp(-((timeSeconds * 1000) % 10) / 3) : 0;
    return Math.max(flutter, Math.exp(-timeSeconds * 18) * (timeSeconds >= 0.02 ? 1 : 0)) * 2.2;
  });
}

/** A hi-hat, closed or open. */
function hiHat(seed: number, open: boolean): Float32Array {
  const decay = open ? 11 : 70;
  return shaped(
    filtered(noise(open ? 0.35 : 0.08, seed), "highpass", () => 7500),
    (timeSeconds) => Math.exp(-timeSeconds * decay),
  );
}

/** A crash cymbal. */
function crash(seed: number): Float32Array {
  return shaped(
    filtered(noise(2.5, seed), "highpass", () => 5000),
    (timeSeconds) => Math.exp(-timeSeconds * 1.8),
  );
}

/** A bass note: two detuned sawtooths and a sine an octave down, through a closing filter. */
function bassNote(midiNote: number, lengthSeconds: number): Float32Array {
  const frequency = noteFrequency(midiNote);
  const saws = mixed(
    sawtooth(lengthSeconds, () => frequency * 0.997),
    sawtooth(lengthSeconds, () => frequency * 1.003),
  );
  const body = filtered(saws, "lowpass", (timeSeconds) => 260 + 1400 * Math.exp(-timeSeconds * 9));
  const sub = sine(lengthSeconds, () => frequency / 2);
  return shaped(
    mixed(
      body.map((sample) => sample * 0.4),
      sub,
    ),
    gate(lengthSeconds, 0.004, 0.03),
  );
}

/** A chord on a pad: three detuned sawtooths a note, through a soft filter. */
function padChord(
  midiNotes: readonly number[],
  lengthSeconds: number,
  attack: number,
  release: number,
): StereoBus {
  const left = new Float32Array(Math.round(lengthSeconds * sampleRate));
  const right = new Float32Array(left.length);
  const pad: StereoBus = { left, right };
  const envelope = gate(lengthSeconds, attack, release);
  midiNotes.forEach((midiNote, noteIndex) => {
    for (const [detune, pan] of [
      [0.994, -0.7],
      [1, 0],
      [1.006, 0.7],
    ] as const) {
      const frequency = noteFrequency(midiNote) * detune;
      const voice = shaped(
        filtered(
          sawtooth(lengthSeconds, () => frequency),
          "lowpass",
          () => 1700,
        ),
        envelope,
      );
      const panOffset = noteIndex % 2 === 0 ? 0.1 : -0.1;
      const leftGain = Math.cos(((pan + panOffset + 1) * Math.PI) / 4);
      const rightGain = Math.sin(((pan + panOffset + 1) * Math.PI) / 4);
      for (let sampleIndex = 0; sampleIndex < voice.length; sampleIndex += 1) {
        const sample = voice[sampleIndex] ?? 0;
        left[sampleIndex] = (left[sampleIndex] ?? 0) + sample * leftGain;
        right[sampleIndex] = (right[sampleIndex] ?? 0) + sample * rightGain;
      }
    }
  });
  return pad;
}

/** A plucked note: a sawtooth through a filter that closes fast. */
function pluck(midiNote: number, lengthSeconds: number): Float32Array {
  const frequency = noteFrequency(midiNote);
  return shaped(
    filtered(
      sawtooth(lengthSeconds, () => frequency),
      "lowpass",
      (timeSeconds) => 350 + 4200 * Math.exp(-timeSeconds * 16),
      1.1,
    ),
    (timeSeconds) => Math.exp(-timeSeconds * 7) * Math.min(1, timeSeconds / 0.002),
  );
}

/** A riser: noise through a band-pass that sweeps up, and a rising sine, louder to the end. */
function riser(lengthSeconds: number, seed: number): Float32Array {
  const sweep = (timeSeconds: number): number => 400 * 20 ** (timeSeconds / lengthSeconds);
  const hiss = filtered(noise(lengthSeconds, seed), "bandpass", sweep, 2.5);
  const tone = sine(lengthSeconds, (timeSeconds) => 150 * 6 ** (timeSeconds / lengthSeconds));
  return shaped(
    mixed(
      hiss.map((sample) => sample * 1.4),
      tone.map((sample) => sample * 0.25),
    ),
    (timeSeconds) => (timeSeconds / lengthSeconds) ** 2,
  );
}

/** A reversed cymbal: high noise that swells and stops dead. */
function reverseCymbal(lengthSeconds: number, seed: number): Float32Array {
  return shaped(
    filtered(noise(lengthSeconds, seed), "highpass", () => 4000),
    (timeSeconds) => (timeSeconds / lengthSeconds) ** 3,
  );
}

/** An impact: a falling sub boom, a thump of noise and a low minor stab. */
function impact(seed: number, stabNotes: readonly number[]): Float32Array {
  const boom = shaped(
    sine(2.2, (timeSeconds) => 30 + 55 * Math.exp(-timeSeconds * 4)),
    (timeSeconds) => Math.exp(-timeSeconds * 2),
  );
  const thump = shaped(
    filtered(noise(0.6, seed), "lowpass", () => 1800),
    (timeSeconds) => Math.exp(-timeSeconds * 9) * 1.6,
  );
  const stab = shaped(
    filtered(
      mixed(...stabNotes.map((midiNote) => sawtooth(1.6, () => noteFrequency(midiNote)))),
      "lowpass",
      (timeSeconds) => 180 + 2400 * Math.exp(-timeSeconds * 5),
    ),
    (timeSeconds) => Math.exp(-timeSeconds * 2.4) * 0.35,
  );
  return mixed(boom, thump, stab).map((sample) => Math.tanh(sample * 1.2));
}

/** A key click, for one typed character. */
function keyClick(seed: number, isSpace: boolean): Float32Array {
  return shaped(
    filtered(noise(0.03, seed), "bandpass", () => (isSpace ? 1400 : 3200), 1.5),
    (timeSeconds) => Math.exp(-timeSeconds * 180),
  );
}

/**
 * Adds a stereo reverb of a bus to another (Schroeder's form: parallel damped combs, then all-pass
 * filters, a little longer on the right for width).
 */
function addReverb(source: StereoBus, target: StereoBus, wetGain: number): void {
  const combLengths = [1116, 1188, 1277, 1356, 1422, 1491];
  const allPassLengths = [556, 441, 341, 225];
  const feedback = 0.83;
  const damping = 0.25;
  for (const [channelIndex, spread] of [
    [0, 0],
    [1, 23],
  ] as const) {
    const input = channelIndex === 0 ? source.left : source.right;
    const output = channelIndex === 0 ? target.left : target.right;
    const wet = new Float32Array(totalSamples);
    for (const combLength of combLengths) {
      const delay = new Float32Array(combLength + spread);
      let position = 0;
      let lowState = 0;
      for (let sampleIndex = 0; sampleIndex < totalSamples; sampleIndex += 1) {
        const delayed = delay[position] ?? 0;
        lowState = delayed * (1 - damping) + lowState * damping;
        delay[position] = (input[sampleIndex] ?? 0) * 0.015 + lowState * feedback;
        wet[sampleIndex] = (wet[sampleIndex] ?? 0) + delayed;
        position = (position + 1) % delay.length;
      }
    }
    for (const allPassLength of allPassLengths) {
      const delay = new Float32Array(allPassLength + spread);
      let position = 0;
      for (let sampleIndex = 0; sampleIndex < totalSamples; sampleIndex += 1) {
        const delayed = delay[position] ?? 0;
        const input = wet[sampleIndex] ?? 0;
        delay[position] = input + delayed * 0.5;
        wet[sampleIndex] = delayed - input;
        position = (position + 1) % delay.length;
      }
    }
    for (let sampleIndex = 0; sampleIndex < totalSamples; sampleIndex += 1) {
      output[sampleIndex] = (output[sampleIndex] ?? 0) + (wet[sampleIndex] ?? 0) * wetGain;
    }
  }
}

/** Adds a pad chord (a stereo voice) to a bus at a time and gain. */
function placeStereo(bus: StereoBus, voice: StereoBus, startSeconds: number, gain: number): void {
  place(
    { left: bus.left, right: new Float32Array(0) },
    voice.left,
    startSeconds,
    gain * Math.SQRT2,
    -1,
  );
  place(
    { left: new Float32Array(0), right: bus.right },
    voice.right,
    startSeconds,
    gain * Math.SQRT2,
    1,
  );
}

/** Returns the times from a start to an end, a step apart. */
function stepsBetween(startSeconds: number, endSeconds: number, stepSeconds: number): number[] {
  const count = Math.round((endSeconds - startSeconds) / stepSeconds);
  return Array.from(
    { length: count },
    (_step, stepIndex) => startSeconds + stepIndex * stepSeconds,
  );
}

// The harmony: four bars of A minor, F, C and G, from the drop on.
const padVoicings = [
  [57, 60, 64, 69],
  [53, 57, 60, 65],
  [55, 60, 64, 67],
  [55, 59, 62, 67],
] as const;
const bassRoots = [45, 41, 48, 43] as const;
const arpeggioNotes = [
  [69, 72, 76, 81],
  [65, 69, 72, 77],
  [67, 72, 76, 79],
  [67, 71, 74, 79],
] as const;
const arpeggioOrder = [0, 1, 2, 3, 2, 1, 2, 3] as const;

/** Returns which chord of the four-bar loop plays at a time after the drop. */
function chordIndexAt(timeSeconds: number): number {
  return Math.floor((timeSeconds - promoTimeline.dropSeconds) / barSeconds + 1e-9) % 4;
}

/**
 * The family's sting, the same shape in every extension's videos: a soft swish, then three plucks
 * rising (root, fifth, octave), two octaves over the root it is given.
 */
function placeFamilySting(bus: StereoBus, rootMidi: number, atSeconds: number): void {
  const swishSeconds = 0.35;
  const swish = shaped(
    filtered(noise(swishSeconds, 4242), "lowpass", () => 2400),
    (timeSeconds) => Math.sin((Math.PI * timeSeconds) / swishSeconds),
  );
  place(bus, swish, atSeconds, 0.22);
  [0, 7, 12].forEach((interval, noteIndex) => {
    place(
      bus,
      pluck(rootMidi + 24 + interval, 0.5),
      atSeconds + 0.18 + noteIndex * 0.09,
      0.2,
      -0.3 + noteIndex * 0.3,
    );
  });
}

/** Renders the whole track. */
export function renderPromoMusic(): PromoMusic {
  const {
    dropSeconds,
    liftSeconds,
    forumSeconds,
    trendingSeconds,
    featuresSeconds,
    buildSeconds,
    privacySeconds,
    endCardSeconds,
    subtractSeconds,
    totalSeconds,
    typedCharacterSeconds,
  } = promoTimeline;
  const drums = silentBus();
  const pumped = silentBus(); // the bass and the chords, ducked under each kick
  const effects = silentBus();
  const reverbSend = silentBus();
  const kickSeconds: number[] = [];
  const kickVoice = kick();
  const random = seededRandom(42);

  // The hook: a heartbeat, the key clicks, a drone and a riser, all cut just before the blur.
  const chokeSeconds = blurSeconds - 0.06;
  const softKick = filtered(kickVoice, "lowpass", () => 400);
  for (const heartbeatSeconds of [0, 1, 2, 2.5]) {
    place(drums, softKick, heartbeatSeconds, 0.55);
    place(drums, softKick, heartbeatSeconds + 0.17, 0.35);
  }
  typedCharacterSeconds.forEach((characterSeconds, characterIndex) => {
    const isSpace = hookText[characterIndex] === " ";
    place(effects, keyClick(100 + characterIndex, isSpace), characterSeconds, 0.22, random() - 0.5);
  });
  const drone = shaped(
    filtered(
      mixed(
        sawtooth(chokeSeconds, () => noteFrequency(33)),
        sawtooth(chokeSeconds, () => noteFrequency(45) * 1.004),
      ),
      "lowpass",
      (timeSeconds) => 110 + 900 * (timeSeconds / chokeSeconds) ** 2,
    ),
    (timeSeconds) =>
      Math.min(timeSeconds / 0.8, 1) * Math.min(1, (chokeSeconds - timeSeconds) / 0.01),
  );
  place(effects, drone, 0, 0.32);
  const hookRiser = shaped(riser(chokeSeconds - 0.6, 3), (timeSeconds) =>
    Math.min(1, (chokeSeconds - 0.6 - timeSeconds) / 0.01),
  );
  place(effects, hookRiser, 0.6, 0.3);

  // The hit on the blur, its echo, and a reversed cymbal into the drop.
  // The hit fades out over the half second before the drop, so the drop lands on a clear floor.
  const blurImpact = shaped(impact(5, [33, 40, 45]), (timeSeconds) =>
    Math.max(0, Math.min(1, (dropSeconds - blurSeconds - 0.05 - timeSeconds) / 0.45)),
  );
  place(effects, blurImpact, blurSeconds, 1.2);
  place(reverbSend, blurImpact, blurSeconds, 0.6);
  place(drums, crash(6), blurSeconds, 0.45);
  place(effects, reverseCymbal(0.5, 8), dropSeconds - 0.5, 0.3);

  // The groove, from the drop to the build. Before three of the cuts the kick drops out for a beat
  // under a reversed cymbal, so the long loop breathes and the cut lands.
  const fillCutSeconds = [forumSeconds, trendingSeconds, featuresSeconds];
  for (const cutSeconds of fillCutSeconds) {
    place(effects, reverseCymbal(beatSeconds, 900 + cutSeconds), cutSeconds - beatSeconds, 0.22);
  }
  for (const beatTime of stepsBetween(dropSeconds, buildSeconds, beatSeconds)) {
    const isFillBeat = fillCutSeconds.some(
      (cutSeconds) => beatTime >= cutSeconds - beatSeconds - 1e-9 && beatTime < cutSeconds - 1e-9,
    );
    if (!isFillBeat) {
      kickSeconds.push(beatTime);
      place(drums, kickVoice, beatTime, 0.9);
    }
    const beatInBar = Math.round((beatTime - dropSeconds) / beatSeconds) % 4;
    if (beatInBar === 1 || beatInBar === 3) {
      const clapVoice = clap(200 + Math.round(beatTime * 10));
      place(drums, clapVoice, beatTime, 0.4);
      place(reverbSend, clapVoice, beatTime, 0.3);
    }
    const offbeat = beatTime + beatSeconds / 2;
    const openHat = beatTime >= liftSeconds;
    place(
      drums,
      hiHat(300 + Math.round(beatTime * 10), openHat),
      offbeat,
      openHat ? 0.16 : 0.2,
      0.25,
    );
    if (beatTime >= featuresSeconds) {
      for (const sixteenth of [beatTime, beatTime + beatSeconds / 4, offbeat + beatSeconds / 4]) {
        place(drums, hiHat(400 + Math.round(sixteenth * 100), false), sixteenth, 0.12, -0.3);
      }
    }
  }
  for (const crashSeconds of [dropSeconds, liftSeconds, ...fillCutSeconds]) {
    place(drums, crash(500 + crashSeconds), crashSeconds, 0.3);
  }
  for (const barStart of stepsBetween(dropSeconds, buildSeconds + beatSeconds, barSeconds)) {
    const chordIndex = chordIndexAt(barStart);
    const barLength = Math.min(barSeconds, buildSeconds + barSeconds / 2 - barStart);
    // Each chord rings 0.15 seconds into the next, so the pad never gaps at a bar line.
    const padChordVoice = padChord(padVoicings[chordIndex] ?? [], barLength + 0.15, 0.05, 0.15);
    placeStereo(pumped, padChordVoice, barStart, 0.06);
    const eighths = stepsBetween(barStart, barStart + barLength, beatSeconds / 2);
    eighths.forEach((eighthStart, eighthIndex) => {
      const octaveUp = eighthIndex % 4 === 2 ? 12 : 0;
      place(pumped, bassNote((bassRoots[chordIndex] ?? 45) + octaveUp, 0.22), eighthStart, 0.32);
    });
  }
  for (const sixteenthStart of stepsBetween(liftSeconds, buildSeconds, beatSeconds / 4)) {
    const sixteenthIndex = Math.round((sixteenthStart - liftSeconds) / (beatSeconds / 4));
    const notes = arpeggioNotes[chordIndexAt(sixteenthStart)] ?? arpeggioNotes[0];
    const octaveUp = sixteenthStart >= featuresSeconds ? 12 : 0;
    const note =
      (notes[arpeggioOrder[sixteenthIndex % arpeggioOrder.length] ?? 0] ?? 69) + octaveUp;
    const pluckVoice = pluck(note, 0.3);
    const pan = sixteenthIndex % 2 === 0 ? -0.35 : 0.35;
    place(pumped, pluckVoice, sixteenthStart, 0.09, pan);
    place(reverbSend, pluckVoice, sixteenthStart, 0.08, pan);
  }

  // The build: a snare roll in sixteenths, then thirty-seconds, rising, over a riser.
  const rollHits = [
    ...stepsBetween(buildSeconds, buildSeconds + 0.5, beatSeconds / 4),
    ...stepsBetween(buildSeconds + 0.5, privacySeconds - 0.06, beatSeconds / 8),
  ];
  rollHits.forEach((hitSeconds, hitIndex) => {
    place(drums, clap(600 + hitIndex), hitSeconds, 0.12 + (0.3 * hitIndex) / rollHits.length);
  });
  place(effects, shaped(riser(0.94, 9), gate(0.94, 0.01, 0.01)), buildSeconds, 0.22);

  // The privacy lines: a stab a second, F, G, A minor, G, then a riser into the end.
  const stabChords = [
    [53, 57, 60, 65],
    [55, 59, 62, 67],
    [57, 60, 64, 69],
    [55, 59, 62, 67],
  ] as const;
  const stabRoots = [41, 43, 45, 43] as const;
  stabChords.forEach((stabChord, stabIndex) => {
    const stabSeconds = privacySeconds + stabIndex;
    kickSeconds.push(stabSeconds);
    place(drums, kickVoice, stabSeconds, 0.9);
    const clapVoice = clap(700 + stabIndex);
    place(drums, clapVoice, stabSeconds, 0.35);
    place(reverbSend, clapVoice, stabSeconds, 0.4);
    const stab = padChord(stabChord, 0.9, 0.005, 0.6);
    placeStereo(pumped, stab, stabSeconds, 0.09);
    placeStereo(reverbSend, stab, stabSeconds, 0.08);
    place(pumped, bassNote(stabRoots[stabIndex] ?? 45, 0.9), stabSeconds, 0.34);
    for (const hatSeconds of stepsBetween(stabSeconds + 0.25, stabSeconds + 1, beatSeconds / 2)) {
      place(drums, hiHat(800 + Math.round(hatSeconds * 10), false), hatSeconds, 0.14, 0.25);
    }
  });
  place(effects, shaped(riser(0.94, 10), gate(0.94, 0.01, 0.01)), endCardSeconds - 1, 0.25);

  // The end: a hit and a C major chord that rings out, with a falling sparkle.
  const endImpact = impact(12, [36, 43, 48]);
  place(effects, endImpact, endCardSeconds, 0.6);
  place(reverbSend, endImpact, endCardSeconds, 0.4);
  place(drums, crash(13), endCardSeconds, 0.35);
  place(drums, kickVoice, endCardSeconds, 0.9);
  const endLength = totalSeconds - endCardSeconds;
  const endChord = padChord([48, 55, 60, 64, 67, 72], endLength, 0.01, endLength - 0.2);
  placeStereo(effects, endChord, endCardSeconds, 0.07);
  placeStereo(reverbSend, endChord, endCardSeconds, 0.06);
  place(
    effects,
    bassNote(36, 2.5).map((sample, sampleIndex) => sample * Math.exp(-sampleIndex / sampleRate)),
    endCardSeconds,
    0.35,
  );
  const sparkle = [72, 76, 79, 84, 79, 76, 79, 84];
  stepsBetween(endCardSeconds, endCardSeconds + 2, beatSeconds / 4).forEach(
    (noteSeconds, noteIndex) => {
      const pluckVoice = pluck((sparkle[noteIndex % sparkle.length] ?? 72) + 12, 0.4);
      const fade = 1 - noteIndex / 8;
      const pan = noteIndex % 2 === 0 ? -0.4 : 0.4;
      place(effects, pluckVoice, noteSeconds, 0.07 * fade, pan);
      place(reverbSend, pluckVoice, noteSeconds, 0.1 * fade, pan);
    },
  );

  // The family's sting: on the subtract, and again as the end card settles, rooted in C.
  placeFamilySting(effects, 48, subtractSeconds);
  placeFamilySting(effects, 48, endCardSeconds + 0.6);

  // The mix: the pumped bus ducks under every kick, the reverb joins, and the master is softly
  // limited, faded out at the end and brought to just under full scale.
  const duck = new Float32Array(totalSamples).fill(1);
  for (const kickTime of kickSeconds) {
    const kickIndex = Math.round(kickTime * sampleRate);
    for (let offset = 0; offset < 0.4 * sampleRate; offset += 1) {
      const busIndex = kickIndex + offset;
      if (busIndex >= totalSamples) break;
      const depth = 1 - 0.6 * Math.exp(-offset / sampleRate / 0.09);
      duck[busIndex] = Math.min(duck[busIndex] ?? 1, depth);
    }
  }
  const master = silentBus();
  addReverb(reverbSend, master, 0.35);
  const fadeStart = totalSeconds - 1.6;
  let peak = 0;
  for (const channel of ["left", "right"] as const) {
    for (let sampleIndex = 0; sampleIndex < totalSamples; sampleIndex += 1) {
      const timeSeconds = sampleIndex / sampleRate;
      const sum =
        (master[channel][sampleIndex] ?? 0) +
        (drums[channel][sampleIndex] ?? 0) +
        (effects[channel][sampleIndex] ?? 0) +
        (pumped[channel][sampleIndex] ?? 0) * (duck[sampleIndex] ?? 1);
      const fade = Math.min(
        1,
        Math.max(0, (totalSeconds - 0.15 - timeSeconds) / (totalSeconds - 0.15 - fadeStart)),
      );
      const limited = Math.tanh(sum * 1.1) * fade ** 2;
      master[channel][sampleIndex] = limited;
      peak = Math.max(peak, Math.abs(limited));
    }
  }
  const normalizing = peak > 0 ? 0.89 / peak : 1;
  for (const channel of [master.left, master.right]) {
    for (let sampleIndex = 0; sampleIndex < totalSamples; sampleIndex += 1) {
      channel[sampleIndex] = (channel[sampleIndex] ?? 0) * normalizing;
    }
  }
  return { sampleRate, left: master.left, right: master.right };
}

/** Returns the track as a 16-bit stereo WAV file. */
export function wavFile(music: PromoMusic): Buffer {
  const frameCount = music.left.length;
  const dataBytes = frameCount * 4;
  const file = Buffer.alloc(44 + dataBytes);
  file.write("RIFF", 0, "ascii");
  file.writeUInt32LE(36 + dataBytes, 4);
  file.write("WAVE", 8, "ascii");
  file.write("fmt ", 12, "ascii");
  file.writeUInt32LE(16, 16);
  file.writeUInt16LE(1, 20); // PCM
  file.writeUInt16LE(2, 22); // stereo
  file.writeUInt32LE(music.sampleRate, 24);
  file.writeUInt32LE(music.sampleRate * 4, 28);
  file.writeUInt16LE(4, 32);
  file.writeUInt16LE(16, 34);
  file.write("data", 36, "ascii");
  file.writeUInt32LE(dataBytes, 40);
  for (let frameIndex = 0; frameIndex < frameCount; frameIndex += 1) {
    const toInteger = (sample: number): number =>
      Math.round(Math.max(-1, Math.min(1, sample)) * 32767);
    file.writeInt16LE(toInteger(music.left[frameIndex] ?? 0), 44 + frameIndex * 4);
    file.writeInt16LE(toInteger(music.right[frameIndex] ?? 0), 46 + frameIndex * 4);
  }
  return file;
}
