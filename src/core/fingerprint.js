// Copyright (c) Thanh Duy-Steve Author (@thanhduykx) - original contributions. https://github.com/thanhduykx
import { createRng, normalizeDomain, shortHashHex } from './prng.js';

const USER_AGENTS = [
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36',
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:132.0) Gecko/20100101 Firefox/132.0'
];

const PLATFORMS = ['Win32', 'MacIntel', 'Linux x86_64'];

const WEBGL_PROFILES = [
  { vendor: 'Google Inc. (NVIDIA)', renderer: 'ANGLE (NVIDIA, NVIDIA GeForce RTX 3060 Direct3D11 vs_5_0 ps_5_0, D3D11)' },
  { vendor: 'Google Inc. (Intel)', renderer: 'ANGLE (Intel, Intel(R) UHD Graphics 630 Direct3D11 vs_5_0 ps_5_0, D3D11)' },
  { vendor: 'Google Inc. (AMD)', renderer: 'ANGLE (AMD, AMD Radeon RX 6600 Direct3D11 vs_5_0 ps_5_0, D3D11)' },
  { vendor: 'Google Inc. (Apple)', renderer: 'ANGLE (Apple, Apple M2, OpenGL 4.1)' },
  { vendor: 'Google Inc. (Intel)', renderer: 'ANGLE (Intel, Intel(R) Iris(R) Xe Graphics Direct3D11 vs_5_0 ps_5_0, D3D11)' }
];

const SCREEN_PROFILES = [
  { width: 1920, height: 1080, colorDepth: 24, pixelRatio: 1 },
  { width: 1536, height: 864, colorDepth: 24, pixelRatio: 1.25 },
  { width: 1440, height: 900, colorDepth: 24, pixelRatio: 2 },
  { width: 1366, height: 768, colorDepth: 24, pixelRatio: 1 },
  { width: 2560, height: 1440, colorDepth: 24, pixelRatio: 1 }
];

const LANGUAGE_PROFILES = [
  { language: 'vi-VN', languages: ['vi-VN', 'vi', 'en-US', 'en'] },
  { language: 'en-US', languages: ['en-US', 'en', 'vi-VN'] },
  { language: 'vi', languages: ['vi', 'vi-VN', 'en'] }
];

const TIMEZONES = [
  'Asia/Ho_Chi_Minh',
  'Asia/Bangkok',
  'Asia/Singapore'
];

/**
 * Generates a deterministic browser fingerprint spoofing profile for (site, epoch).
 * @param {string} site
 * @param {number|string} [epoch=0]
 * @returns {object}
 */
export function generateFingerprintProfile(site, epoch = 0) {
  const domain = normalizeDomain(site) || 'default.local';
  const seedKey = `fp:${domain}:epoch:${epoch}`;
  const rng = createRng(seedKey);
  const seedHex = shortHashHex(seedKey);

  const nonZeroDelta = () => {
    const mag = rng.int(1, 2);
    return rng.next() < 0.5 ? -mag : mag;
  };

  const uaIndex = rng.int(0, USER_AGENTS.length - 1);
  const userAgent = USER_AGENTS[uaIndex];
  let platform = 'Win32';
  if (userAgent.includes('Macintosh')) platform = 'MacIntel';
  else if (userAgent.includes('Linux')) platform = 'Linux x86_64';
  else if (!userAgent.includes('Windows')) platform = rng.pick(PLATFORMS);

  const screenBase = rng.pick(SCREEN_PROFILES);
  const langProfile = rng.pick(LANGUAGE_PROFILES);
  const webgl = rng.pick(WEBGL_PROFILES);

  return {
    site: domain,
    epoch: Number(epoch) || 0,
    seed: seedHex,
    canvasNoise: {
      rDelta: nonZeroDelta(),
      gDelta: nonZeroDelta(),
      bDelta: nonZeroDelta(),
      stride: rng.int(7, 29),
      offset: rng.int(0, 15)
    },
    webgl,
    navigator: {
      userAgent,
      platform,
      hardwareConcurrency: rng.pick([4, 6, 8, 12, 16]),
      deviceMemory: rng.pick([4, 8, 16]),
      language: langProfile.language,
      languages: [...langProfile.languages]
    },
    screen: {
      width: screenBase.width,
      height: screenBase.height,
      availWidth: screenBase.width,
      availHeight: screenBase.height - rng.pick([40, 48]),
      colorDepth: screenBase.colorDepth,
      pixelRatio: screenBase.pixelRatio
    },
    timezone: rng.pick(TIMEZONES)
  };
}

/**
 * Applies imperceptible, deterministic pixel noise to an RGBA buffer in-place.
 * Modifies selected pixels by ±1..2 RGB units so canvas fingerprint hashes
 * remain consistent per (site, epoch) but differ across sites or rotations.
 *
 * @param {Uint8ClampedArray|Uint8Array|number[]} data - RGBA byte buffer (length = width * height * 4)
 * @param {number} width
 * @param {number} height
 * @param {{ rDelta: number, gDelta: number, bDelta: number, stride: number, offset: number }} noise
 * @returns {number} Number of pixels perturbed
 */
export function applyCanvasNoiseToPixels(data, width, height, noise) {
  if (!data || !noise || data.length < 4) return 0;
  const totalPixels = Math.min(Math.floor(data.length / 4), Math.max(0, width * height));
  if (totalPixels === 0) return 0;

  const stride = Math.max(1, Number(noise.stride) || 13);
  const start = Math.max(0, Number(noise.offset) || 0) % stride;
  const clampByte = (v) => (v < 0 ? 0 : v > 255 ? 255 : v);

  let perturbed = 0;
  for (let p = start; p < totalPixels; p += stride) {
    const idx = p * 4;
    // Skip completely transparent pixels so blank backgrounds remain untouched
    if (data[idx + 3] === 0) continue;

    data[idx] = clampByte(data[idx] + (noise.rDelta || 1));
    data[idx + 1] = clampByte(data[idx + 1] + (noise.gDelta || -1));
    data[idx + 2] = clampByte(data[idx + 2] + (noise.bDelta || 1));
    perturbed++;
  }

  // Guarantee at least 1 pixel is perturbed if buffer has any non-transparent pixels
  if (perturbed === 0) {
    for (let p = 0; p < totalPixels; p++) {
      const idx = p * 4;
      if (data[idx + 3] !== 0) {
        data[idx] = clampByte(data[idx] + (noise.rDelta || 1));
        data[idx + 1] = clampByte(data[idx + 1] + (noise.gDelta || -1));
        data[idx + 2] = clampByte(data[idx + 2] + (noise.bDelta || 1));
        perturbed = 1;
        break;
      }
    }
  }

  return perturbed;
}
