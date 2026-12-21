// Copyright (c) Thanh Duy-Steve Author (@thanhduykx) - original contributions. https://github.com/thanhduykx
/**
 * IdentityMask isolated-world content script.
 * Syncs per-site fingerprint profiles with MAIN-world page-inject.js
 * and executes form autofill on demand.
 */
(() => {
  const site = window.location.protocol === 'file:' && !window.location.hostname
    ? 'local-demo.test'
    : window.location.hostname;
  if (!site) return;

  function normalizeHost(host) {
    const h = String(host || '').trim().toLowerCase();
    return h.startsWith('www.') && h.length > 4 ? h.slice(4) : h;
  }

  function syncToMainWorld(profile, settings) {
    window.dispatchEvent(
      new CustomEvent('__IDENTITY_MASK_SYNC__', {
        detail: {
          enabled: settings?.fingerprintShield !== false,
          ...(profile?.fingerprint ? { fingerprint: profile.fingerprint } : {})
        }
      })
    );
  }

  // Initial sync at document_start
  chrome.runtime.sendMessage({ type: 'GET_SITE_PROFILE', site })
    .then((res) => {
      if (res?.ok && res.profile) {
        syncToMainWorld(res.profile, res.settings);
      }
    })
    .catch(() => {});

  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (message?.type === 'IDENTITY_ROTATED') {
      const targetSite = normalizeHost(message.profile?.site);
      if (targetSite && targetSite !== normalizeHost(site)) {
        return false;
      }
      syncToMainWorld(message.profile, message.settings);
      try {
        window.localStorage?.clear();
        window.sessionStorage?.clear();
      } catch {
        // Ignore restricted storage frames
      }
      sendResponse({ ok: true });
      return false;
    }

    if (message?.type === 'SETTINGS_UPDATED') {
      syncToMainWorld(null, message.settings);
      sendResponse({ ok: true });
      return false;
    }

    if (message?.type === 'AUTOFILL_PAGE') {
      if (window !== window.top) return false;
      (async () => {
        try {
          const [{ autofillDocument }, profileRes] = await Promise.all([
            import(chrome.runtime.getURL('src/core/autofill.js')),
            message.profile
              ? Promise.resolve({ ok: true, profile: message.profile })
              : chrome.runtime.sendMessage({ type: 'GET_SITE_PROFILE', site })
          ]);

          if (!profileRes?.ok || !profileRes.profile) {
            sendResponse({ ok: false, error: 'Không lấy được hồ sơ cho trang này.' });
            return;
          }

          const { persona, emailAlias } = profileRes.profile;
          const result = autofillDocument(document, persona, emailAlias);
          sendResponse({ ok: true, ...result });
        } catch (err) {
          sendResponse({ ok: false, error: err?.message || String(err) });
        }
      })();
      return true;
    }

    return false;
  });
})();
