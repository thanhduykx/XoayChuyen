// Copyright (c) Thanh Duy-Steve Author (@thanhduykx) - original contributions. https://github.com/thanhduykx
import { normalizeDomain } from './core/prng.js';
import {
  createDefaultVaultState,
  getOrCreateSiteProfile,
  rotateSiteIdentity,
  updateSiteSettings,
  setAliasStatusInVault
} from './core/vault.js';

const STORAGE_KEY = 'identitymask_vault_v1';

function getTabSite(url) {
  if (!url || typeof url !== 'string') return '';
  if (/^file:\/\//i.test(url)) return 'local-demo.test';
  if (/^https?:\/\//i.test(url)) return normalizeDomain(url);
  return '';
}

// Simple sequential mutex to prevent read-modify-write races on chrome.storage.local
let queue = Promise.resolve();
function withLock(fn) {
  const run = queue.then(fn, fn);
  queue = run.catch(() => {});
  return run;
}

async function loadVault() {
  const res = await chrome.storage.local.get(STORAGE_KEY);
  const stored = res?.[STORAGE_KEY];
  if (!stored || typeof stored !== 'object') {
    const fresh = createDefaultVaultState();
    await chrome.storage.local.set({ [STORAGE_KEY]: fresh });
    return fresh;
  }
  const defaults = createDefaultVaultState();
  return {
    ...defaults,
    ...stored,
    settings: {
      ...defaults.settings,
      ...(stored.settings || {}),
      emailConfig: {
        ...defaults.settings.emailConfig,
        ...(stored.settings?.emailConfig || {})
      }
    },
    sites: stored.sites || {},
    aliasRegistry: Array.isArray(stored.aliasRegistry) ? stored.aliasRegistry : []
  };
}

async function saveVault(state) {
  await chrome.storage.local.set({ [STORAGE_KEY]: state });
  return state;
}

/**
 * Removes all cookies matching a domain (including subdomains).
 * @param {string} rawSite
 * @returns {Promise<number>} Number of cookies removed
 */
async function clearCookiesForSite(rawSite) {
  const domain = normalizeDomain(rawSite);
  if (!domain) return 0;

  let removed = 0;
  try {
    const allCookies = await chrome.cookies.getAll({});
    const matching = allCookies.filter((c) => {
      const cDomain = (c.domain || '').replace(/^\./, '').toLowerCase();
      return cDomain === domain || cDomain.endsWith(`.${domain}`) || domain.endsWith(`.${cDomain}`);
    });

    await Promise.all(
      matching.map((c) => {
        const cleanDomain = (c.domain || domain).replace(/^\./, '');
        const scheme = c.secure ? 'https' : 'http';
        const url = `${scheme}://${cleanDomain}${c.path || '/'}`;
        return chrome.cookies.remove({
          url,
          name: c.name,
          storeId: c.storeId,
          ...(c.partitionKey ? { partitionKey: c.partitionKey } : {})
        })
          .then((res) => { if (res) removed++; })
          .catch(() => {});
      })
    );
  } catch {
    // Ignore permission/non-http errors
  }

  // Also clear site storage via browsingData if available
  try {
    if (chrome.browsingData?.remove) {
      await chrome.browsingData.remove(
        { origins: [`https://${domain}`, `http://${domain}`, `https://www.${domain}`, `http://www.${domain}`] },
        { localStorage: true, indexedDB: true, cacheStorage: true }
      );
    }
  } catch {
    // Ignore if origin is invalid (e.g. chrome://)
  }

  return removed;
}

// Track tab -> domain in memory + chrome.storage.session (survives MV3 SW restarts)
const TAB_DOMAINS_KEY = 'identitymask_tab_domains';
const tabDomains = new Map();
let tabDomainsLoadPromise = null;

async function loadTabDomains() {
  if (!tabDomainsLoadPromise) {
    tabDomainsLoadPromise = (async () => {
      try {
        const res = await chrome.storage?.session?.get(TAB_DOMAINS_KEY);
        const saved = res?.[TAB_DOMAINS_KEY];
        if (saved && typeof saved === 'object') {
          for (const [k, v] of Object.entries(saved)) {
            const tabId = Number(k);
            if (!tabDomains.has(tabId)) {
              tabDomains.set(tabId, v);
            }
          }
        }
      } catch {
        // Ignore if storage.session is unavailable
      }
    })();
  }
  return tabDomainsLoadPromise;
}

function persistTabDomains() {
  try {
    if (!chrome.storage?.session?.set) return;
    const obj = {};
    for (const [k, v] of tabDomains.entries()) {
      obj[String(k)] = v;
    }
    chrome.storage.session.set({ [TAB_DOMAINS_KEY]: obj }).catch(() => {});
  } catch {
    // Ignore
  }
}

async function maybeAutoClearDomain(domain, excludeTabId = null) {
  if (!domain) return;
  await loadTabDomains();
  // Check if any other open tab still uses this domain
  for (const activeDomain of tabDomains.values()) {
    if (activeDomain === domain) return;
  }
  try {
    const openTabs = await chrome.tabs.query({});
    for (const t of openTabs) {
      if (excludeTabId !== null && t.id === excludeTabId) continue;
      if (tabDomains.has(t.id)) continue;
      if (t.url && /^https?:\/\//i.test(t.url) && normalizeDomain(t.url) === domain) {
        return;
      }
    }
  } catch {
    // Ignore tab query errors
  }

  const state = await loadVault();
  const siteEntry = state.sites?.[domain];
  const shouldClear = Boolean(state.settings?.autoClearOnTabClose || siteEntry?.autoClearCookies);
  if (shouldClear) {
    await clearCookiesForSite(domain);
  }
}

async function maybeAutoRotateOnVisit(domain, activeTabId) {
  if (!domain) return;
  for (const [tId, activeDomain] of tabDomains.entries()) {
    if (tId !== activeTabId && activeDomain === domain) return;
  }
  try {
    const openTabs = await chrome.tabs.query({});
    for (const t of openTabs) {
      if (t.id !== activeTabId && t.url && /^https?:\/\//i.test(t.url) && normalizeDomain(t.url) === domain) {
        return;
      }
    }
  } catch {
    // Ignore tab query errors
  }

  await withLock(async () => {
    const state = await loadVault();
    if (!state.settings?.autoRotateOnNewVisit) return;
    if (!state.sites?.[domain]) return;
    const { state: nextState, profile } = rotateSiteIdentity(state, domain);
    if (!profile) return;
    await saveVault(nextState);
    await clearCookiesForSite(domain);
    if (activeTabId) {
      chrome.tabs.sendMessage(activeTabId, {
        type: 'IDENTITY_ROTATED',
        profile,
        settings: nextState.settings
      }).catch(() => {});
    }
  });
}

chrome.tabs.onUpdated.addListener(async (tabId, changeInfo, tab) => {
  const url = changeInfo.url || tab?.url;
  if (!url) return;
  await loadTabDomains();
  if (!/^https?:\/\//i.test(url)) {
    const prevDomain = tabDomains.get(tabId);
    if (prevDomain) {
      tabDomains.delete(tabId);
      persistTabDomains();
      maybeAutoClearDomain(prevDomain, tabId);
    }
    return;
  }
  const nextDomain = normalizeDomain(url);
  const prevDomain = tabDomains.get(tabId);
  if (prevDomain && prevDomain !== nextDomain) {
    tabDomains.set(tabId, nextDomain);
    persistTabDomains();
    maybeAutoClearDomain(prevDomain, tabId);
    maybeAutoRotateOnVisit(nextDomain, tabId);
  } else if (!prevDomain && nextDomain) {
    tabDomains.set(tabId, nextDomain);
    persistTabDomains();
    maybeAutoRotateOnVisit(nextDomain, tabId);
  }
});

chrome.tabs.onRemoved.addListener(async (tabId) => {
  await loadTabDomains();
  const prevDomain = tabDomains.get(tabId);
  if (prevDomain) {
    tabDomains.delete(tabId);
    persistTabDomains();
    maybeAutoClearDomain(prevDomain, tabId);
  }
});

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  const handle = async () => {
    const type = message?.type;

    if (type === 'GET_SITE_PROFILE') {
      return withLock(async () => {
        const state = await loadVault();
        const { state: nextState, profile, created } = getOrCreateSiteProfile(state, message.site);
        if (!profile) {
          return { ok: false, error: 'Invalid site domain' };
        }
        if (created) await saveVault(nextState);
        return { ok: true, profile, settings: nextState.settings };
      });
    }

    if (type === 'ROTATE_SITE_IDENTITY') {
      return withLock(async () => {
        const state = await loadVault();
        const { state: nextState, profile, previousAlias } = rotateSiteIdentity(state, message.site);
        if (!profile) {
          return { ok: false, error: 'Invalid site domain' };
        }
        await saveVault(nextState);

        let clearedCookies = 0;
        if (message.clearCookies !== false) {
          clearedCookies = await clearCookiesForSite(message.site);
        }

        // Notify any open tab on this domain (including file:// demo tabs) to update fingerprint & clear page storage
        if (profile?.site) {
          const tabs = await chrome.tabs.query({});
          for (const tab of tabs) {
            if (tab.id && tab.url && getTabSite(tab.url) === profile.site) {
              chrome.tabs.sendMessage(tab.id, {
                type: 'IDENTITY_ROTATED',
                profile,
                settings: nextState.settings
              }).catch(() => {});
            }
          }
        }

        return { ok: true, profile, previousAlias, clearedCookies, settings: nextState.settings };
      });
    }

    if (type === 'CLEAR_SITE_COOKIES') {
      const clearedCookies = await clearCookiesForSite(message.site);
      return { ok: true, clearedCookies };
    }

    if (type === 'UPDATE_SITE_SETTINGS') {
      return withLock(async () => {
        const state = await loadVault();
        const nextState = updateSiteSettings(state, message.site, message.patch || {});
        await saveVault(nextState);
        const domain = normalizeDomain(message.site);
        return { ok: true, profile: nextState.sites[domain] };
      });
    }

    if (type === 'UPDATE_GLOBAL_SETTINGS') {
      return withLock(async () => {
        const state = await loadVault();
        const patch = message.patch || {};
        const nextState = {
          ...state,
          settings: {
            ...state.settings,
            ...patch,
            emailConfig: {
              ...state.settings.emailConfig,
              ...(patch.emailConfig || {})
            }
          }
        };
        await saveVault(nextState);

        try {
          const tabs = await chrome.tabs.query({});
          for (const tab of tabs) {
            if (tab.id && tab.url && /^(https?|file):\/\//i.test(tab.url)) {
              chrome.tabs.sendMessage(tab.id, {
                type: 'SETTINGS_UPDATED',
                settings: nextState.settings
              }).catch(() => {});
            }
          }
        } catch {
          // Ignore tab query errors
        }

        return { ok: true, settings: nextState.settings };
      });
    }

    if (type === 'GET_VAULT') {
      const state = await loadVault();
      return { ok: true, vault: state };
    }

    if (type === 'SET_ALIAS_STATUS') {
      return withLock(async () => {
        const state = await loadVault();
        const nextState = setAliasStatusInVault(state, message.alias, message.status);
        await saveVault(nextState);
        return { ok: true, aliasRegistry: nextState.aliasRegistry };
      });
    }

    if (type === 'IMPORT_VAULT') {
      return withLock(async () => {
        const incoming = message.vault;
        if (!incoming || typeof incoming !== 'object' || Array.isArray(incoming)) {
          return { ok: false, error: 'Invalid vault payload' };
        }
        const defaults = createDefaultVaultState();
        const validSites = incoming.sites && typeof incoming.sites === 'object' && !Array.isArray(incoming.sites)
          ? incoming.sites
          : {};
        const validRegistry = Array.isArray(incoming.aliasRegistry) ? incoming.aliasRegistry : [];
        const merged = {
          ...defaults,
          ...incoming,
          version: defaults.version,
          sites: validSites,
          aliasRegistry: validRegistry,
          settings: {
            ...defaults.settings,
            ...(incoming.settings || {}),
            emailConfig: {
              ...defaults.settings.emailConfig,
              ...(incoming.settings?.emailConfig || {})
            }
          }
        };
        await saveVault(merged);
        return { ok: true, vault: merged };
      });
    }

    if (type === 'RESET_VAULT') {
      return withLock(async () => {
        const fresh = createDefaultVaultState();
        await saveVault(fresh);
        return { ok: true, vault: fresh };
      });
    }

    return { ok: false, error: `Unknown message type: ${type}` };
  };

  handle()
    .then(sendResponse)
    .catch((err) => sendResponse({ ok: false, error: err?.message || String(err) }));

  return true; // Keep message channel open for async response
});
