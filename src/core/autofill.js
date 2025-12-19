// Copyright (c) Thanh Duy-Steve Author (@thanhduykx) - original contributions. https://github.com/thanhduykx
/**
 * Form field classification and autofill engine for IdentityMask.
 * Supports both Vietnamese and English form labels, placeholders, and autocomplete attributes.
 */

import { stripVietnameseAccents } from './identity.js';

const IGNORED_TYPES = new Set([
  'hidden', 'password', 'submit', 'button', 'reset', 'file', 'image', 'checkbox', 'radio'
]);

/**
 * Classifies a form field descriptor into a semantic persona field key.
 * @param {object} desc
 * @returns {string|null}
 */
export function classifyField(desc = {}) {
  const type = String(desc.type || 'text').toLowerCase().trim();
  if (IGNORED_TYPES.has(type)) return null;

  const autocomplete = String(desc.autocomplete || '').toLowerCase().trim();
  if (autocomplete.includes('password')) return null;

  // Exact HTML autocomplete attribute mapping
  if (autocomplete === 'email') return 'email';
  if (autocomplete === 'tel' || autocomplete === 'tel-national') return 'phone';
  if (autocomplete === 'name') return 'fullName';
  if (autocomplete === 'given-name') return 'firstName';
  if (autocomplete === 'family-name') return 'lastName';
  if (autocomplete === 'username') return 'username';
  if (autocomplete === 'street-address' || autocomplete === 'address-line1') return 'address';
  if (autocomplete === 'address-level2') return 'city';
  if (autocomplete === 'postal-code') return 'postalCode';
  if (autocomplete === 'bday') return 'birthDate';
  if (autocomplete === 'sex') return 'gender';
  if (autocomplete === 'organization') return 'company';

  if (type === 'email') return 'email';
  if (type === 'tel') return 'phone';
  if (type === 'date' || type === 'bday') {
    const combined = stripVietnameseAccents(
      `${desc.name || ''} ${desc.id || ''} ${desc.labelText || ''} ${desc.placeholder || ''}`
    ).toLowerCase();
    if (/birth|dob|sinh|ngay\s*sinh/.test(combined)) return 'birthDate';
  }

  const rawText = [
    desc.name,
    desc.id,
    desc.placeholder,
    desc.ariaLabel,
    desc.labelText
  ]
    .filter(Boolean)
    .join(' ');

  const text = stripVietnameseAccents(rawText)
    .toLowerCase()
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (!text) return null;

  // Exclude search / otp / coupon / captcha inputs
  if (/\b(search|tim kiem|otp|captcha|coupon|voucher|promo|ma giam)\b/.test(text)) {
    return null;
  }

  if (/\b(e.?mail|thu dien tu)\b/.test(text)) return 'email';
  if (/\b(phone|mobile|tel|sdt|so dien thoai|di dong)\b/.test(text)) return 'phone';
  if (/\b(user.?name|ten dang nhap|ten tai khoan|tai khoan|handle|nick)\b/.test(text)) return 'username';
  if (/\b(full.?name|ho va ten|ho ten|your name|display.?name)\b/.test(text)) return 'fullName';
  if (/\b(gender|sex|gioi tinh)\b/.test(text)) return 'gender';
  if (/\b(address|dia chi|street|duong)\b/.test(text)) return 'address';
  if (/\b(company|organization|cong ty)\b/.test(text)) return 'company';
  if (/\b(job|occupation|nghe nghiep)\b/.test(text)) return 'occupation';
  if (/\b(city|tinh|thanh pho|province)\b/.test(text)) return 'city';
  if (/\b(district|quan|huyen)\b/.test(text)) return 'district';
  if (/\b(zip|postal|ma buu)\b/.test(text)) return 'postalCode';
  if (/\b(birth|dob|ngay sinh|ngay thang nam sinh)\b/.test(text)) return 'birthDate';
  if (/\b(age|tuoi)\b/.test(text)) return 'age';
  if (/\b(first.?name|given.?name)\b/.test(text) || /^ten(\s+(cua ban|rieng|goi))?$/.test(text)) {
    return 'firstName';
  }
  if (/\b(last.?name|family.?name|surname)\b/.test(text) || /^ho(\s+cua ban)?$/.test(text)) {
    return 'lastName';
  }

  // Fallback for generic "name" field
  if (/\bname\b/.test(text)) return 'fullName';

  return null;
}

/**
 * Resolves a semantic field key to a string value from the persona and email alias.
 * @param {string} fieldKey
 * @param {object} persona
 * @param {string} emailAlias
 * @returns {string|null}
 */
export function resolveFieldValue(fieldKey, persona, emailAlias) {
  if (!fieldKey || !persona) return null;
  switch (fieldKey) {
    case 'email':
      return emailAlias || null;
    case 'fullName':
      return persona.fullName || null;
    case 'firstName':
      return persona.firstName || null;
    case 'lastName':
      return persona.lastName || null;
    case 'phone':
      return persona.phone || null;
    case 'username':
      return persona.username || null;
    case 'address':
      return persona.address || null;
    case 'city':
      return persona.city || null;
    case 'district':
      return persona.district || null;
    case 'postalCode':
      return persona.postalCode || null;
    case 'birthDate':
      return persona.birthDate || null;
    case 'age':
      return persona.age != null ? String(persona.age) : null;
    case 'gender':
      return persona.genderLabel || persona.gender || null;
    case 'company':
      return persona.company || null;
    case 'occupation':
      return persona.occupation || null;
    default:
      return null;
  }
}

function getLabelText(el, doc) {
  try {
    if (el.id && doc.querySelector) {
      const escapedId = typeof globalThis.CSS?.escape === 'function'
        ? globalThis.CSS.escape(el.id)
        : el.id.replace(/["\\]/g, '\\$&');
      const label = doc.querySelector(`label[for="${escapedId}"]`);
      if (label && label.textContent) return label.textContent.trim();
    }
    if (el.closest) {
      const parentLabel = el.closest('label');
      if (parentLabel && parentLabel.textContent) return parentLabel.textContent.trim();
    }
  } catch {
    // Ignore selector edge cases
  }
  return '';
}

function setSelectValue(selectEl, value, persona, fieldKey) {
  const options = Array.from(selectEl.options || []);
  const targetLower = String(value).toLowerCase().trim();
  const targetAscii = stripVietnameseAccents(targetLower);
  const candidates = [targetLower, targetAscii];
  if (fieldKey === 'gender') {
    if (persona?.gender === 'male') candidates.push('male', 'm', 'nam', '1');
    if (persona?.gender === 'female') candidates.push('female', 'f', 'nữ', 'nu', '2');
  }

  for (const opt of options) {
    const optVal = String(opt.value || '').toLowerCase().trim();
    const optText = String(opt.textContent || '').toLowerCase().trim();
    const optTextAscii = stripVietnameseAccents(optText);
    if (!optVal && !optText) continue;
    if (
      candidates.some(
        (c) =>
          optVal === c ||
          optText === c ||
          optTextAscii === c ||
          (targetLower.length >= 2 && (optText.includes(targetLower) || optTextAscii.includes(targetAscii))) ||
          ((fieldKey === 'city' || fieldKey === 'district') && optTextAscii.length >= 4 && targetAscii.includes(optTextAscii))
      )
    ) {
      selectEl.value = opt.value;
      return true;
    }
  }
  return false;
}

function setNativeControlValue(el, value) {
  const tag = String(el.tagName || '').toUpperCase();
  const proto = tag === 'TEXTAREA'
    ? globalThis.HTMLTextAreaElement?.prototype
    : globalThis.HTMLInputElement?.prototype;
  const nativeSetter = proto && Object.getOwnPropertyDescriptor(proto, 'value')?.set;
  if (nativeSetter) {
    try {
      nativeSetter.call(el, value);
      return;
    } catch {
      // Fallback for mock objects in tests
    }
  }
  el.value = value;
}

/**
 * Autofills matching form elements in a DOM document.
 * @param {Document} doc
 * @param {object} persona
 * @param {string} emailAlias
 * @returns {{ filledCount: number, filledFields: Array<{ key: string, value: string }> }}
 */
export function autofillDocument(doc, persona, emailAlias) {
  if (!doc || !doc.querySelectorAll || !persona) {
    return { filledCount: 0, filledFields: [] };
  }

  const elements = Array.from(doc.querySelectorAll('input, textarea, select'));
  const filledFields = [];

  for (const el of elements) {
    if (el.disabled || el.readOnly) continue;

    const desc = {
      tagName: el.tagName,
      type: el.type || 'text',
      name: el.name || '',
      id: el.id || '',
      autocomplete: el.getAttribute ? (el.getAttribute('autocomplete') || '') : (el.autocomplete || ''),
      placeholder: el.placeholder || '',
      ariaLabel: el.getAttribute ? (el.getAttribute('aria-label') || '') : '',
      labelText: getLabelText(el, doc)
    };

    const key = classifyField(desc);
    if (!key) continue;

    const value = resolveFieldValue(key, persona, emailAlias);
    if (!value) continue;

    if (String(el.tagName).toUpperCase() === 'SELECT') {
      const matched = setSelectValue(el, value, persona, key);
      if (!matched) continue;
    } else {
      setNativeControlValue(el, value);
    }

    if (typeof el.dispatchEvent === 'function' && typeof Event === 'function') {
      el.dispatchEvent(new Event('input', { bubbles: true }));
      el.dispatchEvent(new Event('change', { bubbles: true }));
    }

    filledFields.push({ key, value });
  }

  return {
    filledCount: filledFields.length,
    filledFields
  };
}
