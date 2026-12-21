// Copyright (c) Thanh Duy-Steve Author (@thanhduykx) - original contributions. https://github.com/thanhduykx
import test from 'node:test';
import assert from 'node:assert/strict';
import { classifyField, resolveFieldValue, autofillDocument } from '../src/core/autofill.js';
import { generatePersona } from '../src/core/identity.js';

test('classifyField recognizes Vietnamese and English form fields and ignores sensitive/search inputs', () => {
  assert.equal(classifyField({ type: 'email', name: 'user_mail' }), 'email');
  assert.equal(classifyField({ type: 'text', labelText: 'Họ và tên' }), 'fullName');
  assert.equal(classifyField({ type: 'text', placeholder: 'Nhập số điện thoại' }), 'phone');
  assert.equal(classifyField({ type: 'text', name: 'address', labelText: 'Địa chỉ' }), 'address');
  assert.equal(classifyField({ type: 'text', name: 'city', placeholder: 'Thành phố' }), 'city');
  assert.equal(classifyField({ type: 'date', name: 'birthday' }), 'birthDate');
  assert.equal(classifyField({ type: 'text', autocomplete: 'username' }), 'username');

  // Must ignore passwords, hidden fields, OTP, and search boxes
  assert.equal(classifyField({ type: 'password', name: 'password' }), null);
  assert.equal(classifyField({ type: 'hidden', name: 'csrf_token' }), null);
  assert.equal(classifyField({ type: 'text', name: 'search_query', placeholder: 'Tìm kiếm sản phẩm' }), null);
  assert.equal(classifyField({ type: 'text', name: 'otp_code', placeholder: 'Mã OTP' }), null);

  // Vietnamese diacritics without English name/id hints
  assert.equal(classifyField({ type: 'text', placeholder: 'Địa chỉ nhận hàng' }), 'address');
  assert.equal(classifyField({ type: 'text', placeholder: 'Thành phố' }), 'city');
  assert.equal(classifyField({ type: 'text', labelText: 'Họ' }), 'lastName');
  assert.equal(classifyField({ type: 'text', labelText: 'Đường' }), 'address');
  assert.equal(classifyField({ type: 'text', labelText: 'Giới tính' }), 'gender');
  assert.equal(classifyField({ type: 'number', labelText: 'Tuổi' }), 'age');

  // Underscore/hyphen field names and priority over generic "tên"
  assert.equal(classifyField({ type: 'text', name: 'ho_va_ten' }), 'fullName');
  assert.equal(classifyField({ type: 'text', name: 'so_dien_thoai' }), 'phone');
  assert.equal(classifyField({ type: 'text', name: 'search_query' }), null);
  assert.equal(classifyField({ type: 'text', name: 'otp_code' }), null);
  assert.equal(classifyField({ type: 'text', labelText: 'Tên tài khoản' }), 'username');
  assert.equal(classifyField({ type: 'text', labelText: 'Tên công ty' }), 'company');
  assert.equal(classifyField({ type: 'text', labelText: 'Địa chỉ công ty' }), 'address');
  assert.equal(classifyField({ type: 'text', labelText: 'Ngày tháng năm sinh' }), 'birthDate');
  assert.equal(classifyField({ type: 'text', labelText: 'Tên ngân hàng' }), null);
  assert.equal(classifyField({ type: 'text', labelText: 'Hỗ trợ' }), null);
});

test('autofillDocument fills matching inputs and selects and skips disabled/password fields', () => {
  const persona = generatePersona('shopee.vn', 0);
  const alias = 'duong+shopee-vn.1234@gmail.com';

  const makeInput = (props) => {
    const events = [];
    return {
      tagName: 'INPUT',
      value: '',
      disabled: false,
      readOnly: false,
      events,
      getAttribute(attr) {
        return props[attr] || '';
      },
      dispatchEvent(ev) {
        events.push(ev.type);
      },
      ...props
    };
  };

  const nameEl = makeInput({ type: 'text', name: 'fullname' });
  const emailEl = makeInput({ type: 'email', name: 'email' });
  const phoneEl = makeInput({ type: 'tel', name: 'phone' });
  const passEl = makeInput({ type: 'password', name: 'password' });
  const disabledEl = makeInput({ type: 'text', name: 'city', disabled: true });

  const genderSelect = {
    tagName: 'SELECT',
    type: 'select-one',
    name: 'gender',
    value: '',
    disabled: false,
    readOnly: false,
    options: [
      { value: '', textContent: '-- Chọn --' },
      { value: 'nam', textContent: 'Nam' },
      { value: 'nu', textContent: 'Nữ' }
    ],
    events: [],
    getAttribute() { return ''; },
    dispatchEvent(ev) { this.events.push(ev.type); }
  };

  const mockDoc = {
    querySelectorAll() {
      return [nameEl, emailEl, phoneEl, passEl, disabledEl, genderSelect];
    },
    querySelector() {
      return null;
    }
  };

  // Polyfill global Event if needed in Node
  if (typeof globalThis.Event !== 'function') {
    globalThis.Event = class Event {
      constructor(type, opts) {
        this.type = type;
        this.bubbles = Boolean(opts?.bubbles);
      }
    };
  }

  const res = autofillDocument(mockDoc, persona, alias);
  assert.equal(res.filledCount, 4);
  assert.equal(nameEl.value, persona.fullName);
  assert.equal(emailEl.value, alias);
  assert.equal(phoneEl.value, persona.phone);
  assert.equal(passEl.value, '');
  assert.equal(disabledEl.value, '');
  assert.equal(genderSelect.value, persona.gender === 'male' ? 'nam' : 'nu');
  assert.deepEqual(emailEl.events, ['input', 'change']);
});

test('resolveFieldValue returns null for unknown key', () => {
  const persona = generatePersona('shopee.vn', 0);
  assert.equal(resolveFieldValue('nonexistent', persona, 'a@b.com'), null);
});

test('autofillDocument does not leak gender candidates into non-gender selects and matches accent-stripped city', () => {
  const persona = generatePersona('shopee.vn', 0);
  const citySelect = {
    tagName: 'SELECT',
    type: 'select-one',
    name: 'city',
    value: '',
    disabled: false,
    readOnly: false,
    options: [
      { value: '1', textContent: 'Không khớp' },
      { value: 'dn', textContent: 'Da Nang' },
      { value: 'hn', textContent: 'Ha Noi' },
      { value: 'hcm', textContent: 'TP. Ho Chi Minh' },
      { value: 'ct', textContent: 'Can Tho' },
      { value: 'hp', textContent: 'Hai Phong' },
      { value: 'hue', textContent: 'Hue' },
      { value: 'nt', textContent: 'Nha Trang' },
      { value: 'dl', textContent: 'Da Lat' }
    ],
    events: [],
    getAttribute() { return ''; },
    dispatchEvent(ev) { this.events.push(ev.type); }
  };

  const mockDoc = {
    querySelectorAll() { return [citySelect]; },
    querySelector() { return null; }
  };

  const res = autofillDocument(mockDoc, persona, 'a@b.com');
  assert.equal(res.filledCount, 1);
  assert.notEqual(citySelect.value, '1');
});

test('autofillDocument matches TP. Ho Chi Minh against Ho Chi Minh option without TP. prefix', () => {
  let hcmPersona = generatePersona('shopee.vn', 0);
  for (let e = 0; e < 50; e++) {
    const p = generatePersona('shopee.vn', e);
    if (p.city === 'TP. Hồ Chí Minh') {
      hcmPersona = p;
      break;
    }
  }
  assert.equal(hcmPersona.city, 'TP. Hồ Chí Minh');

  const citySelect = {
    tagName: 'SELECT',
    type: 'select-one',
    name: 'city',
    value: '',
    disabled: false,
    readOnly: false,
    options: [
      { value: '', textContent: '-- Chọn --' },
      { value: 'hn', textContent: 'Hà Nội' },
      { value: 'hcm', textContent: 'Hồ Chí Minh' }
    ],
    events: [],
    getAttribute() { return ''; },
    dispatchEvent(ev) { this.events.push(ev.type); }
  };

  const mockDoc = {
    querySelectorAll() { return [citySelect]; },
    querySelector() { return null; }
  };

  const res = autofillDocument(mockDoc, hcmPersona, 'a@b.com');
  assert.equal(res.filledCount, 1);
  assert.equal(citySelect.value, 'hcm');
});
