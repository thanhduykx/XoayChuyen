// Copyright (c) Thanh Duy-Steve Author (@thanhduykx) - original contributions. https://github.com/thanhduykx
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';

function createBrowserSandbox() {
  const listeners = new Map();

  class NavigatorUAData {}
  class Navigator {}
  class Screen {}
  class CanvasRenderingContext2D {
    drawImage() {}
    putImageData(imgData) {
      this._putData = imgData;
    }
  }
  class HTMLCanvasElement {
    constructor(w = 10, h = 10) {
      this.width = w;
      this.height = h;
      this._ctx = new CanvasRenderingContext2D();
    }
    getContext(type) {
      return type === '2d' ? this._ctx : null;
    }
  }
  class OffscreenCanvasRenderingContext2D {
    drawImage() {}
    putImageData(imgData) {
      this._putData = imgData;
    }
  }
  class OffscreenCanvas {
    constructor(w = 10, h = 10) {
      this.width = w;
      this.height = h;
      this._ctx = new OffscreenCanvasRenderingContext2D();
    }
    getContext(type) {
      return type === '2d' ? this._ctx : null;
    }
  }
  class WebGLRenderingContext {}
  class AudioBuffer {
    constructor(channels) {
      this._channels = channels;
    }
  }

  const origUaData = Object.assign(Object.create(NavigatorUAData.prototype), {
    brands: [{ brand: 'Orig', version: '99' }],
    mobile: false,
    platform: 'Windows'
  });

  Object.defineProperties(Navigator.prototype, {
    userAgent: { get: () => 'OrigUA', configurable: true, enumerable: true },
    platform: { get: () => 'OrigPlatform', configurable: true, enumerable: true },
    hardwareConcurrency: { get: () => 2, configurable: true, enumerable: true },
    deviceMemory: { get: () => 2, configurable: true, enumerable: true },
    language: { get: () => 'en-US', configurable: true, enumerable: true },
    languages: { get: () => ['en-US'], configurable: true, enumerable: true },
    userAgentData: { get: () => origUaData, configurable: true, enumerable: true }
  });

  Object.defineProperties(Screen.prototype, {
    width: { get: () => 800, configurable: true, enumerable: true },
    height: { get: () => 600, configurable: true, enumerable: true },
    availWidth: { get: () => 800, configurable: true, enumerable: true },
    availHeight: { get: () => 560, configurable: true, enumerable: true },
    colorDepth: { get: () => 24, configurable: true, enumerable: true },
    pixelDepth: { get: () => 24, configurable: true, enumerable: true }
  });

  CanvasRenderingContext2D.prototype.getImageData = function (_x, _y, w, h) {
    const data = new Uint8ClampedArray(w * h * 4);
    for (let i = 0; i < data.length; i += 4) {
      data[i] = 100;
      data[i + 1] = 120;
      data[i + 2] = 140;
      data[i + 3] = 255;
    }
    return { data, width: w, height: h };
  };

  OffscreenCanvasRenderingContext2D.prototype.getImageData = function (_x, _y, w, h) {
    const data = new Uint8ClampedArray(w * h * 4);
    for (let i = 0; i < data.length; i += 4) {
      data[i] = 100;
      data[i + 1] = 120;
      data[i + 2] = 140;
      data[i + 3] = 255;
    }
    return { data, width: w, height: h };
  };

  HTMLCanvasElement.prototype.toDataURL = function () {
    const put = this._ctx?._putData?.data;
    return put ? `data:image/png;px=${put[0]},${put[1]},${put[2]}` : 'data:image/png;base64,orig';
  };
  HTMLCanvasElement.prototype.toBlob = function (cb) {
    const put = this._ctx?._putData?.data;
    cb(put ? { px: [put[0], put[1], put[2]] } : { orig: true });
  };
  OffscreenCanvas.prototype.convertToBlob = async function () {
    const put = this._ctx?._putData?.data;
    return put ? { px: [put[0], put[1], put[2]] } : { orig: true };
  };

  WebGLRenderingContext.prototype.getParameter = function (param) {
    return `orig-${param}`;
  };

  AudioBuffer.prototype.getChannelData = function (ch) {
    return this._channels[ch];
  };

  const sandbox = {
    NavigatorUAData,
    Navigator,
    Screen,
    CanvasRenderingContext2D,
    HTMLCanvasElement,
    OffscreenCanvasRenderingContext2D,
    OffscreenCanvas,
    WebGLRenderingContext,
    AudioBuffer,
    navigator: Object.create(Navigator.prototype),
    screen: Object.create(Screen.prototype),
    devicePixelRatio: 1,
    location: { protocol: 'https:', hostname: 'shopee.vn' },
    document: {
      createElement: (tag) => (tag === 'canvas' ? new HTMLCanvasElement() : { width: 0, height: 0, getContext: () => null })
    },
    Date: class MockDate extends Date {},
    Intl: {
      DateTimeFormat: class MockDateTimeFormat {
        constructor(_locale, options = {}) {
          this._explicitTz = options?.timeZone;
        }
        resolvedOptions() {
          return { timeZone: this._explicitTz || 'UTC' };
        }
      }
    },
    addEventListener(type, fn) {
      if (!listeners.has(type)) listeners.set(type, []);
      listeners.get(type).push(fn);
    },
    dispatchSync(detail) {
      const fns = listeners.get('__IDENTITY_MASK_SYNC__') || [];
      for (const fn of fns) fn({ detail });
    },
    Object,
    Array,
    Promise,
    Math,
    Number,
    String,
    Boolean,
    WeakSet,
    Proxy,
    Reflect,
    Uint8ClampedArray,
    Float32Array
  };

  sandbox.window = sandbox;
  sandbox.Date.prototype.getTimezoneOffset = function () {
    if (!(this instanceof Date)) throw new TypeError('Not a Date');
    return Number.isNaN(this.getTime()) ? NaN : 0;
  };

  const scriptPath = path.resolve('src/content/page-inject.js');
  const code = fs.readFileSync(scriptPath, 'utf8');
  vm.runInNewContext(code, sandbox);

  return { sandbox, origUaData };
}

test('page-inject spoofs navigator.userAgentData for Chrome/macOS/Linux, hides it for Firefox, and restores on disable', async () => {
  const { sandbox, origUaData } = createBrowserSandbox();

  // Sync macOS Chrome profile
  sandbox.dispatchSync({
    enabled: true,
    fingerprint: {
      canvasNoise: { rDelta: 1, gDelta: -1, bDelta: 2, stride: 7, offset: 0 },
      webgl: { vendor: 'Google Inc. (Apple)', renderer: 'ANGLE (Apple, Apple M2, OpenGL 4.1)' },
      navigator: {
        userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
        platform: 'MacIntel',
        hardwareConcurrency: 8,
        deviceMemory: 8,
        language: 'vi-VN',
        languages: ['vi-VN', 'vi']
      },
      screen: { width: 1440, height: 900, availWidth: 1440, availHeight: 860, colorDepth: 24, pixelRatio: 2 },
      timezone: 'Asia/Singapore'
    }
  });

  const uad = sandbox.navigator.userAgentData;
  assert.ok(uad);
  assert.equal(uad instanceof sandbox.NavigatorUAData, true);
  assert.equal(uad.platform, 'macOS');
  assert.equal(uad.mobile, false);
  assert.equal(uad.brands[0].brand, 'Google Chrome');
  assert.equal(uad.brands[0].version, '131');
  assert.deepEqual(JSON.parse(JSON.stringify(uad.toJSON())), {
    brands: JSON.parse(JSON.stringify(uad.brands)),
    mobile: false,
    platform: 'macOS'
  });

  const hi = await uad.getHighEntropyValues(['architecture', 'bitness', 'platformVersion', 'uaFullVersion', 'fullVersionList']);
  assert.equal(hi.platform, 'macOS');
  assert.equal(hi.architecture, 'x86');
  assert.equal(hi.bitness, '64');
  assert.equal(hi.platformVersion, '14.5.0');
  assert.equal(hi.uaFullVersion, '131.0.0.0');
  assert.equal(hi.fullVersionList[0].version, '131.0.0.0');

  // Timezone & WebGL checks (explicit timeZone must be preserved; invalid Date must stay NaN)
  assert.equal(new sandbox.Date().getTimezoneOffset(), -480);
  assert.equal(Number.isNaN(new sandbox.Date(NaN).getTimezoneOffset()), true);
  assert.throws(() => sandbox.Date.prototype.getTimezoneOffset.call({}), TypeError);
  assert.equal(new sandbox.Intl.DateTimeFormat().resolvedOptions().timeZone, 'Asia/Singapore');
  assert.equal(new sandbox.Intl.DateTimeFormat('en-US', { timeZone: 'UTC' }).resolvedOptions().timeZone, 'UTC');
  const gl = new sandbox.WebGLRenderingContext();
  assert.equal(gl.getParameter(37445), 'Google Inc. (Apple)');
  assert.equal(gl.getParameter(37446), 'ANGLE (Apple, Apple M2, OpenGL 4.1)');

  // Canvas 2D & OffscreenCanvas hooks perturb pixels when enabled
  const canvasEl = new sandbox.HTMLCanvasElement(10, 10);
  assert.equal(canvasEl.toDataURL(), 'data:image/png;px=101,119,142');
  const blobRes = await new Promise((resolve) => canvasEl.toBlob(resolve));
  assert.deepEqual(blobRes, { px: [101, 119, 142] });
  const offscreen = new sandbox.OffscreenCanvas(10, 10);
  const offImg = offscreen.getContext('2d').getImageData(0, 0, 10, 10);
  assert.equal(offImg.data[0], 101);
  const offBlob = await offscreen.convertToBlob();
  assert.deepEqual(offBlob, { px: [101, 119, 142] });

  // Sync Linux Chrome profile -> userAgentData platform is Linux
  sandbox.dispatchSync({
    enabled: true,
    fingerprint: {
      canvasNoise: { rDelta: 1, gDelta: -1, bDelta: 2, stride: 7, offset: 0 },
      webgl: { vendor: 'Google Inc. (Intel)', renderer: 'Intel UHD' },
      navigator: {
        userAgent: 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
        platform: 'Linux x86_64',
        hardwareConcurrency: 8,
        deviceMemory: 8,
        language: 'en-US',
        languages: ['en-US']
      },
      screen: { width: 1920, height: 1080, availWidth: 1920, availHeight: 1040, colorDepth: 24, pixelRatio: 1 },
      timezone: 'Asia/Bangkok'
    }
  });
  assert.equal(sandbox.navigator.userAgentData.platform, 'Linux');

  // Sync Firefox profile -> userAgentData should be undefined
  sandbox.dispatchSync({
    enabled: true,
    fingerprint: {
      canvasNoise: { rDelta: 1, gDelta: -1, bDelta: 2, stride: 7, offset: 0 },
      webgl: { vendor: 'Google Inc. (NVIDIA)', renderer: 'RTX 3060' },
      navigator: {
        userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:132.0) Gecko/20100101 Firefox/132.0',
        platform: 'Win32',
        hardwareConcurrency: 4,
        deviceMemory: 4,
        language: 'en-US',
        languages: ['en-US']
      },
      screen: { width: 1920, height: 1080, availWidth: 1920, availHeight: 1040, colorDepth: 24, pixelRatio: 1 },
      timezone: 'Asia/Ho_Chi_Minh'
    }
  });
  assert.equal(sandbox.navigator.userAgentData, undefined);
  assert.equal(new sandbox.Date().getTimezoneOffset(), -420);

  // AudioBuffer perturbs each channel once without double-perturbing
  const ch0 = new Float32Array(100);
  const ch1 = new Float32Array(100);
  const audioBuf = new sandbox.AudioBuffer([ch0, ch1]);
  const d0First = audioBuf.getChannelData(0)[0];
  const d0Second = audioBuf.getChannelData(0)[0];
  const d1First = audioBuf.getChannelData(1)[0];
  assert.notEqual(d0First, 0);
  assert.equal(d0First, d0Second);
  assert.notEqual(d1First, 0);

  // Disabling shield restores original values
  sandbox.dispatchSync({ enabled: false });
  assert.equal(sandbox.navigator.userAgentData, origUaData);
  assert.equal(sandbox.navigator.platform, 'OrigPlatform');
  assert.equal(new sandbox.Date().getTimezoneOffset(), 0);
  assert.equal(gl.getParameter(37445), 'orig-37445');
  assert.equal(canvasEl.toDataURL(), 'data:image/png;base64,orig');
  assert.deepEqual(await offscreen.convertToBlob(), { orig: true });
});
