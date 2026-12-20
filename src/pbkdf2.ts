// PBKDF2-HMAC-SHA256 in plain TypeScript, for pages where the browser's own (crypto.subtle) is missing.
// Browsers only offer crypto.subtle on secure pages (https:// or localhost), so a phone opening the dev
// server at http://192.168.x.x or http://172.20.x.x has none. This gives exactly the same result, just slower.

const K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5, 0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3,
  0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174, 0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967, 0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13,
  0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3, 0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208,
  0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);
const INITIAL_STATE = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19];
const BLOCK_BYTES = 64;

const rotate = (value: number, bits: number) => (value >>> bits) | (value << (32 - bits));

/** Runs SHA-256's compression on one 64-byte block (as 16 words), updating `state` in place. */
function compress(state: Uint32Array, block: Uint32Array, w: Uint32Array) {
  for (let i = 0; i < 16; i++) w[i] = block[i];
  for (let i = 16; i < 64; i++) {
    const s0 = rotate(w[i - 15], 7) ^ rotate(w[i - 15], 18) ^ (w[i - 15] >>> 3);
    const s1 = rotate(w[i - 2], 17) ^ rotate(w[i - 2], 19) ^ (w[i - 2] >>> 10);
    w[i] = (w[i - 16] + s0 + w[i - 7] + s1) | 0;
  }
  let [a, b, c, d, e, f, g, h] = state;
  for (let i = 0; i < 64; i++) {
    const t1 = (h + (rotate(e, 6) ^ rotate(e, 11) ^ rotate(e, 25)) + ((e & f) ^ (~e & g)) + K[i] + w[i]) | 0;
    const t2 = ((rotate(a, 2) ^ rotate(a, 13) ^ rotate(a, 22)) + ((a & b) ^ (a & c) ^ (b & c))) | 0;
    h = g;
    g = f;
    f = e;
    e = (d + t1) | 0;
    d = c;
    c = b;
    b = a;
    a = (t1 + t2) | 0;
  }
  state[0] += a;
  state[1] += b;
  state[2] += c;
  state[3] += d;
  state[4] += e;
  state[5] += f;
  state[6] += g;
  state[7] += h;
}

/** The message, padded the SHA-256 way, as big-endian words. */
function padded(bytes: Uint8Array, alreadyHashed: number): Uint32Array {
  const length = Math.ceil((bytes.length + 9) / BLOCK_BYTES) * BLOCK_BYTES;
  const buffer = new Uint8Array(length);
  buffer.set(bytes);
  buffer[bytes.length] = 0x80;
  const bits = (alreadyHashed + bytes.length) * 8;
  const view = new DataView(buffer.buffer);
  view.setUint32(length - 8, Math.floor(bits / 2 ** 32));
  view.setUint32(length - 4, bits >>> 0);
  const words = new Uint32Array(length / 4);
  for (let i = 0; i < words.length; i++) words[i] = view.getUint32(i * 4);
  return words;
}

/** SHA-256 of `bytes`, continuing from `state` after `alreadyHashed` bytes (one HMAC pad block). */
function sha256From(state: Uint32Array, bytes: Uint8Array, alreadyHashed: number): Uint8Array {
  const words = padded(bytes, alreadyHashed);
  const next = state.slice();
  const w = new Uint32Array(64);
  for (let i = 0; i < words.length; i += 16) compress(next, words.subarray(i, i + 16), w);
  const out = new Uint8Array(32);
  const view = new DataView(out.buffer);
  next.forEach((word, i) => view.setUint32(i * 4, word));
  return out;
}

/** The SHA-256 state after one HMAC pad block (the key XORed with 0x36 or 0x5c). */
function padState(key: Uint8Array, pad: number): Uint32Array {
  const block = new Uint8Array(BLOCK_BYTES).fill(pad);
  key.forEach((byte, i) => (block[i] = byte ^ pad));
  const view = new DataView(block.buffer);
  const words = new Uint32Array(16);
  for (let i = 0; i < 16; i++) words[i] = view.getUint32(i * 4);
  const state = new Uint32Array(INITIAL_STATE);
  compress(state, words, new Uint32Array(64));
  return state;
}

/** Words of a big-endian byte array (whose length is a multiple of 4). */
function toWords(bytes: Uint8Array): Uint32Array {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  return Uint32Array.from({ length: bytes.length / 4 }, (_, i) => view.getUint32(i * 4));
}

/**
 * PBKDF2 with HMAC-SHA256, giving the same bits as crypto.subtle.deriveBits. The loop runs hundreds of
 * thousands of times, so after the first round it works on 32-byte digests in reused word buffers.
 */
export function pbkdf2Sha256(password: Uint8Array, salt: Uint8Array, iterations: number, lengthBits: number): Uint8Array {
  const key = password.length > BLOCK_BYTES ? sha256From(new Uint32Array(INITIAL_STATE), password, 0) : password;
  const inner = padState(key, 0x36);
  const outer = padState(key, 0x5c);
  // One 32-byte digest after a 64-byte pad block, padded: 8 digest words, then 0x80, zeros, and the length in bits.
  const block = new Uint32Array(16);
  block[8] = 0x80000000;
  block[15] = (BLOCK_BYTES + 32) * 8;
  const state = new Uint32Array(8);
  const w = new Uint32Array(64);
  /** HMAC of the 8 words in `block` (a previous digest), left in `block`'s first 8 words. */
  const hmacInPlace = () => {
    state.set(inner);
    compress(state, block, w);
    block.set(state);
    state.set(outer);
    compress(state, block, w);
    block.set(state);
  };

  const blocks = Math.ceil(lengthBits / 256);
  const result = new Uint8Array(blocks * 32);
  for (let index = 1; index <= blocks; index++) {
    const first = new Uint8Array(salt.length + 4);
    first.set(salt);
    new DataView(first.buffer).setUint32(salt.length, index);
    // The first round hashes the salt, which can be any length; the rest hash 32-byte digests.
    block.set(toWords(sha256From(outer, sha256From(inner, first, BLOCK_BYTES), BLOCK_BYTES)));
    const total = block.slice(0, 8);
    for (let i = 1; i < iterations; i++) {
      hmacInPlace();
      for (let j = 0; j < 8; j++) total[j] ^= block[j];
    }
    const view = new DataView(result.buffer);
    total.forEach((word, j) => view.setUint32((index - 1) * 32 + j * 4, word));
  }
  return result.slice(0, lengthBits / 8);
}
