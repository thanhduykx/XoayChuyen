// Copyright (c) Thanh Duy-Steve Author (@thanhduykx) - original contributions. https://github.com/thanhduykx
/**
 * IdentityMask MAIN-world fingerprint shield.
 * Runs at document_start before page scripts to isolate Canvas, WebGL, Navigator, and Screen
 * fingerprints per website and rotation epoch.
 */
(() => {
  if (window.__IDENTITY_MASK_PATCHED__) return;
  try {
    Object.defineProperty(window, '__IDENTITY_MASK_PATCHED__', {
      value: true,
      configurable: false,
      enumerable: false,
      writable: false
    });
  } catch {
    window.__IDENTITY_MASK_PATCHED__ = true;
  }

  // --- Minimal self-contained deterministic PRNG matching src/core/prng.js & fingerprint.js ---
  function fnv1a32(input) {
    const str = String(input || '');
    let hash = 0x811c9dc5;
    for (let i = 0; i < str.length; i++) {
      hash ^= str.charCodeAt(i);
      hash = Math.imul(hash, 0x01000193);
    }
    return hash >>> 0;
  }

  function createRng(seed) {
    let state = fnv1a32(seed) || 0x9e3779b9;
    function next() {
      state = (state + 0x6d2b79f5) >>> 0;
      let t = Math.imul(state ^ (state >>> 15), 1 | state);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    }
    function int(min, max) {
      return Math.floor(next() * (max - min + 1)) + min;
    }
    function pick(arr) {
      return arr[int(0, arr.length - 1)];
    }
    return { next, int, pick };
  }

  function normalizeHost(host) {
    const h = String(host || 'default.local').toLowerCase();
    return h.startsWith('www.') && h.length > 4 ? h.slice(4) : h;
  }

  const USER_AGENTS = [
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36',
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
    'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:132.0) Gecko/20100101 Firefox/132.0'
  ];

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

  function buildLocalProfile(host, epoch) {
    const domain = normalizeHost(host);
    const rng = createRng(`fp:${domain}:epoch:${epoch}`);
    const nonZeroDelta = () => {
      const mag = rng.int(1, 2);
      return rng.next() < 0.5 ? -mag : mag;
    };
    const ua = USER_AGENTS[rng.int(0, USER_AGENTS.length - 1)];
    let platform = 'Win32';
    if (ua.includes('Macintosh')) platform = 'MacIntel';
    else if (ua.includes('Linux')) platform = 'Linux x86_64';

    const scr = rng.pick(SCREEN_PROFILES);
    const lang = rng.pick(LANGUAGE_PROFILES);
    const webgl = rng.pick(WEBGL_PROFILES);

    return {
      site: domain,
      epoch,
      canvasNoise: {
        rDelta: nonZeroDelta(),
        gDelta: nonZeroDelta(),
        bDelta: nonZeroDelta(),
        stride: rng.int(7, 29),
        offset: rng.int(0, 15)
      },
      webgl,
      navigator: {
        userAgent: ua,
        platform,
        hardwareConcurrency: rng.pick([4, 6, 8, 12, 16]),
        deviceMemory: rng.pick([4, 8, 16]),
        language: lang.language,
        languages: lang.languages
      },
      screen: {
        width: scr.width,
        height: scr.height,
        availWidth: scr.width,
        availHeight: scr.height - rng.pick([40, 48]),
        colorDepth: scr.colorDepth,
        pixelRatio: scr.pixelRatio
      },
      timezone: rng.pick(TIMEZONES)
    };
  }

  function getEffectiveHost() {
    if (window.location.protocol === 'file:' && !window.location.hostname) {
      return 'local-demo.test';
    }
    return window.location.hostname || 'default.local';
  }

  let shieldEnabled = true;
  let activeProfile = buildLocalProfile(getEffectiveHost(), 0);

  window.addEventListener('__IDENTITY_MASK_SYNC__', (event) => {
    const detail = event?.detail;
    if (!detail) return;
    if (typeof detail.enabled === 'boolean') {
      shieldEnabled = detail.enabled;
    }
    if (detail.fingerprint) {
      activeProfile = detail.fingerprint;
    }
  });

  function applyNoiseToImageData(imageData) {
    if (!shieldEnabled || !activeProfile?.canvasNoise || !imageData?.data) return;
    const data = imageData.data;
    const noise = activeProfile.canvasNoise;
    const totalPixels = Math.floor(data.length / 4);
    const stride = Math.max(1, noise.stride || 13);
    const start = Math.max(0, noise.offset || 0) % stride;
    const clamp = (v) => (v < 0 ? 0 : v > 255 ? 255 : v);

    const rDelta = noise.rDelta || 1;
    const gDelta = noise.gDelta || -1;
    const bDelta = noise.bDelta || 1;

    let perturbed = 0;
    for (let p = start; p < totalPixels; p += stride) {
      const idx = p * 4;
      if (data[idx + 3] === 0) continue;
      data[idx] = clamp(data[idx] + rDelta);
      data[idx + 1] = clamp(data[idx + 1] + gDelta);
      data[idx + 2] = clamp(data[idx + 2] + bDelta);
      perturbed++;
    }
    if (perturbed === 0) {
      for (let p = 0; p < totalPixels; p++) {
        const idx = p * 4;
        if (data[idx + 3] !== 0) {
          data[idx] = clamp(data[idx] + rDelta);
          data[idx + 1] = clamp(data[idx + 1] + gDelta);
          data[idx + 2] = clamp(data[idx + 2] + bDelta);
          break;
        }
      }
    }
  }

  // --- Canvas 2D & OffscreenCanvas Hooks ---
  const origGetImageData = CanvasRenderingContext2D.prototype.getImageData;
  const origToDataURL = HTMLCanvasElement.prototype.toDataURL;
  const origToBlob = HTMLCanvasElement.prototype.toBlob;

  if (typeof OffscreenCanvasRenderingContext2D !== 'undefined' && OffscreenCanvasRenderingContext2D.prototype?.getImageData) {
    const origOffscreenGetImageData = OffscreenCanvasRenderingContext2D.prototype.getImageData;
    OffscreenCanvasRenderingContext2D.prototype.getImageData = function (...args) {
      const imgData = origOffscreenGetImageData.apply(this, args);
      if (shieldEnabled) {
        applyNoiseToImageData(imgData);
      }
      return imgData;
    };

    if (typeof OffscreenCanvas !== 'undefined' && OffscreenCanvas.prototype?.convertToBlob) {
      const origConvertToBlob = OffscreenCanvas.prototype.convertToBlob;
      OffscreenCanvas.prototype.convertToBlob = function (...args) {
        if (!shieldEnabled || !this.width || !this.height) return origConvertToBlob.apply(this, args);
        try {
          const clone = new OffscreenCanvas(this.width, this.height);
          const ctx = clone.getContext('2d');
          if (ctx) {
            ctx.drawImage(this, 0, 0);
            const imgData = origOffscreenGetImageData.call(ctx, 0, 0, this.width, this.height);
            applyNoiseToImageData(imgData);
            ctx.putImageData(imgData, 0, 0);
            return origConvertToBlob.apply(clone, args);
          }
        } catch {
          // Fallback if 2d context unavailable or canvas is tainted
        }
        return origConvertToBlob.apply(this, args);
      };
    }
  }

  function cloneCanvasWithNoise(sourceCanvas) {
    const w = sourceCanvas.width;
    const h = sourceCanvas.height;
    if (!w || !h) return sourceCanvas;
    const clone = document.createElement('canvas');
    clone.width = w;
    clone.height = h;
    const ctx = clone.getContext('2d');
    if (!ctx) return sourceCanvas;
    ctx.drawImage(sourceCanvas, 0, 0);
    const imgData = origGetImageData.call(ctx, 0, 0, w, h);
    applyNoiseToImageData(imgData);
    ctx.putImageData(imgData, 0, 0);
    return clone;
  }

  CanvasRenderingContext2D.prototype.getImageData = function (...args) {
    const imgData = origGetImageData.apply(this, args);
    if (shieldEnabled) {
      applyNoiseToImageData(imgData);
    }
    return imgData;
  };

  HTMLCanvasElement.prototype.toDataURL = function (...args) {
    if (!shieldEnabled || !this.width || !this.height) return origToDataURL.apply(this, args);
    try {
      const noisy = cloneCanvasWithNoise(this);
      return origToDataURL.apply(noisy, args);
    } catch {
      // Fallback for tainted canvases
    }
    return origToDataURL.apply(this, args);
  };

  HTMLCanvasElement.prototype.toBlob = function (callback, ...args) {
    if (!shieldEnabled || !this.width || !this.height) return origToBlob.call(this, callback, ...args);
    try {
      const noisy = cloneCanvasWithNoise(this);
      return origToBlob.call(noisy, callback, ...args);
    } catch {
      // Fallback for tainted canvases
    }
    return origToBlob.call(this, callback, ...args);
  };

  // --- WebGL Hooks ---
  function patchWebGL(Proto) {
    if (!Proto || !Proto.prototype?.getParameter) return;
    const origGetParam = Proto.prototype.getParameter;
    Proto.prototype.getParameter = function (param) {
      if (shieldEnabled && activeProfile?.webgl) {
        if (param === 37445) return activeProfile.webgl.vendor;   // UNMASKED_VENDOR_WEBGL
        if (param === 37446) return activeProfile.webgl.renderer; // UNMASKED_RENDERER_WEBGL
      }
      return origGetParam.call(this, param);
    };
  }
  patchWebGL(window.WebGLRenderingContext);
  patchWebGL(window.WebGL2RenderingContext);

  // --- Navigator & Screen Hooks ---
  function buildUserAgentData(ua, navPlatform) {
    if (!ua || ua.includes('Firefox/')) return undefined;
    const chromeMatch = /Chrome\/(\d+)\.(\d+\.\d+\.\d+)/.exec(ua);
    const major = chromeMatch ? chromeMatch[1] : '131';
    const fullVersion = chromeMatch ? `${major}.${chromeMatch[2]}` : '131.0.0.0';

    let chPlatform = 'Windows';
    let platformVersion = '15.0.0';
    if (navPlatform === 'MacIntel' || ua.includes('Macintosh')) {
      chPlatform = 'macOS';
      platformVersion = '14.5.0';
    } else if (navPlatform === 'Linux x86_64' || ua.includes('Linux')) {
      chPlatform = 'Linux';
      platformVersion = '6.8.0';
    }

    const makeBrands = (ver) => [
      { brand: 'Google Chrome', version: ver },
      { brand: 'Chromium', version: ver },
      { brand: 'Not_A Brand', version: ver.includes('.') ? '24.0.0.0' : '24' }
    ];

    const highEntropyMap = {
      architecture: 'x86',
      bitness: '64',
      formFactors: ['Desktop'],
      fullVersionList: makeBrands(fullVersion),
      model: '',
      platformVersion,
      uaFullVersion: fullVersion,
      wow64: false
    };

    const uaData = typeof NavigatorUAData !== 'undefined' && NavigatorUAData?.prototype
      ? Object.create(NavigatorUAData.prototype)
      : {};

    Object.defineProperties(uaData, {
      brands: {
        get: () => makeBrands(major),
        enumerable: true,
        configurable: true
      },
      mobile: {
        get: () => false,
        enumerable: true,
        configurable: true
      },
      platform: {
        get: () => chPlatform,
        enumerable: true,
        configurable: true
      },
      getHighEntropyValues: {
        value(hints) {
          const out = {
            brands: makeBrands(major),
            mobile: false,
            platform: chPlatform
          };
          if (Array.isArray(hints) || (hints && typeof hints[Symbol.iterator] === 'function')) {
            for (const hint of hints) {
              if (Object.prototype.hasOwnProperty.call(highEntropyMap, hint)) {
                const val = highEntropyMap[hint];
                out[hint] = Array.isArray(val) ? val.map((item) => (item && typeof item === 'object' ? { ...item } : item)) : val;
              }
            }
          }
          return Promise.resolve(out);
        },
        enumerable: true,
        configurable: true
      },
      toJSON: {
        value() {
          return {
            brands: makeBrands(major),
            mobile: false,
            platform: chPlatform
          };
        },
        enumerable: true,
        configurable: true
      }
    });

    return uaData;
  }

  let cachedUaDataKey = '';
  let cachedUaDataVal = undefined;
  function getSpoofedUserAgentData() {
    const ua = activeProfile?.navigator?.userAgent || '';
    const plat = activeProfile?.navigator?.platform || '';
    const key = `${ua}|${plat}`;
    if (key !== cachedUaDataKey) {
      cachedUaDataKey = key;
      cachedUaDataVal = buildUserAgentData(ua, plat);
    }
    return cachedUaDataVal;
  }

  function safeDefineGetter(obj, prop, spoofGetter) {
    try {
      const desc = Object.getOwnPropertyDescriptor(obj, prop);
      if (desc && !desc.configurable) return;
      const origGet = desc?.get;
      Object.defineProperty(obj, prop, {
        get() {
          if (shieldEnabled) return spoofGetter();
          return origGet ? origGet.call(this) : undefined;
        },
        configurable: true,
        enumerable: desc ? desc.enumerable : true
      });
    } catch {
      // Ignore non-configurable properties
    }
  }

  const navProto = Navigator.prototype;
  safeDefineGetter(navProto, 'userAgent', () => activeProfile.navigator.userAgent);
  safeDefineGetter(navProto, 'hardwareConcurrency', () => activeProfile.navigator.hardwareConcurrency);
  safeDefineGetter(navProto, 'deviceMemory', () => activeProfile.navigator.deviceMemory);
  safeDefineGetter(navProto, 'platform', () => activeProfile.navigator.platform);
  safeDefineGetter(navProto, 'language', () => activeProfile.navigator.language);
  safeDefineGetter(navProto, 'languages', () => Object.freeze([...activeProfile.navigator.languages]));
  safeDefineGetter(navProto, 'userAgentData', getSpoofedUserAgentData);

  const scrProto = Screen.prototype;
  safeDefineGetter(scrProto, 'width', () => activeProfile.screen.width);
  safeDefineGetter(scrProto, 'height', () => activeProfile.screen.height);
  safeDefineGetter(scrProto, 'availWidth', () => activeProfile.screen.availWidth);
  safeDefineGetter(scrProto, 'availHeight', () => activeProfile.screen.availHeight);
  safeDefineGetter(scrProto, 'colorDepth', () => activeProfile.screen.colorDepth);
  safeDefineGetter(scrProto, 'pixelDepth', () => activeProfile.screen.colorDepth);
  safeDefineGetter(window, 'devicePixelRatio', () => activeProfile.screen.pixelRatio);

  // --- Timezone Hook ---
  const TIMEZONE_OFFSETS = {
    'Asia/Ho_Chi_Minh': -420,
    'Asia/Bangkok': -420,
    'Asia/Singapore': -480
  };

  if (typeof Intl !== 'undefined' && Intl.DateTimeFormat?.prototype?.resolvedOptions) {
    const explicitTzInstances = new WeakSet();
    const OrigDateTimeFormat = Intl.DateTimeFormat;
    const origResolvedOptions = OrigDateTimeFormat.prototype.resolvedOptions;

    Intl.DateTimeFormat = new Proxy(OrigDateTimeFormat, {
      apply(target, thisArg, args) {
        const instance = Reflect.apply(target, thisArg, args);
        if (args[1]?.timeZone != null && instance && typeof instance === 'object') {
          explicitTzInstances.add(instance);
        }
        return instance;
      },
      construct(target, args, newTarget) {
        const instance = Reflect.construct(target, args, newTarget);
        if (args[1]?.timeZone != null && instance && typeof instance === 'object') {
          explicitTzInstances.add(instance);
        }
        return instance;
      }
    });

    OrigDateTimeFormat.prototype.resolvedOptions = function (...args) {
      const opts = origResolvedOptions.apply(this, args);
      if (shieldEnabled && activeProfile?.timezone && !explicitTzInstances.has(this) && opts && typeof opts === 'object') {
        opts.timeZone = activeProfile.timezone;
      }
      return opts;
    };
  }

  if (Date.prototype?.getTimezoneOffset) {
    const origGetTimezoneOffset = Date.prototype.getTimezoneOffset;
    Date.prototype.getTimezoneOffset = function () {
      const orig = origGetTimezoneOffset.call(this);
      if (Number.isNaN(orig)) return orig;
      if (shieldEnabled && activeProfile?.timezone && activeProfile.timezone in TIMEZONE_OFFSETS) {
        return TIMEZONE_OFFSETS[activeProfile.timezone];
      }
      return orig;
    };
  }

  // --- AudioContext Fingerprint Hook ---
  if (typeof AudioBuffer !== 'undefined' && AudioBuffer.prototype?.getChannelData) {
    const patchedChannelData = new WeakSet();
    const origGetChannelData = AudioBuffer.prototype.getChannelData;
    AudioBuffer.prototype.getChannelData = function (...args) {
      const data = origGetChannelData.apply(this, args);
      if (shieldEnabled && data && data.length > 0 && !patchedChannelData.has(data)) {
        patchedChannelData.add(data);
        const noise = activeProfile?.canvasNoise;
        const delta = ((noise?.rDelta || 1) * 1e-7);
        const stride = Math.max(17, (noise?.stride || 13) * 11);
        for (let i = (noise?.offset || 0) % stride; i < data.length; i += stride) {
          data[i] = data[i] + delta;
        }
      }
      return data;
    };
  }
})();
