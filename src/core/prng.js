// Copyright (c) Thanh Duy-Steve Author (@thanhduykx) - original contributions. https://github.com/thanhduykx
/**
 * Deterministic hashing and seeded PRNG utilities for IdentityMask.
 * Pure JS, zero external dependencies, safe in both Node and Browser contexts.
 */

/**
 * Computes a 32-bit FNV-1a hash for a string.
 * @param {string} input
 * @returns {number} Unsigned 32-bit integer
 */
export function fnv1a32(input) {
  const str = String(input ?? '');
  let hash = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    hash ^= str.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

/**
 * Formats a 32-bit hash as an 8-char lowercase hex string.
 * @param {string} input
 * @returns {string}
 */
export function shortHashHex(input) {
  return fnv1a32(input).toString(16).padStart(8, '0');
}

/**
 * Mulberry32 deterministic PRNG.
 * @param {number|string} seed
 * @returns {{ next: () => number, int: (min: number, max: number) => number, pick: <T>(arr: readonly T[]) => T, token: (len?: number, alphabet?: string) => string }}
 */
export function createRng(seed) {
  let state = typeof seed === 'number' ? (seed >>> 0) : fnv1a32(String(seed));
  if (state === 0) state = 0x9e3779b9;

  function next() {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  function int(min, max) {
    const lo = Math.ceil(min);
    const hi = Math.floor(max);
    if (hi < lo) {
      throw new RangeError(`Invalid range: [${min}, ${max}]`);
    }
    return Math.floor(next() * (hi - lo + 1)) + lo;
  }

  function pick(arr) {
    if (!Array.isArray(arr) || arr.length === 0) {
      throw new RangeError('Cannot pick from an empty array');
    }
    return arr[int(0, arr.length - 1)];
  }

  function token(len = 6, alphabet = 'abcdefghijklmnopqrstuvwxyz0123456789') {
    let out = '';
    for (let i = 0; i < len; i++) {
      out += alphabet[int(0, alphabet.length - 1)];
    }
    return out;
  }

  return { next, int, pick, token };
}

/**
 * Normalizes a URL or hostname into a clean lowercase domain (stripping leading www.).
 * @param {string} input
 * @returns {string}
 */
export function normalizeDomain(input) {
  if (!input || typeof input !== 'string') return '';
  const trimmed = input.trim();
  if (!trimmed) return '';

  let hostname = '';
  try {
    const withScheme = /^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.test(trimmed)
      ? trimmed
      : `https://${trimmed}`;
    const url = new URL(withScheme);
    hostname = url.hostname.toLowerCase();
  } catch {
    hostname = trimmed.split('/')[0].split(':')[0].toLowerCase();
  }

  if (hostname.startsWith('www.') && hostname.length > 4) {
    hostname = hostname.slice(4);
  }
  return hostname;
}
