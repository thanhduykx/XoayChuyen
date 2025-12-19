// Copyright (c) Thanh Duy-Steve Author (@thanhduykx) - original contributions. https://github.com/thanhduykx
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createDefaultVaultState,
  getOrCreateSiteProfile,
  rotateSiteIdentity,
  updateSiteSettings,
  setAliasStatusInVault
} from '../src/core/vault.js';
import { traceLeak } from '../src/core/emailMask.js';

test('vault creates per-site profiles, rotates identity, and retains old alias for leak tracing', () => {
  let state = createDefaultVaultState();

  const res1 = getOrCreateSiteProfile(state, 'https://shopee.vn/register');
  assert.equal(res1.created, true);
  assert.equal(res1.profile.site, 'shopee.vn');
  assert.equal(res1.profile.epoch, 0);
  state = res1.state;

  const firstAlias = res1.profile.emailAlias;
  const firstSeed = res1.profile.fingerprint.seed;

  // Getting again returns existing profile
  const resRepeat = getOrCreateSiteProfile(state, 'shopee.vn');
  assert.equal(resRepeat.created, false);
  assert.equal(resRepeat.profile.emailAlias, firstAlias);

  // Rotate identity on shopee.vn
  const rot = rotateSiteIdentity(state, 'shopee.vn');
  state = rot.state;
  assert.equal(rot.profile.epoch, 1);
  assert.equal(rot.previousAlias, firstAlias);
  assert.notEqual(rot.profile.emailAlias, firstAlias);
  assert.notEqual(rot.profile.fingerprint.seed, firstSeed);

  // Both old and new aliases must be in aliasRegistry so historical leaks are still traceable
  assert.equal(state.aliasRegistry.length, 2);
  const leakCheck = traceLeak(`To: ${firstAlias}`, state.aliasRegistry);
  assert.equal(leakCheck.found, true);
  assert.equal(leakCheck.confidence, 'exact');
  assert.equal(leakCheck.site, 'shopee.vn');

  // Mark old alias as leaked
  state = setAliasStatusInVault(state, firstAlias, 'leaked');
  const updatedRec = state.aliasRegistry.find((r) => r.alias === firstAlias);
  assert.equal(updatedRec.status, 'leaked');
});

test('updateSiteSettings updates per-site autoClearCookies flag', () => {
  let state = createDefaultVaultState();
  state = updateSiteSettings(state, 'facebook.com', { autoClearCookies: true });
  assert.equal(state.sites['facebook.com'].autoClearCookies, true);
});
