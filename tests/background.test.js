// Copyright (c) Thanh Duy-Steve Author (@thanhduykx) - original contributions. https://github.com/thanhduykx
import test from 'node:test';
import assert from 'node:assert/strict';

test('background service worker handles profile creation, rotation, cookie clearing, and non-http navigation auto-clear', async () => {
  const storage = {};
  const removedCookies = [];
  const sentTabMessages = [];
  const listeners = {
    onMessage: null,
    onUpdated: null,
    onRemoved: null
  };

  globalThis.chrome = {
    storage: {
      local: {
        async get(key) {
          return { [key]: storage[key] };
        },
        async set(obj) {
          Object.assign(storage, obj);
        }
      }
    },
    cookies: {
      async getAll() {
        return [
          { domain: '.shopee.vn', name: 'SPC_SI', path: '/', secure: true, storeId: '0' },
          { domain: 'google.com', name: 'NID', path: '/', secure: true, storeId: '0' }
        ];
      },
      async remove(details) {
        removedCookies.push(details);
        return details;
      }
    },
    browsingData: {
      async remove() {}
    },
    tabs: {
      onUpdated: { addListener(fn) { listeners.onUpdated = fn; } },
      onRemoved: { addListener(fn) { listeners.onRemoved = fn; } },
      async query() {
        return [
          { id: 101, url: 'https://shopee.vn/cart' },
          { id: 303, url: 'file:///C:/Users/demo/test-site.html' },
          { id: 404, url: 'chrome://extensions' }
        ];
      },
      async sendMessage(tabId, msg) {
        sentTabMessages.push({ tabId, msg });
      }
    },
    runtime: {
      onMessage: { addListener(fn) { listeners.onMessage = fn; } }
    }
  };

  await import('../src/background.js');

  const sendMsg = (msg) =>
    new Promise((resolve) => {
      listeners.onMessage(msg, {}, resolve);
    });

  const p1 = await sendMsg({ type: 'GET_SITE_PROFILE', site: 'shopee.vn' });
  assert.equal(p1.ok, true);
  assert.equal(p1.profile.site, 'shopee.vn');
  assert.equal(p1.profile.epoch, 0);

  await sendMsg({
    type: 'UPDATE_SITE_SETTINGS',
    site: 'shopee.vn',
    patch: { autoClearCookies: true }
  });

  const rot = await sendMsg({ type: 'ROTATE_SITE_IDENTITY', site: 'shopee.vn', clearCookies: true });
  assert.equal(rot.ok, true);
  assert.equal(rot.profile.epoch, 1);
  assert.equal(rot.clearedCookies, 1);
  assert.equal(removedCookies.length, 1);
  assert.equal(removedCookies[0].name, 'SPC_SI');
  assert.equal(sentTabMessages.length, 1);
  assert.equal(sentTabMessages[0].msg.type, 'IDENTITY_ROTATED');

  // Simulate tab visiting shopee.vn then navigating away to chrome://newtab
  removedCookies.length = 0;
  listeners.onUpdated(101, { url: 'https://shopee.vn/home' }, { url: 'https://shopee.vn/home' });
  listeners.onUpdated(101, { url: 'chrome://newtab' }, { url: 'chrome://newtab' });
  // Allow async maybeAutoClearDomain to flush
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(removedCookies.length, 1);
  assert.equal(removedCookies[0].name, 'SPC_SI');

  // UPDATE_GLOBAL_SETTINGS broadcasts SETTINGS_UPDATED to open http(s) and file:// tabs, skipping chrome://
  sentTabMessages.length = 0;
  const upd = await sendMsg({ type: 'UPDATE_GLOBAL_SETTINGS', patch: { fingerprintShield: false } });
  assert.equal(upd.ok, true);
  assert.equal(upd.settings.fingerprintShield, false);
  assert.equal(sentTabMessages.some((m) => m.tabId === 101 && m.msg.type === 'SETTINGS_UPDATED' && m.msg.settings.fingerprintShield === false), true);
  assert.equal(sentTabMessages.some((m) => m.tabId === 303 && m.msg.type === 'SETTINGS_UPDATED' && m.msg.settings.fingerprintShield === false), true);
  assert.equal(sentTabMessages.some((m) => m.tabId === 404), false);

  // ROTATE_SITE_IDENTITY notifies file:// demo tab for local-demo.test
  await sendMsg({ type: 'GET_SITE_PROFILE', site: 'local-demo.test' });
  sentTabMessages.length = 0;
  const demoRot = await sendMsg({ type: 'ROTATE_SITE_IDENTITY', site: 'local-demo.test', clearCookies: false });
  assert.equal(demoRot.ok, true);
  assert.equal(sentTabMessages.some((m) => m.tabId === 303 && m.msg.type === 'IDENTITY_ROTATED'), true);

  // SET_ALIAS_STATUS marks an alias as leaked
  const vaultBeforeStatus = await sendMsg({ type: 'GET_VAULT' });
  assert.equal(vaultBeforeStatus.ok, true);
  const targetAlias = vaultBeforeStatus.vault.sites['shopee.vn'].emailAlias;
  const statusRes = await sendMsg({ type: 'SET_ALIAS_STATUS', alias: targetAlias, status: 'leaked' });
  assert.equal(statusRes.ok, true);
  const updatedEntry = statusRes.aliasRegistry.find((e) => e.alias === targetAlias);
  assert.equal(updatedEntry?.status, 'leaked');

  // GET_SITE_PROFILE rejects empty/invalid site
  const badGet = await sendMsg({ type: 'GET_SITE_PROFILE', site: '' });
  assert.equal(badGet.ok, false);

  // ROTATE_SITE_IDENTITY rejects empty/invalid site
  const badRot = await sendMsg({ type: 'ROTATE_SITE_IDENTITY', site: '' });
  assert.equal(badRot.ok, false);

  // autoRotateOnNewVisit rotates existing site when navigating to it with no other open tab
  await sendMsg({ type: 'UPDATE_GLOBAL_SETTINGS', patch: { autoRotateOnNewVisit: true } });
  const beforeAutoRot = await sendMsg({ type: 'GET_SITE_PROFILE', site: 'lazada.vn' });
  assert.equal(beforeAutoRot.profile.epoch, 0);
  listeners.onUpdated(202, { url: 'https://lazada.vn/deals' }, { url: 'https://lazada.vn/deals' });
  await new Promise((r) => setTimeout(r, 30));
  const afterAutoRot = await sendMsg({ type: 'GET_SITE_PROFILE', site: 'lazada.vn' });
  assert.equal(afterAutoRot.profile.epoch, 1);

  // IMPORT_VAULT rejects array payload and sanitizes malformed fields
  const badImport = await sendMsg({ type: 'IMPORT_VAULT', vault: [] });
  assert.equal(badImport.ok, false);
  const sanitizedImport = await sendMsg({ type: 'IMPORT_VAULT', vault: { sites: 'bad', aliasRegistry: 123 } });
  assert.equal(sanitizedImport.ok, true);
  assert.deepEqual(sanitizedImport.vault.sites, {});
  assert.deepEqual(sanitizedImport.vault.aliasRegistry, []);

  // IMPORT_VAULT restores valid sites and settings, and RESET_VAULT clears them
  const validImport = await sendMsg({
    type: 'IMPORT_VAULT',
    vault: {
      sites: { 'tiki.vn': { site: 'tiki.vn', epoch: 2, autoClearCookies: true } },
      aliasRegistry: [{ alias: 'tiki@mask.local', site: 'tiki.vn', status: 'active' }],
      settings: { fingerprintShield: true, autoRotateOnNewVisit: false }
    }
  });
  assert.equal(validImport.ok, true);
  assert.equal(validImport.vault.sites['tiki.vn'].epoch, 2);
  assert.equal(validImport.vault.aliasRegistry.length, 1);

  const resetRes = await sendMsg({ type: 'RESET_VAULT' });
  assert.equal(resetRes.ok, true);
  assert.deepEqual(resetRes.vault.sites, {});
  assert.deepEqual(resetRes.vault.aliasRegistry, []);
});
