// Copyright (c) Thanh Duy-Steve Author (@thanhduykx) - original contributions. https://github.com/thanhduykx
import { normalizeDomain } from '../core/prng.js';

const elDomain = document.getElementById('site-domain');
const elEpoch = document.getElementById('epoch-badge');
const elName = document.getElementById('p-name');
const elGenderAge = document.getElementById('p-gender-age');
const elCity = document.getElementById('p-city');
const elPhone = document.getElementById('p-phone');
const elEmail = document.getElementById('p-email');
const elFpSeed = document.getElementById('fp-seed');
const elFpScreen = document.getElementById('fp-screen');
const elFpWebgl = document.getElementById('fp-webgl');
const elStatus = document.getElementById('status-bar');

const btnCopyEmail = document.getElementById('btn-copy-email');
const btnAutofill = document.getElementById('btn-autofill');
const btnRotate = document.getElementById('btn-rotate');
const btnDashboard = document.getElementById('btn-dashboard');
const toggleShield = document.getElementById('toggle-shield');
const toggleAutoClear = document.getElementById('toggle-autoclear');

let currentTab = null;
let currentSite = '';
let currentProfile = null;
let statusTimer = null;

function showStatus(msg) {
  elStatus.textContent = msg;
  elStatus.hidden = false;
  if (statusTimer) clearTimeout(statusTimer);
  statusTimer = setTimeout(() => {
    elStatus.hidden = true;
    statusTimer = null;
  }, 3000);
}

function renderProfile(profile, settings) {
  currentProfile = profile;
  if (!profile) return;

  elDomain.textContent = profile.site;
  elEpoch.textContent = `Epoch #${profile.epoch}`;
  elName.textContent = profile.persona.fullName;
  elGenderAge.textContent = `${profile.persona.genderLabel}, ${profile.persona.age} tuổi`;
  elCity.textContent = `${profile.persona.district}, ${profile.persona.city}`;
  elPhone.textContent = profile.persona.phone;
  elEmail.textContent = profile.emailAlias;
  elFpSeed.textContent = profile.fingerprint.seed;
  elFpScreen.textContent = `${profile.fingerprint.screen.width}×${profile.fingerprint.screen.height}`;
  elFpWebgl.textContent = profile.fingerprint.webgl.renderer;

  toggleShield.checked = settings?.fingerprintShield !== false;
  toggleAutoClear.checked = Boolean(profile.autoClearCookies);
}

async function init() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  currentTab = tab;

  const url = tab?.url || '';
  if (!/^https?:\/\//i.test(url) && !/^file:\/\//i.test(url)) {
    elDomain.textContent = 'Trang hệ thống';
    btnAutofill.disabled = true;
    btnRotate.disabled = true;
    toggleAutoClear.disabled = true;
    showStatus('Mở một website (http/https) để dùng hồ sơ giả lập.');
    return;
  }

  currentSite = /^file:\/\//i.test(url) ? 'local-demo.test' : normalizeDomain(url);
  try {
    const res = await chrome.runtime.sendMessage({ type: 'GET_SITE_PROFILE', site: currentSite });
    if (res?.ok) {
      renderProfile(res.profile, res.settings);
    } else {
      showStatus(res?.error || 'Không tải được hồ sơ cho trang này.');
    }
  } catch {
    showStatus('Không thể kết nối với dịch vụ nền.');
  }
}

btnCopyEmail.addEventListener('click', async () => {
  if (!currentProfile?.emailAlias) return;
  try {
    await navigator.clipboard.writeText(currentProfile.emailAlias);
    showStatus(`Đã copy: ${currentProfile.emailAlias}`);
  } catch {
    showStatus('Không thể copy vào clipboard.');
  }
});

btnAutofill.addEventListener('click', async () => {
  if (!currentTab?.id || !currentProfile) return;
  try {
    const res = await chrome.tabs.sendMessage(currentTab.id, {
      type: 'AUTOFILL_PAGE',
      profile: currentProfile
    });
    if (res?.ok) {
      showStatus(`⚡ Đã điền ${res.filledCount} trường vào trang!`);
    } else {
      showStatus(res?.error || 'Không tìm thấy form phù hợp trên trang.');
    }
  } catch {
    showStatus('Hãy tải lại trang web để kích hoạt Autofill.');
  }
});

btnRotate.addEventListener('click', async () => {
  if (!currentSite) return;
  btnRotate.disabled = true;
  try {
    const res = await chrome.runtime.sendMessage({
      type: 'ROTATE_SITE_IDENTITY',
      site: currentSite,
      clearCookies: true
    });
    if (res?.ok) {
      renderProfile(res.profile, res.settings);
      showStatus(`🔄 Đã xoay sang Epoch #${res.profile.epoch} & xoá ${res.clearedCookies} cookie!`);
    } else {
      showStatus(res?.error || 'Không thể xoay danh tính.');
    }
  } catch {
    showStatus('Lỗi kết nối khi xoay danh tính.');
  } finally {
    btnRotate.disabled = false;
  }
});

toggleShield.addEventListener('change', async () => {
  const nextVal = toggleShield.checked;
  try {
    const res = await chrome.runtime.sendMessage({
      type: 'UPDATE_GLOBAL_SETTINGS',
      patch: { fingerprintShield: nextVal }
    });
    if (res?.ok) {
      showStatus(nextVal ? '🛡️ Đã bật khiên Fingerprint' : 'Đã tạm tắt khiên Fingerprint');
    } else {
      toggleShield.checked = !nextVal;
      showStatus(res?.error || 'Không lưu được cài đặt khiên.');
    }
  } catch {
    toggleShield.checked = !nextVal;
    showStatus('Lỗi kết nối khi lưu cài đặt.');
  }
});

toggleAutoClear.addEventListener('change', async () => {
  if (!currentSite) return;
  const nextVal = toggleAutoClear.checked;
  try {
    const res = await chrome.runtime.sendMessage({
      type: 'UPDATE_SITE_SETTINGS',
      site: currentSite,
      patch: { autoClearCookies: nextVal }
    });
    if (res?.ok) {
      showStatus(nextVal ? '🧹 Sẽ tự xoá Cookie khi rời site này' : 'Đã tắt tự xoá Cookie cho site này');
    } else {
      toggleAutoClear.checked = !nextVal;
      showStatus(res?.error || 'Không lưu được cài đặt tự xoá Cookie.');
    }
  } catch {
    toggleAutoClear.checked = !nextVal;
    showStatus('Lỗi kết nối khi lưu cài đặt.');
  }
});

btnDashboard.addEventListener('click', () => {
  chrome.runtime.openOptionsPage();
});

init();
