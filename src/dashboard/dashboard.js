// Copyright (c) Thanh Duy-Steve Author (@thanhduykx) - original contributions. https://github.com/thanhduykx
import { traceLeak } from '../core/emailMask.js';

const leakInput = document.getElementById('leak-input');
const btnTrace = document.getElementById('btn-trace');
const btnTraceClear = document.getElementById('btn-trace-clear');
const leakResult = document.getElementById('leak-result');

const settingsForm = document.getElementById('settings-form');
const cfgBaseEmail = document.getElementById('cfg-base-email');
const cfgMode = document.getElementById('cfg-mode');
const cfgCustomDomain = document.getElementById('cfg-custom-domain');
const cfgShield = document.getElementById('cfg-shield');
const cfgAutoClear = document.getElementById('cfg-autoclear');
const cfgAutoRotate = document.getElementById('cfg-autorotate');
const settingsStatus = document.getElementById('settings-status');

const searchInput = document.getElementById('search-input');
const registryStats = document.getElementById('registry-stats');
const registryTbody = document.getElementById('registry-tbody');
const btnExport = document.getElementById('btn-export');
const inputImport = document.getElementById('input-import');

let currentVault = null;

async function refreshVault() {
  try {
    const res = await chrome.runtime.sendMessage({ type: 'GET_VAULT' });
    if (res?.ok && res.vault) {
      currentVault = res.vault;
      renderSettings(currentVault.settings);
      renderRegistry();
    }
  } catch {
    settingsStatus.textContent = '❌ Không thể tải dữ liệu từ dịch vụ nền.';
  }
}

function renderSettings(settings) {
  if (!settings) return;
  cfgBaseEmail.value = settings.emailConfig?.baseEmail || 'user@gmail.com';
  cfgMode.value = settings.emailConfig?.mode || 'plus';
  cfgCustomDomain.value = settings.emailConfig?.customDomain || 'mask.identity.local';
  cfgShield.checked = settings.fingerprintShield !== false;
  cfgAutoClear.checked = Boolean(settings.autoClearOnTabClose);
  if (cfgAutoRotate) cfgAutoRotate.checked = Boolean(settings.autoRotateOnNewVisit);
}

function statusLabel(status) {
  if (status === 'leaked') return '🚨 Đã rò rỉ';
  if (status === 'revoked') return '⛔ Đã khoá';
  return '✅ Đang dùng';
}

function renderRegistry() {
  registryTbody.textContent = '';
  if (!currentVault) return;

  const q = (searchInput.value || '').trim().toLowerCase();
  const records = currentVault.aliasRegistry || [];
  if (registryStats) {
    const siteCount = Object.keys(currentVault.sites || {}).length;
    const leakedCount = records.filter((r) => r.status === 'leaked').length;
    registryStats.textContent = `${siteCount} website • ${records.length} email alias • ${leakedCount} đã rò rỉ`;
  }

  const filtered = records.filter((rec) => {
    if (!q) return true;
    const siteEntry = currentVault.sites?.[rec.site];
    const name = siteEntry?.persona?.fullName || '';
    return (
      rec.site.toLowerCase().includes(q) ||
      rec.alias.toLowerCase().includes(q) ||
      name.toLowerCase().includes(q)
    );
  });

  if (filtered.length === 0) {
    const tr = document.createElement('tr');
    const td = document.createElement('td');
    td.colSpan = 6;
    td.className = 'sub';
    td.textContent = 'Chưa có danh tính nào được tạo. Hãy truy cập một website hoặc bấm biểu tượng IdentityMask trên thanh công cụ.';
    tr.appendChild(td);
    registryTbody.appendChild(tr);
    return;
  }

  for (const rec of filtered) {
    const siteEntry = currentVault.sites?.[rec.site];
    const tr = document.createElement('tr');

    // 1. Website
    const tdSite = document.createElement('td');
    const siteStrong = document.createElement('strong');
    siteStrong.textContent = rec.site;
    const epochSub = document.createElement('div');
    epochSub.className = 'sub';
    epochSub.textContent = `Epoch #${rec.epoch}`;
    tdSite.append(siteStrong, epochSub);

    // 2. Persona
    const tdPersona = document.createElement('td');
    if (siteEntry?.persona) {
      const pName = document.createElement('div');
      pName.textContent = siteEntry.persona.fullName;
      const pSub = document.createElement('div');
      pSub.className = 'sub';
      pSub.textContent = `${siteEntry.persona.genderLabel}, ${siteEntry.persona.age}t • ${siteEntry.persona.city}`;
      tdPersona.append(pName, pSub);
    } else {
      tdPersona.textContent = '—';
    }

    // 3. Email Alias
    const tdAlias = document.createElement('td');
    const code = document.createElement('div');
    code.className = 'mono';
    code.textContent = rec.alias;
    const dateSub = document.createElement('div');
    dateSub.className = 'sub';
    dateSub.textContent = `Tạo: ${new Date(rec.createdAt).toLocaleString('vi-VN')}`;
    tdAlias.append(code, dateSub);

    // 4. Fingerprint
    const tdFp = document.createElement('td');
    if (siteEntry?.fingerprint) {
      const seedEl = document.createElement('div');
      seedEl.className = 'mono';
      seedEl.textContent = `Seed: ${siteEntry.fingerprint.seed}`;
      const scrEl = document.createElement('div');
      scrEl.className = 'sub';
      scrEl.textContent = `${siteEntry.fingerprint.screen.width}×${siteEntry.fingerprint.screen.height}`;
      tdFp.append(seedEl, scrEl);
    } else {
      tdFp.textContent = '—';
    }

    // 5. Status
    const tdStatus = document.createElement('td');
    const pill = document.createElement('span');
    pill.className = `pill ${rec.status || 'active'}`;
    pill.textContent = statusLabel(rec.status);
    tdStatus.appendChild(pill);

    // 6. Actions
    const tdActions = document.createElement('td');
    const btnRotate = document.createElement('button');
    btnRotate.className = 'btn secondary sm';
    btnRotate.textContent = '🔄 Xoay';
    btnRotate.addEventListener('click', async () => {
      btnRotate.disabled = true;
      try {
        await chrome.runtime.sendMessage({
          type: 'ROTATE_SITE_IDENTITY',
          site: rec.site,
          clearCookies: true
        });
        await refreshVault();
      } finally {
        btnRotate.disabled = false;
      }
    });

    const btnLeak = document.createElement('button');
    btnLeak.className = 'btn danger-sm';
    btnLeak.style.marginLeft = '6px';
    btnLeak.textContent = rec.status === 'leaked' ? 'Khoá' : 'Báo rò rỉ';
    btnLeak.addEventListener('click', async () => {
      btnLeak.disabled = true;
      try {
        const nextStatus = rec.status === 'leaked' ? 'revoked' : 'leaked';
        await chrome.runtime.sendMessage({
          type: 'SET_ALIAS_STATUS',
          alias: rec.alias,
          status: nextStatus
        });
        await refreshVault();
      } finally {
        btnLeak.disabled = false;
      }
    });

    tdActions.append(btnRotate, btnLeak);
    tr.append(tdSite, tdPersona, tdAlias, tdFp, tdStatus, tdActions);
    registryTbody.appendChild(tr);
  }
}

btnTrace.addEventListener('click', () => {
  const input = leakInput.value;
  const registry = currentVault?.aliasRegistry || [];
  const result = traceLeak(input, registry);

  leakResult.textContent = '';
  leakResult.hidden = false;
  leakResult.className = `result-box ${result.found ? 'found' : 'not-found'}`;

  const title = document.createElement('strong');
  title.textContent = result.found
    ? `⚠️ Phát hiện nguồn rò rỉ: ${result.site}`
    : 'Không tìm thấy nguồn rò rỉ khớp';
  const msg = document.createElement('div');
  msg.textContent = result.message;
  leakResult.append(title, msg);

  if (result.found && result.record) {
    const meta = document.createElement('div');
    meta.className = 'sub';
    meta.textContent = `Ngày tạo alias: ${new Date(result.createdAt).toLocaleString('vi-VN')} • Trạng thái: ${statusLabel(result.status)}`;
    leakResult.appendChild(meta);

    const actions = document.createElement('div');
    actions.className = 'row-actions';

    const btnMark = document.createElement('button');
    btnMark.className = 'btn danger-sm';
    btnMark.textContent = '🚨 Đánh dấu đã lộ & Xoay alias mới';
    btnMark.addEventListener('click', async () => {
      await chrome.runtime.sendMessage({
        type: 'SET_ALIAS_STATUS',
        alias: result.alias,
        status: 'leaked'
      });
      await chrome.runtime.sendMessage({
        type: 'ROTATE_SITE_IDENTITY',
        site: result.site,
        clearCookies: true
      });
      await refreshVault();
      btnTrace.click();
    });

    actions.appendChild(btnMark);
    leakResult.appendChild(actions);
  }
});

btnTraceClear.addEventListener('click', () => {
  leakInput.value = '';
  leakResult.hidden = true;
});

settingsForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  const mode = cfgMode.value;
  const customDomain = cfgCustomDomain.value.trim();
  if ((mode === 'subdomain' || mode === 'relay') && !customDomain) {
    settingsStatus.textContent = '⚠️ Vui lòng nhập Domain riêng / Relay.';
    return;
  }
  const res = await chrome.runtime.sendMessage({
    type: 'UPDATE_GLOBAL_SETTINGS',
    patch: {
      fingerprintShield: cfgShield.checked,
      autoClearOnTabClose: cfgAutoClear.checked,
      autoRotateOnNewVisit: Boolean(cfgAutoRotate?.checked),
      emailConfig: {
        baseEmail: cfgBaseEmail.value.trim(),
        mode,
        customDomain: customDomain || 'mask.identity.local'
      }
    }
  });
  if (res?.ok) {
    settingsStatus.textContent = '✅ Đã lưu!';
    setTimeout(() => { settingsStatus.textContent = ''; }, 2500);
    await refreshVault();
  } else {
    settingsStatus.textContent = res?.error || '❌ Lỗi lưu cấu hình.';
  }
});

searchInput.addEventListener('input', renderRegistry);

btnExport.addEventListener('click', () => {
  if (!currentVault) return;
  const blob = new Blob([JSON.stringify(currentVault, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `identitymask-backup-${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  URL.revokeObjectURL(url);
});

inputImport.addEventListener('change', async (e) => {
  const file = e.target.files?.[0];
  if (!file) return;
  try {
    const text = await file.text();
    const parsed = JSON.parse(text);
    const res = await chrome.runtime.sendMessage({ type: 'IMPORT_VAULT', vault: parsed });
    if (res?.ok) {
      await refreshVault();
    } else {
      alert(res?.error || 'Không thể nhập file backup.');
    }
  } catch {
    alert('File JSON backup không hợp lệ.');
  } finally {
    inputImport.value = '';
  }
});

refreshVault();
