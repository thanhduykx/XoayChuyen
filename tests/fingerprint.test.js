// Copyright (c) Thanh Duy-Steve Author (@thanhduykx) - original contributions. https://github.com/thanhduykx
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  generateFingerprintProfile,
  applyCanvasNoiseToPixels
} from '../src/core/fingerprint.js';

test('generateFingerprintProfile is deterministic per (site, epoch) and diverges on rotation or other site', () => {
  const fpA0 = generateFingerprintProfile('shopee.vn', 0);
  const fpA0Repeat = generateFingerprintProfile('https://www.shopee.vn', 0);
  const fpA1 = generateFingerprintProfile('shopee.vn', 1);
  const fpB0 = generateFingerprintProfile('facebook.com', 0);

  assert.deepEqual(fpA0, fpA0Repeat);
  assert.notEqual(fpA0.seed, fpA1.seed);
  assert.notEqual(fpA0.seed, fpB0.seed);
  assert.notEqual(fpA0.canvasNoise.rDelta, 0);
  assert.notEqual(fpA0.canvasNoise.gDelta, 0);
  assert.notEqual(fpA0.canvasNoise.bDelta, 0);
});

test('applyCanvasNoiseToPixels perturbs pixels deterministically and preserves transparency', () => {
  const fpSiteA = generateFingerprintProfile('shopee.vn', 0);
  const fpSiteB = generateFingerprintProfile('lazada.vn', 0);

  const makeBuffer = () => {
    const buf = new Uint8ClampedArray(10 * 10 * 4);
    for (let i = 0; i < 100; i++) {
      const idx = i * 4;
      buf[idx] = 100;
      buf[idx + 1] = 150;
      buf[idx + 2] = 200;
      buf[idx + 3] = i === 0 ? 0 : 255; // pixel 0 is transparent
    }
    return buf;
  };

  const bufA1 = makeBuffer();
  const bufA2 = makeBuffer();
  const bufB = makeBuffer();

  const countA1 = applyCanvasNoiseToPixels(bufA1, 10, 10, fpSiteA.canvasNoise);
  const countA2 = applyCanvasNoiseToPixels(bufA2, 10, 10, fpSiteA.canvasNoise);
  const countB = applyCanvasNoiseToPixels(bufB, 10, 10, fpSiteB.canvasNoise);

  assert.ok(countA1 > 0);
  assert.ok(countB > 0);
  assert.deepEqual(bufA1, bufA2);
  assert.notDeepEqual(bufA1, bufB);

  // Transparent pixel 0 must remain untouched
  assert.equal(bufA1[0], 100);
  assert.equal(bufA1[3], 0);
});

test('applyCanvasNoiseToPixels handles empty buffers safely', () => {
  const fp = generateFingerprintProfile('example.com', 0);
  assert.equal(applyCanvasNoiseToPixels(new Uint8ClampedArray(0), 0, 0, fp.canvasNoise), 0);
  assert.equal(applyCanvasNoiseToPixels(null, 10, 10, fp.canvasNoise), 0);
});
