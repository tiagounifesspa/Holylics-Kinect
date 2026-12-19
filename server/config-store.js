import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  BUILTIN_PROFILES,
  VALID_PRESETS,
  VALID_BACKGROUNDS,
  VALID_SPEEDS,
  VALID_CONTENT_FILTERS,
  VALID_TRANSITIONS,
  VALID_LETTER_STYLES,
  VALID_TEXT_CASES,
  VALID_TEXT_EFFECTS,
  VALID_VERTICAL_ALIGNS,
  VALID_IMAGE_FIT_MODES
} from '../public/shared/catalog.js';
import { normalizeSongKey, sanitizeProfile } from './profile-engine.js';

export {
  VALID_PRESETS,
  VALID_BACKGROUNDS,
  VALID_SPEEDS,
  VALID_CONTENT_FILTERS,
  VALID_TRANSITIONS,
  VALID_LETTER_STYLES,
  VALID_TEXT_CASES,
  VALID_TEXT_EFFECTS,
  VALID_VERTICAL_ALIGNS,
  VALID_IMAGE_FIT_MODES
};

export const VALID_SCREEN_MODES = Object.freeze(['fullscreen', 'windowed']);

export const DEFAULT_CONFIG = Object.freeze({
  port: 3456,
  holyrics: Object.freeze({
    pluginUrl: '',
    host: '127.0.0.1',
    port: 8091,
    token: '',
    pollIntervalMs: 150,
    enabled: true,
    useCpInfoFallback: false,
    htmlViewUrl: ''
  }),
  display: Object.freeze({
    preset: 'auto',
    background: 'custom-media',
    customMedia: 'eclipse-fogo.mp4',
    scrimOpacity: 0.35,
    videoPlaybackRate: 1,
    accentColor: '#E5192D',
    animationSpeed: 'normal',
    fontScale: 100,
    contentFilter: 'all',
    transition: 'preset',
    letterStyle: 'preset',
    textCase: 'uppercase',
    textEffect: 'shadow',
    verticalAlign: 'center',
    safeMarginPct: 6,
    performanceMode: false,
    imageFitMode: 'framed',
    standbyLogoUrl: '',
    standbyMessage: 'O culto já vai começar',
    showBrandBug: false,
    retornoShowAlerts: true,
    retornoShowTimer: true
  }),
  activeProfileId: '',
  profiles: BUILTIN_PROFILES,
  deletedBuiltinProfiles: Object.freeze([]),
  songProfiles: Object.freeze({}),
  setlist: Object.freeze([]),
  quickAlerts: Object.freeze([
    Object.freeze({ id: 'alerta-silencio', label: 'Silencie o Celular', text: 'Por favor, coloque seu celular no modo silencioso.', qrUrl: '' }),
    Object.freeze({ id: 'alerta-boas-vindas', label: 'Boas-Vindas', text: 'Seja muito bem-vindo! Que Deus abençoe sua vida.', qrUrl: '' })
  ]),
  security: Object.freeze({
    lanPinEnabled: false,
    lanPinHash: ''
  }),
  screens: Object.freeze({
    stage: Object.freeze({
      displayId: '',
      displayName: '',
      mode: 'fullscreen',
      autoOpen: false
    }),
    retorno: Object.freeze({
      displayId: '',
      displayName: '',
      mode: 'fullscreen',
      autoOpen: false
    })
  })
});

function clamp(val, min, max, fallback) {
  const num = Number(val);
  if (!Number.isFinite(num)) return fallback;
  return Math.min(max, Math.max(min, num));
}

function sanitizeColor(val, fallback) {
  if (typeof val !== 'string') return fallback;
  const trimmed = val.trim();
  return /^#[0-9a-fA-F]{6}$/.test(trimmed) ? trimmed.toUpperCase() : fallback;
}

function sanitizeDeletedBuiltinProfiles(rawList, fallbackList) {
  const validBuiltinIds = new Set(BUILTIN_PROFILES.map(bp => bp.id));
  const src = Array.isArray(rawList) ? rawList : (Array.isArray(fallbackList) ? fallbackList : []);
  const out = [];
  const seen = new Set();
  for (const id of src) {
    if (typeof id !== 'string') continue;
    const clean = id.trim();
    if (!clean || seen.has(clean) || !validBuiltinIds.has(clean)) continue;
    seen.add(clean);
    out.push(clean);
  }
  return out;
}

function sanitizeProfilesList(rawProfiles, fallbackProfiles, deletedBuiltinProfiles = []) {
  const sourceList = Array.isArray(rawProfiles) ? rawProfiles : fallbackProfiles;
  const deletedSet = new Set(deletedBuiltinProfiles);
  const byId = new Map();
  // Ensure non-deleted built-ins exist (allowing user edits to override builtin values)
  for (const bp of BUILTIN_PROFILES) {
    if (!deletedSet.has(bp.id)) {
      byId.set(bp.id, sanitizeProfile({ ...bp, builtin: true }, bp.id));
    }
  }
  if (Array.isArray(sourceList)) {
    for (const item of sourceList) {
      if (!item || typeof item !== 'object') continue;
      const isBuilt = BUILTIN_PROFILES.some(bp => bp.id === item.id);
      if (isBuilt && deletedSet.has(item.id)) continue;
      const clean = sanitizeProfile({ ...item, builtin: isBuilt }, item.id);
      byId.set(clean.id, clean);
    }
  }
  return [...byId.values()];
}

function sanitizeSongProfiles(rawMap, validProfileIds, fallbackMap) {
  const src = rawMap && typeof rawMap === 'object' && !Array.isArray(rawMap) ? rawMap : fallbackMap;
  const result = {};
  if (!src || typeof src !== 'object') return result;
  for (const [rawKey, val] of Object.entries(src)) {
    const key = normalizeSongKey(typeof val === 'object' && val?.title ? val.title : rawKey);
    const profileId = typeof val === 'string' ? val.trim() : (typeof val?.profileId === 'string' ? val.profileId.trim() : '');
    const title = typeof val === 'object' && typeof val?.title === 'string' && val.title.trim() ? val.title.trim() : rawKey;
    if (key && profileId && validProfileIds.has(profileId)) {
      result[key] = { title, profileId };
    }
  }
  return result;
}

function sanitizeHtmlViewUrl(val, fallback) {
  if (val === undefined || val === null) return fallback || '';
  if (typeof val !== 'string') return fallback || '';
  const trimmed = val.trim();
  if (!trimmed) return '';
  if (/^https?:\/\/[^\s]+$/i.test(trimmed)) return trimmed;
  if (/^[a-zA-Z0-9.-]+(?::\d{1,5})?(?:\/[^\s]*)?$/.test(trimmed)) {
    return `http://${trimmed}`;
  }
  return fallback || '';
}

function sanitizeSetlist(rawList, validProfileIds, fallbackList) {
  const src = Array.isArray(rawList) ? rawList : (Array.isArray(fallbackList) ? fallbackList : []);
  const out = [];
  for (const item of src) {
    if (!item || typeof item !== 'object') continue;
    const title = typeof item.title === 'string' ? item.title.trim().slice(0, 120) : '';
    if (!title) continue;
    const id = typeof item.id === 'string' && item.id.trim()
      ? item.id.trim().slice(0, 48)
      : `set-${out.length + 1}-${Date.now()}`;
    const rawPid = typeof item.profileId === 'string' ? item.profileId.trim() : '';
    const profileId = rawPid && validProfileIds.has(rawPid) ? rawPid : '';
    const notes = typeof item.notes === 'string' ? item.notes.trim().slice(0, 140) : '';
    out.push({ id, title, profileId, notes });
    if (out.length >= 60) break;
  }
  return out;
}

function sanitizeQuickAlerts(rawList, fallbackList) {
  const src = Array.isArray(rawList) ? rawList : (Array.isArray(fallbackList) ? fallbackList : []);
  const out = [];
  for (const item of src) {
    if (!item || typeof item !== 'object') continue;
    const label = typeof item.label === 'string' ? item.label.trim().slice(0, 60) : '';
    const text = typeof item.text === 'string' ? item.text.trim().slice(0, 260) : '';
    const qrUrl = typeof item.qrUrl === 'string' ? item.qrUrl.trim().slice(0, 300) : '';
    if (!label && !text && !qrUrl) continue;
    const id = typeof item.id === 'string' && item.id.trim()
      ? item.id.trim().slice(0, 48)
      : `alert-${out.length + 1}-${Date.now()}`;
    out.push({ id, label: label || text.slice(0, 32) || 'Aviso', text, qrUrl });
    if (out.length >= 30) break;
  }
  return out;
}

function sanitizeScreenOutput(raw, fallback) {
  const base = fallback || { displayId: '', displayName: '', mode: 'fullscreen', autoOpen: false };
  const src = raw && typeof raw === 'object' ? raw : {};
  const displayId = typeof src.displayId === 'string'
    ? src.displayId.trim().slice(0, 128)
    : (base.displayId || '');
  const displayName = typeof src.displayName === 'string'
    ? src.displayName.trim().slice(0, 160)
    : (displayId === '' && src.displayId === '' ? '' : (base.displayName || ''));
  const mode = VALID_SCREEN_MODES.includes(src.mode) ? src.mode : (base.mode || 'fullscreen');
  const autoOpen = typeof src.autoOpen === 'boolean' ? src.autoOpen : Boolean(base.autoOpen);
  return { displayId, displayName, mode, autoOpen };
}

function sanitizeConfig(raw, base = DEFAULT_CONFIG) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const hSrc = src.holyrics && typeof src.holyrics === 'object' ? src.holyrics : {};
  const dSrc = src.display && typeof src.display === 'object' ? src.display : {};
  const secSrc = src.security && typeof src.security === 'object' ? src.security : {};
  const baseSec = base.security || DEFAULT_CONFIG.security;
  const screensSrc = src.screens && typeof src.screens === 'object' ? src.screens : {};
  const baseScreens = base.screens || DEFAULT_CONFIG.screens;

  let token = base.holyrics.token;
  if (hSrc.clearToken === true) {
    token = '';
  } else if (typeof hSrc.token === 'string' && hSrc.token.trim().length > 0) {
    token = hSrc.token.trim();
  }

  const deletedBuiltinProfiles = sanitizeDeletedBuiltinProfiles(
    src.deletedBuiltinProfiles,
    base.deletedBuiltinProfiles
  );
  const profiles = sanitizeProfilesList(src.profiles, base.profiles || BUILTIN_PROFILES, deletedBuiltinProfiles);
  const validProfileIds = new Set(profiles.map(p => p.id));
  const rawActiveId = src.activeProfileId !== undefined ? src.activeProfileId : (base.activeProfileId || '');
  const activeProfileId = typeof rawActiveId === 'string' && validProfileIds.has(rawActiveId.trim())
    ? rawActiveId.trim()
    : '';
  const songProfiles = sanitizeSongProfiles(
    src.songProfiles !== undefined ? src.songProfiles : undefined,
    validProfileIds,
    base.songProfiles || {}
  );

  const resolvedPluginUrl = hSrc.pluginUrl !== undefined
    ? sanitizeHtmlViewUrl(hSrc.pluginUrl, '')
    : (hSrc.htmlViewUrl !== undefined
      ? sanitizeHtmlViewUrl(hSrc.htmlViewUrl, '')
      : sanitizeHtmlViewUrl(base.holyrics.pluginUrl || base.holyrics.htmlViewUrl, ''));

  return {
    port: Math.round(clamp(src.port ?? base.port, 1024, 65535, base.port)),
    holyrics: {
      pluginUrl: resolvedPluginUrl,
      host: typeof hSrc.host === 'string' && hSrc.host.trim() ? hSrc.host.trim() : base.holyrics.host,
      port: Math.round(clamp(hSrc.port ?? base.holyrics.port, 1, 65535, base.holyrics.port)),
      token,
      pollIntervalMs: Math.round(clamp(hSrc.pollIntervalMs ?? base.holyrics.pollIntervalMs, 100, 10000, base.holyrics.pollIntervalMs)),
      enabled: typeof hSrc.enabled === 'boolean' ? hSrc.enabled : base.holyrics.enabled,
      useCpInfoFallback: typeof hSrc.useCpInfoFallback === 'boolean' ? hSrc.useCpInfoFallback : base.holyrics.useCpInfoFallback,
      htmlViewUrl: resolvedPluginUrl
    },
    display: {
      preset: VALID_PRESETS.includes(dSrc.preset) ? dSrc.preset : base.display.preset,
      background: VALID_BACKGROUNDS.includes(dSrc.background) ? dSrc.background : base.display.background,
      customMedia: typeof dSrc.customMedia === 'string' ? path.basename(dSrc.customMedia.trim()) : base.display.customMedia,
      scrimOpacity: Number(clamp(dSrc.scrimOpacity ?? base.display.scrimOpacity, 0, 1, base.display.scrimOpacity).toFixed(2)),
      videoPlaybackRate: Number(clamp(dSrc.videoPlaybackRate ?? base.display.videoPlaybackRate, 0.25, 5, base.display.videoPlaybackRate).toFixed(2)),
      accentColor: sanitizeColor(dSrc.accentColor, base.display.accentColor),
      animationSpeed: VALID_SPEEDS.includes(dSrc.animationSpeed) ? dSrc.animationSpeed : base.display.animationSpeed,
      fontScale: Math.round(clamp(dSrc.fontScale ?? base.display.fontScale, 70, 140, base.display.fontScale)),
      contentFilter: VALID_CONTENT_FILTERS.includes(dSrc.contentFilter) ? dSrc.contentFilter : base.display.contentFilter,
      transition: VALID_TRANSITIONS.includes(dSrc.transition) ? dSrc.transition : base.display.transition,
      letterStyle: VALID_LETTER_STYLES.includes(dSrc.letterStyle) ? dSrc.letterStyle : base.display.letterStyle,
      textCase: VALID_TEXT_CASES.includes(dSrc.textCase) ? dSrc.textCase : base.display.textCase,
      textEffect: VALID_TEXT_EFFECTS.includes(dSrc.textEffect) ? dSrc.textEffect : base.display.textEffect,
      verticalAlign: VALID_VERTICAL_ALIGNS.includes(dSrc.verticalAlign) ? dSrc.verticalAlign : (base.display.verticalAlign || 'center'),
      safeMarginPct: Math.round(clamp(dSrc.safeMarginPct ?? base.display.safeMarginPct ?? 6, 2, 22, 6)),
      performanceMode: typeof dSrc.performanceMode === 'boolean' ? dSrc.performanceMode : Boolean(base.display.performanceMode),
      imageFitMode: VALID_IMAGE_FIT_MODES.includes(dSrc.imageFitMode) ? dSrc.imageFitMode : (base.display.imageFitMode || 'framed'),
      standbyLogoUrl: typeof dSrc.standbyLogoUrl === 'string'
        ? (dSrc.standbyLogoUrl.trim().startsWith('/backgrounds/') || dSrc.standbyLogoUrl.trim() === '' ? dSrc.standbyLogoUrl.trim() : (base.display.standbyLogoUrl || ''))
        : (base.display.standbyLogoUrl || ''),
      standbyMessage: typeof dSrc.standbyMessage === 'string'
        ? dSrc.standbyMessage.trim().slice(0, 120)
        : (base.display.standbyMessage ?? 'O culto já vai começar'),
      showBrandBug: typeof dSrc.showBrandBug === 'boolean' ? dSrc.showBrandBug : Boolean(base.display.showBrandBug),
      retornoShowAlerts: typeof dSrc.retornoShowAlerts === 'boolean'
        ? dSrc.retornoShowAlerts
        : (base.display.retornoShowAlerts ?? true),
      retornoShowTimer: typeof dSrc.retornoShowTimer === 'boolean'
        ? dSrc.retornoShowTimer
        : (base.display.retornoShowTimer ?? true)
    },
    activeProfileId,
    profiles,
    deletedBuiltinProfiles,
    songProfiles,
    setlist: sanitizeSetlist(src.setlist, validProfileIds, base.setlist),
    quickAlerts: sanitizeQuickAlerts(src.quickAlerts, base.quickAlerts),
    security: {
      lanPinEnabled: typeof secSrc.lanPinEnabled === 'boolean' ? secSrc.lanPinEnabled : Boolean(baseSec.lanPinEnabled),
      lanPinHash: typeof secSrc.lanPinHash === 'string'
        ? secSrc.lanPinHash.trim().slice(0, 128)
        : (baseSec.lanPinHash || '')
    },
    screens: {
      stage: sanitizeScreenOutput(screensSrc.stage, baseScreens.stage),
      retorno: sanitizeScreenOutput(screensSrc.retorno, baseScreens.retorno)
    }
  };
}

function makeTokenHint(token) {
  if (!token) return '';
  if (token.length <= 4) return '••••';
  return `••••${token.slice(-4)}`;
}

export function createConfigStore(filePath) {
  let current = sanitizeConfig({}, DEFAULT_CONFIG);

  function saveToDisk() {
    const dir = path.dirname(filePath);
    fs.mkdirSync(dir, { recursive: true });
    const tmp = `${filePath}.${process.pid}.${Date.now()}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(current, null, 2), 'utf8');
    fs.renameSync(tmp, filePath);
  }

  function load() {
    try {
      if (fs.existsSync(filePath)) {
        const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8'));
        current = sanitizeConfig(parsed, DEFAULT_CONFIG);
        return get();
      }
    } catch {
      current = sanitizeConfig({}, DEFAULT_CONFIG);
    }
    return get();
  }

  function get() {
    return structuredClone(current);
  }

  function getPublic() {
    const copy = structuredClone(current);
    const rawToken = copy.holyrics.token;
    delete copy.holyrics.token;
    copy.holyrics.hasToken = Boolean(rawToken);
    copy.holyrics.tokenHint = makeTokenHint(rawToken);
    if (copy.security) {
      copy.security.hasPin = Boolean(copy.security.lanPinHash);
      delete copy.security.lanPinHash;
    }
    return copy;
  }

  function exportBackup() {
    const pub = getPublic();
    return {
      version: 2,
      exportedAt: new Date().toISOString(),
      display: pub.display,
      activeProfileId: pub.activeProfileId,
      profiles: pub.profiles,
      deletedBuiltinProfiles: pub.deletedBuiltinProfiles || [],
      songProfiles: pub.songProfiles,
      setlist: pub.setlist,
      quickAlerts: pub.quickAlerts
    };
  }

  function importBackup(data) {
    if (!data || typeof data !== 'object') return get();
    const patch = {};
    if (data.display && typeof data.display === 'object') patch.display = data.display;
    if (Array.isArray(data.profiles)) patch.profiles = data.profiles;
    if (Array.isArray(data.deletedBuiltinProfiles)) patch.deletedBuiltinProfiles = data.deletedBuiltinProfiles;
    if (typeof data.activeProfileId === 'string') patch.activeProfileId = data.activeProfileId;
    if (data.songProfiles && typeof data.songProfiles === 'object') patch.songProfiles = data.songProfiles;
    if (Array.isArray(data.setlist)) patch.setlist = data.setlist;
    if (Array.isArray(data.quickAlerts)) patch.quickAlerts = data.quickAlerts;
    current = sanitizeConfig(patch, current);
    saveToDisk();
    return get();
  }

  function update(patch) {
    current = sanitizeConfig(patch, current);
    saveToDisk();
    return get();
  }

  function upsertProfile(rawProfile) {
    const isBuilt = BUILTIN_PROFILES.some(bp => bp.id === rawProfile?.id);
    const clean = sanitizeProfile({ ...rawProfile, builtin: isBuilt }, rawProfile?.id);
    const list = current.profiles.filter(p => p.id !== clean.id);
    list.push(clean);
    const nextDeletedBuiltins = (current.deletedBuiltinProfiles || []).filter(id => id !== clean.id);
    current = sanitizeConfig({ profiles: list, deletedBuiltinProfiles: nextDeletedBuiltins }, current);
    saveToDisk();
    return clean;
  }

  function deleteProfile(profileId) {
    const cleanId = typeof profileId === 'string' ? profileId.trim() : '';
    if (!cleanId) return false;
    const before = current.profiles.length;
    const nextProfiles = current.profiles.filter(p => p.id !== cleanId);
    if (nextProfiles.length === before) return false;

    const isBuilt = BUILTIN_PROFILES.some(bp => bp.id === cleanId);
    const nextDeletedBuiltins = isBuilt
      ? [...new Set([...(current.deletedBuiltinProfiles || []), cleanId])]
      : (current.deletedBuiltinProfiles || []);

    const nextActive = current.activeProfileId === cleanId ? '' : current.activeProfileId;
    const nextSongProfiles = {};
    for (const [k, v] of Object.entries(current.songProfiles || {})) {
      if (v.profileId !== cleanId) nextSongProfiles[k] = v;
    }
    current = sanitizeConfig({
      profiles: nextProfiles,
      deletedBuiltinProfiles: nextDeletedBuiltins,
      activeProfileId: nextActive,
      songProfiles: nextSongProfiles
    }, current);
    saveToDisk();
    return true;
  }

  function restoreBuiltinProfiles() {
    current = sanitizeConfig({
      profiles: current.profiles,
      deletedBuiltinProfiles: []
    }, current);
    saveToDisk();
    return get();
  }

  function setActiveProfile(profileId) {
    const cleanId = typeof profileId === 'string' ? profileId.trim() : '';
    current = sanitizeConfig({ activeProfileId: cleanId }, current);
    saveToDisk();
    return get();
  }

  function linkSongProfile(songTitle, profileId) {
    const key = normalizeSongKey(songTitle);
    if (!key) return get();
    const next = { ...(current.songProfiles || {}) };
    const cleanProfileId = typeof profileId === 'string' ? profileId.trim() : '';
    if (!cleanProfileId) {
      delete next[key];
    } else {
      next[key] = { title: String(songTitle).trim(), profileId: cleanProfileId };
    }
    current = sanitizeConfig({ songProfiles: next }, current);
    saveToDisk();
    return get();
  }

  return {
    load,
    get,
    getPublic,
    update,
    upsertProfile,
    deleteProfile,
    restoreBuiltinProfiles,
    setActiveProfile,
    linkSongProfile,
    exportBackup,
    importBackup
  };
}

export function getLanAddresses(port) {
  const interfaces = os.networkInterfaces();
  const result = [];
  for (const [name, addrs] of Object.entries(interfaces)) {
    if (!Array.isArray(addrs)) continue;
    for (const info of addrs) {
      if (info.family === 'IPv4' && !info.internal) {
        result.push({
          name,
          address: info.address,
          baseUrl: `http://${info.address}:${port}`
        });
      }
    }
  }
  return result;
}
