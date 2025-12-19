// Copyright (c) Thanh Duy-Steve Author (@thanhduykx) - original contributions. https://github.com/thanhduykx
import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeDomain } from '../src/core/prng.js';
import { generatePersona, stripVietnameseAccents } from '../src/core/identity.js';

test('normalizeDomain handles URLs, www prefix, ports, and empty strings', () => {
  assert.equal(normalizeDomain('https://WWW.Shopee.vn/user/register?x=1'), 'shopee.vn');
  assert.equal(normalizeDomain('http://localhost:3000/test'), 'localhost');
  assert.equal(normalizeDomain('lazada.vn'), 'lazada.vn');
  assert.equal(normalizeDomain(''), '');
  assert.equal(normalizeDomain(null), '');
});

test('stripVietnameseAccents converts Vietnamese diacritics and đ/Đ', () => {
  assert.equal(stripVietnameseAccents('Đặng Minh Anh — Đà Nẵng'), 'Dang Minh Anh — Da Nang');
});

test('generatePersona is deterministic for same (site, epoch) and distinct across sites', () => {
  const p1 = generatePersona('https://www.shopee.vn/login', 0);
  const p2 = generatePersona('shopee.vn', 0);
  const pOther = generatePersona('lazada.vn', 0);

  assert.deepEqual(p1, p2);
  assert.notEqual(p1.id, pOther.id);
  assert.ok(p1.fullName.length >= 5);
  assert.match(p1.phone, /^0[3789]\d{8}$/);
  assert.match(p1.birthDate, /^\d{4}-\d{2}-\d{2}$/);
  assert.ok(p1.age >= 20 && p1.age <= 48);
  assert.equal(p1.birthYear, 2026 - p1.age);
});

test('generatePersona changes when epoch rotates', () => {
  const e0 = generatePersona('tiki.vn', 0);
  const e1 = generatePersona('tiki.vn', 1);
  assert.equal(e0.site, 'tiki.vn');
  assert.equal(e1.epoch, 1);
  assert.notEqual(e0.id, e1.id);
  assert.notEqual(`${e0.fullName}|${e0.phone}`, `${e1.fullName}|${e1.phone}`);
});
