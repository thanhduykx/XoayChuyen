// Copyright (c) Thanh Duy-Steve Author (@thanhduykx) - original contributions. https://github.com/thanhduykx
import { normalizeDomain } from './prng.js';
import { generatePersona } from './identity.js';
import {
  EMAIL_MODES,
  generateEmailAlias,
  createAliasRecord,
  updateAliasStatus
} from './emailMask.js';
import { generateFingerprintProfile } from './fingerprint.js';

export const VAULT_VERSION = 1;

/**
 * Returns a fresh default vault state.
 * @returns {object}
 */
export function createDefaultVaultState() {
  return {
    version: VAULT_VERSION,
    settings: {
      fingerprintShield: true,
      autoClearOnTabClose: false,
      autoRotateOnNewVisit: false,
      emailConfig: {
        baseEmail: 'user@gmail.com',
        customDomain: 'mask.identity.local',
        mode: EMAIL_MODES.PLUS
      }
    },
    sites: {},         // Record<domain, SiteProfile>
    aliasRegistry: []  // Array<AliasRecord>
  };
}

/**
 * Builds a complete SiteProfile for (domain, epoch).
 * @param {string} domain
 * @param {number} epoch
 * @param {object} emailConfig
 * @param {object} [prevSiteEntry]
 * @returns {object}
 */
export function buildSiteProfile(domain, epoch, emailConfig, prevSiteEntry = null) {
  const persona = generatePersona(domain, epoch);
  const fingerprint = generateFingerprintProfile(domain, epoch);
  const emailInfo = generateEmailAlias(domain, {
    ...emailConfig,
    epoch
  });
  const now = new Date().toISOString();

  return {
    site: domain,
    epoch,
    persona,
    fingerprint,
    emailAlias: emailInfo.alias,
    emailMode: emailInfo.mode,
    autoClearCookies: prevSiteEntry?.autoClearCookies ?? false,
    rotationCount: prevSiteEntry ? (prevSiteEntry.rotationCount || 0) + 1 : 0,
    createdAt: prevSiteEntry?.createdAt || now,
    updatedAt: now
  };
}

/**
 * Gets an existing site profile or creates one and registers its email alias.
 * @param {object} state
 * @param {string} rawSite
 * @returns {{ state: object, profile: object|null, created: boolean }}
 */
export function getOrCreateSiteProfile(state, rawSite) {
  const domain = normalizeDomain(rawSite);
  if (!domain) {
    return { state, profile: null, created: false };
  }

  const existing = state.sites?.[domain];
  if (existing) {
    return { state, profile: existing, created: false };
  }

  const profile = buildSiteProfile(domain, 0, state.settings.emailConfig, null);
  const aliasRecord = createAliasRecord({
    alias: profile.emailAlias,
    site: domain,
    mode: profile.emailMode,
    epoch: profile.epoch,
    personaId: profile.persona.id
  });

  const nextState = {
    ...state,
    sites: {
      ...state.sites,
      [domain]: profile
    },
    aliasRegistry: upsertAliasRecord(state.aliasRegistry, aliasRecord)
  };

  return { state: nextState, profile, created: true };
}

/**
 * Rotates a site's identity: increments epoch, generates a new persona,
 * new fingerprint seed, and new traceable email alias.
 * @param {object} state
 * @param {string} rawSite
 * @returns {{ state: object, profile: object|null, previousAlias: string|null }}
 */
export function rotateSiteIdentity(state, rawSite) {
  const domain = normalizeDomain(rawSite);
  if (!domain) {
    return { state, profile: null, previousAlias: null };
  }

  const prev = state.sites?.[domain] || null;
  const nextEpoch = prev ? (Number(prev.epoch) || 0) + 1 : 0;
  const previousAlias = prev?.emailAlias || null;

  const profile = buildSiteProfile(domain, nextEpoch, state.settings.emailConfig, prev);
  const newAliasRecord = createAliasRecord({
    alias: profile.emailAlias,
    site: domain,
    mode: profile.emailMode,
    epoch: profile.epoch,
    personaId: profile.persona.id
  });

  const nextState = {
    ...state,
    sites: {
      ...state.sites,
      [domain]: profile
    },
    aliasRegistry: upsertAliasRecord(state.aliasRegistry, newAliasRecord)
  };

  return { state: nextState, profile, previousAlias };
}

/**
 * Updates per-site flags (e.g. autoClearCookies).
 * @param {object} state
 * @param {string} rawSite
 * @param {object} patch
 * @returns {object}
 */
export function updateSiteSettings(state, rawSite, patch) {
  const { state: ensured, profile } = getOrCreateSiteProfile(state, rawSite);
  if (!profile) return ensured;

  const updated = {
    ...profile,
    ...patch,
    updatedAt: new Date().toISOString()
  };

  return {
    ...ensured,
    sites: {
      ...ensured.sites,
      [profile.site]: updated
    }
  };
}

/**
 * Marks an alias as leaked or revoked in the registry.
 * @param {object} state
 * @param {string} alias
 * @param {'leaked'|'revoked'|'active'} status
 * @returns {object}
 */
export function setAliasStatusInVault(state, alias, status) {
  return {
    ...state,
    aliasRegistry: updateAliasStatus(state.aliasRegistry, alias, status)
  };
}

function upsertAliasRecord(registry = [], record) {
  const idx = registry.findIndex((r) => r.alias === record.alias);
  if (idx === -1) {
    return [record, ...registry];
  }
  const copy = [...registry];
  copy[idx] = { ...copy[idx], ...record, updatedAt: new Date().toISOString() };
  return copy;
}
