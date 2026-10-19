/**
 * SHA-256 (FIPS 180-4), synchronous, for the slur filter's hashed list (src/packs/linters.ts): the
 * browser's crypto.subtle.digest is asynchronous, and the linters are called synchronously by the
 * build, the pipeline and the popup alike.
 */

/** The first 32 bits of the fractional parts of the cube roots of the first 64 primes. */
const roundConstants = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);

/** The first 32 bits of the fractional parts of the square roots of the first 8 primes. */
const initialHash = [
  0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19,
];

/** Rotates a 32-bit word right. */
function rotateRight(word: number, bits: number): number {
  return (word >>> bits) | (word << (32 - bits));
}

/** Returns the SHA-256 of a text's UTF-8 bytes, as lowercase hex. */
export function sha256Hex(text: string): string {
  const messageBytes = new TextEncoder().encode(text);
  const paddedLength = Math.ceil((messageBytes.length + 9) / 64) * 64;
  const paddedBytes = new Uint8Array(paddedLength);
  paddedBytes.set(messageBytes);
  paddedBytes[messageBytes.length] = 0x80;
  const paddedView = new DataView(paddedBytes.buffer);
  const messageBits = messageBytes.length * 8;
  paddedView.setUint32(paddedLength - 8, Math.floor(messageBits / 2 ** 32));
  paddedView.setUint32(paddedLength - 4, messageBits >>> 0);
  const hashWords = [...initialHash];
  const schedule = new Uint32Array(64);
  for (let blockStart = 0; blockStart < paddedLength; blockStart += 64) {
    for (let index = 0; index < 16; index += 1) {
      schedule[index] = paddedView.getUint32(blockStart + index * 4);
    }
    for (let index = 16; index < 64; index += 1) {
      const earlier = schedule[index - 15] ?? 0;
      const recent = schedule[index - 2] ?? 0;
      const sigmaZero = rotateRight(earlier, 7) ^ rotateRight(earlier, 18) ^ (earlier >>> 3);
      const sigmaOne = rotateRight(recent, 17) ^ rotateRight(recent, 19) ^ (recent >>> 10);
      schedule[index] =
        ((schedule[index - 16] ?? 0) + sigmaZero + (schedule[index - 7] ?? 0) + sigmaOne) >>> 0;
    }
    let [a = 0, b = 0, c = 0, d = 0, e = 0, f = 0, g = 0, h = 0] = hashWords; // rotated each round
    for (let index = 0; index < 64; index += 1) {
      const sumOne = rotateRight(e, 6) ^ rotateRight(e, 11) ^ rotateRight(e, 25);
      const choice = (e & f) ^ (~e & g);
      const firstTemporary =
        (h + sumOne + choice + (roundConstants[index] ?? 0) + (schedule[index] ?? 0)) >>> 0;
      const sumZero = rotateRight(a, 2) ^ rotateRight(a, 13) ^ rotateRight(a, 22);
      const majority = (a & b) ^ (a & c) ^ (b & c);
      const secondTemporary = (sumZero + majority) >>> 0;
      h = g;
      g = f;
      f = e;
      e = (d + firstTemporary) >>> 0;
      d = c;
      c = b;
      b = a;
      a = (firstTemporary + secondTemporary) >>> 0;
    }
    [a, b, c, d, e, f, g, h].forEach((word, index) => {
      hashWords[index] = ((hashWords[index] ?? 0) + word) >>> 0;
    });
  }
  return hashWords.map((word) => word.toString(16).padStart(8, "0")).join("");
}
