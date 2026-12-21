// Copyright (c) Thanh Duy-Steve Author (@thanhduykx) - original contributions. https://github.com/thanhduykx
import { createRng, normalizeDomain, shortHashHex } from './prng.js';

export const EMAIL_MODES = {
  PLUS: 'plus',         // e.g. myname+shopee.vn.a3f9@gmail.com
  SUBDOMAIN: 'subdomain', // e.g. shopee.vn.a3f9@mask.yourdomain.com
  RELAY: 'relay'        // e.g. id_8f2c9a1b@relay.identitymask.local
};

/**
 * Sanitizes a domain into a compact email-safe tag (e.g. "shopee.vn" -> "shopee-vn").
 * @param {string} site
 * @returns {string}
 */
export function makeSiteTag(site) {
  const domain = normalizeDomain(site) || 'unknown';
  return domain
    .toLowerCase()
    .replace(/[^a-z0-9.-]/g, '-')
    .replace(/\./g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 28);
}

/**
 * Generates a unique, traceable email alias for a specific website.
 * @param {string} site
 * @param {object} [config]
 * @param {string} [config.baseEmail='user@gmail.com']
 * @param {string} [config.customDomain='mask.identity.local']
 * @param {'plus'|'subdomain'|'relay'} [config.mode='plus']
 * @param {number|string} [config.epoch=0]
 * @returns {{ alias: string, site: string, tag: string, mode: string, epoch: number }}
 */
export function generateEmailAlias(site, config = {}) {
  const domain = normalizeDomain(site) || 'unknown.local';
  const mode = config.mode || EMAIL_MODES.PLUS;
  const epoch = Number(config.epoch) || 0;
  const baseEmail = (config.baseEmail || 'user@gmail.com').trim();
  const customDomain = (config.customDomain || 'mask.identity.local').trim().toLowerCase();

  const rng = createRng(`email:${domain}:epoch:${epoch}:${mode}`);
  const suffix = rng.token(4);
  const siteTag = makeSiteTag(domain);

  let alias = '';
  if (mode === EMAIL_MODES.SUBDOMAIN) {
    alias = `${siteTag}.${suffix}@${customDomain}`;
  } else if (mode === EMAIL_MODES.RELAY) {
    const hash = shortHashHex(`${domain}:${epoch}:${suffix}`);
    alias = `id_${hash}@${customDomain}`;
  } else {
    // Default: PLUS addressing (works with Gmail, Outlook, Proton, Fastmail)
    const atIdx = baseEmail.indexOf('@');
    const rawLocal = atIdx > 0 ? baseEmail.slice(0, atIdx) : 'user';
    const localBase = rawLocal.split('+')[0].replace(/[^a-zA-Z0-9._-]/g, '') || 'user';
    const mailDomain = atIdx > 0 ? baseEmail.slice(atIdx + 1).toLowerCase() : 'gmail.com';
    alias = `${localBase}+${siteTag}.${suffix}@${mailDomain}`;
  }

  return {
    alias: alias.toLowerCase(),
    site: domain,
    tag: `${siteTag}.${suffix}`,
    mode,
    epoch
  };
}

/**
 * Creates a registry record for an email alias.
 * @param {object} params
 * @returns {object}
 */
export function createAliasRecord({ alias, site, mode = EMAIL_MODES.PLUS, epoch = 0, personaId = '' }) {
  const normalizedAlias = String(alias || '').trim().toLowerCase();
  const normalizedSite = normalizeDomain(site);
  const now = new Date().toISOString();
  return {
    alias: normalizedAlias,
    site: normalizedSite,
    mode,
    epoch: Number(epoch) || 0,
    personaId,
    status: 'active', // 'active' | 'revoked' | 'leaked'
    createdAt: now,
    updatedAt: now,
    leakReportedAt: null,
    note: ''
  };
}

/**
 * Extracts all email addresses from raw text or email headers.
 * Prioritizes recipient headers (Delivered-To, To, X-Original-To, Envelope-To) first.
 * @param {string} rawInput
 * @returns {string[]}
 */
export function extractCandidateEmails(rawInput) {
  if (!rawInput || typeof rawInput !== 'string') return [];
  const text = rawInput.trim();
  if (!text) return [];

  const emailRegex = /[a-zA-Z0-9._+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g;
  const prioritized = [];
  const seen = new Set();

  const lines = text.split(/\r?\n/);
  const priorityHeaderRe = /^(delivered-to|to|x-original-to|envelope-to|for)\s*:/i;

  for (const line of lines) {
    if (priorityHeaderRe.test(line)) {
      const matches = line.match(emailRegex) || [];
      for (const m of matches) {
        const lower = m.toLowerCase();
        if (!seen.has(lower)) {
          seen.add(lower);
          prioritized.push(lower);
        }
      }
    }
  }

  const allMatches = text.match(emailRegex) || [];
  for (const m of allMatches) {
    const lower = m.toLowerCase();
    if (!seen.has(lower)) {
      seen.add(lower);
      prioritized.push(lower);
    }
  }

  return prioritized;
}

/**
 * Traces a spam email or recipient address back to the website that leaked/sold it.
 * @param {string} rawInput - Email address or raw email headers
 * @param {Array<object>} registry - List of alias records
 * @returns {{
 *   found: boolean,
 *   confidence: 'exact'|'heuristic'|'none',
 *   alias: string|null,
 *   site: string|null,
 *   status: string|null,
 *   createdAt: string|null,
 *   record: object|null,
 *   candidates: string[],
 *   message: string
 * }}
 */
export function traceLeak(rawInput, registry = []) {
  const candidates = extractCandidateEmails(rawInput);
  if (candidates.length === 0) {
    return {
      found: false,
      confidence: 'none',
      alias: null,
      site: null,
      status: null,
      createdAt: null,
      record: null,
      candidates: [],
      message: 'Không tìm thấy địa chỉ email hợp lệ trong dữ liệu đầu vào.'
    };
  }

  const byAlias = new Map();
  for (const rec of registry) {
    if (rec && rec.alias) {
      byAlias.set(String(rec.alias).trim().toLowerCase(), rec);
    }
  }

  // 1. Exact registry match
  for (const candidate of candidates) {
    const record = byAlias.get(candidate);
    if (record) {
      return {
        found: true,
        confidence: 'exact',
        alias: record.alias,
        site: record.site,
        status: record.status,
        createdAt: record.createdAt,
        record,
        candidates,
        message: `Lọt từ ${record.site} (khớp chính xác với alias ${record.alias})`
      };
    }
  }

  // 2. Heuristic match for plus-addressed or subdomain-tagged emails
  for (const candidate of candidates) {
    const [localPart] = candidate.split('@');
    if (localPart.includes('+')) {
      const tagPart = localPart.split('+').slice(1).join('+');
      const plusMatch = tagPart.match(/^([a-z0-9-]+)\.[a-z0-9]{4}$/);
      if (plusMatch && plusMatch[1]) {
        const guessedSite = plusMatch[1].replace(/-/g, '.');
        return {
          found: true,
          confidence: 'heuristic',
          alias: candidate,
          site: guessedSite,
          status: 'unregistered',
          createdAt: null,
          record: null,
          candidates,
          message: `Có dấu hiệu lọt từ ${guessedSite} (phân tích tag "+${tagPart}", chưa có trong sổ alias hiện tại)`
        };
      }
    }

    // Subdomain / catch-all format: e.g. shopee-vn.a3f9@mask.yourdomain.com
    const subMatch = localPart.match(/^([a-z0-9-]+)\.[a-z0-9]{4}$/);
    if (subMatch && subMatch[1].includes('-')) {
      const guessedSite = subMatch[1].replace(/-/g, '.');
      return {
        found: true,
        confidence: 'heuristic',
        alias: candidate,
        site: guessedSite,
        status: 'unregistered',
        createdAt: null,
        record: null,
        candidates,
        message: `Có dấu hiệu lọt từ ${guessedSite} (phân tích subdomain tag "${localPart}", chưa có trong sổ alias hiện tại)`
      };
    }
  }

  return {
    found: false,
    confidence: 'none',
    alias: candidates[0],
    site: null,
    status: null,
    createdAt: null,
    record: null,
    candidates,
    message: `Không tìm thấy alias ${candidates[0]} trong sổ IdentityMask.`
  };
}

/**
 * Updates an alias record's status (e.g. 'leaked' or 'revoked') immutably.
 * @param {Array<object>} registry
 * @param {string} alias
 * @param {'active'|'revoked'|'leaked'} status
 * @returns {Array<object>}
 */
export function updateAliasStatus(registry, alias, status) {
  const target = String(alias || '').trim().toLowerCase();
  const now = new Date().toISOString();
  return (registry || []).map((rec) => {
    if (String(rec.alias || '').toLowerCase() !== target) return rec;
    return {
      ...rec,
      status,
      updatedAt: now,
      leakReportedAt: status === 'leaked' ? (rec.leakReportedAt || now) : rec.leakReportedAt
    };
  });
}
