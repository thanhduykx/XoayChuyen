// Copyright (c) Thanh Duy-Steve Author (@thanhduykx) - original contributions. https://github.com/thanhduykx
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  EMAIL_MODES,
  generateEmailAlias,
  createAliasRecord,
  extractCandidateEmails,
  traceLeak,
  updateAliasStatus
} from '../src/core/emailMask.js';

test('generateEmailAlias produces distinct traceable aliases per site and mode', () => {
  const plusShopee = generateEmailAlias('shopee.vn', {
    baseEmail: 'duong@gmail.com',
    mode: EMAIL_MODES.PLUS,
    epoch: 0
  });
  const plusLazada = generateEmailAlias('lazada.vn', {
    baseEmail: 'duong@gmail.com',
    mode: EMAIL_MODES.PLUS,
    epoch: 0
  });

  assert.match(plusShopee.alias, /^duong\+shopee-vn\.[a-z0-9]{4}@gmail\.com$/);
  assert.match(plusLazada.alias, /^duong\+lazada-vn\.[a-z0-9]{4}@gmail\.com$/);
  assert.notEqual(plusShopee.alias, plusLazada.alias);

  const sub = generateEmailAlias('shopee.vn', {
    customDomain: 'mask.vn',
    mode: EMAIL_MODES.SUBDOMAIN,
    epoch: 0
  });
  assert.match(sub.alias, /^shopee-vn\.[a-z0-9]{4}@mask\.vn$/);

  const relay = generateEmailAlias('shopee.vn', {
    customDomain: 'relay.vn',
    mode: EMAIL_MODES.RELAY,
    epoch: 0
  });
  assert.match(relay.alias, /^id_[0-9a-f]{8}@relay\.vn$/);
});

test('extractCandidateEmails prioritizes recipient headers over From header', () => {
  const rawHeader = [
    'From: spammer@ads.example',
    'Subject: Khuyen mai soc!',
    'Delivered-To: duong+shopee-vn.ab12@gmail.com',
    'To: duong+shopee-vn.ab12@gmail.com'
  ].join('\n');

  const emails = extractCandidateEmails(rawHeader);
  assert.equal(emails[0], 'duong+shopee-vn.ab12@gmail.com');
  assert.ok(emails.includes('spammer@ads.example'));
});

test('traceLeak identifies exact registry match, heuristic match, and missing inputs', () => {
  const gen = generateEmailAlias('shopee.vn', { baseEmail: 'duong@gmail.com', mode: 'plus', epoch: 0 });
  const registry = [createAliasRecord({ alias: gen.alias, site: 'shopee.vn', mode: 'plus', epoch: 0 })];

  // Exact match via full spam email header
  const exact = traceLeak(`From: promo@bad.com\nTo: ${gen.alias.toUpperCase()}`, registry);
  assert.equal(exact.found, true);
  assert.equal(exact.confidence, 'exact');
  assert.equal(exact.site, 'shopee.vn');
  assert.equal(exact.alias, gen.alias);

  // Heuristic match when alias is not in registry (plus mode)
  const heuristic = traceLeak('duong+tiki-vn.zzzz@gmail.com', registry);
  assert.equal(heuristic.found, true);
  assert.equal(heuristic.confidence, 'heuristic');
  assert.equal(heuristic.site, 'tiki.vn');

  // Heuristic match for subdomain mode when alias is not in registry
  const subHeuristic = traceLeak('lazada-vn.a3f9@mask.yourdomain.com', registry);
  assert.equal(subHeuristic.found, true);
  assert.equal(subHeuristic.confidence, 'heuristic');
  assert.equal(subHeuristic.site, 'lazada.vn');

  // Unknown non-tagged email
  const unknown = traceLeak('random@other.com', registry);
  assert.equal(unknown.found, false);
  assert.equal(unknown.confidence, 'none');

  // Unrelated plus-addressed mailer bounce or order-tag in headers should not false-positive
  const mailerBounce = traceLeak('From: bounce+12345@mailer.com\nTo: user@gmail.com', registry);
  assert.equal(mailerBounce.found, false);
  assert.equal(mailerBounce.confidence, 'none');

  const hyphenatedTag = traceLeak('From: noreply+order-update@mailer.com\nTo: user@gmail.com', registry);
  assert.equal(hyphenatedTag.found, false);
  assert.equal(hyphenatedTag.confidence, 'none');

  // Empty input
  const empty = traceLeak('   ', registry);
  assert.equal(empty.found, false);
  assert.deepEqual(empty.candidates, []);
});

test('updateAliasStatus marks alias leaked without mutating original array', () => {
  const rec = createAliasRecord({ alias: 'a+shopee.1234@gmail.com', site: 'shopee.vn' });
  const list = [rec];
  const updated = updateAliasStatus(list, 'A+SHOPEE.1234@GMAIL.COM', 'leaked');

  assert.equal(list[0].status, 'active');
  assert.equal(updated[0].status, 'leaked');
  assert.ok(updated[0].leakReportedAt);
});
