import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { BUILTIN_PROFILES, normalizeSongKey, sanitizeProfile } from './profile-engine.js';

export const VALID_PRESETS = Object.freeze([
  'auto',
  'brush-impact',
  'tech-eclipse',
  'wide-minimal',
  'ribbon-red',
  'mixed-editorial',
  'ribbon-contrast',
  'clean-editorial',
  'kinetic-poster',
  'worship-serif',
  'neon-frame',
  'highlight-marker',
  'staircase-flow',
  'cinema-bars',
  'split-duotone',
  'glass-card'
]);

export const VALID_BACKGROUNDS = Object.freeze([
  'transparent',
  'eclipse-dark',
  'paper-light',
  'custom-media'
]);

export const VALID_SPEEDS = Object.freeze(['slow', 'normal', 'intense']);
export const VALID_CONTENT_FILTERS = Object.freeze(['all', 'songs-and-bible', 'songs-and-text', 'songs-only']);
export const VALID_TRANSITIONS = Object.freeze([
  'preset',
  'fade-blur',
  'zoom-punch',
  'slide-up',
  'slide-side',
  'glitch-cut',
  'flip-3d'
]);
export const VALID_LETTER_STYLES = Object.freeze([
  'preset',
  'brush-urban',
  'tech-wide',
  'editorial-serif',
  'condensed-impact',
  'clean-modern',
  'outline-neon',
  'gradient-chrome',
  'gold-majestic',
  'worship-script',
  'cyber-hud',
  'syne-art',
  'retro-3d',
  'ice-crystal',
  'fire-ember',
  'double-stroke'
]);
export const VALID_TEXT_CASES = Object.freeze(['uppercase', 'normal', 'capitalize']);
export const VALID_TEXT_EFFECTS = Object.freeze(['shadow', 'outline', 'glow', 'none']);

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
    textEffect: 'shadow'
  }),
  activeProfileId: '',
  profiles: BUILTIN_PROFILES,
  songProfiles: Object.freeze({})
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

function sanitizeProfilesList(rawProfiles, fallbackProfiles) {
  const sourceList = Array.isArray(rawProfiles) && rawProfiles.length > 0 ? rawProfiles : fallbackProfiles;
  const byId = new Map();
  // Always ensure built-ins exist (allowing user edits to override builtin values)
  for (const bp of BUILTIN_PROFILES) {
    byId.set(bp.id, sanitizeProfile({ ...bp, builtin: true }, bp.id));
  }
  if (Array.isArray(sourceList)) {
    for (const item of sourceList) {
      if (!item || typeof item !== 'object') continue;
      const isBuilt = BUILTIN_PROFILES.some(bp => bp.id === item.id);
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

function sanitizeConfig(raw, base = DEFAULT_CONFIG) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const hSrc = src.holyrics && typeof src.holyrics === 'object' ? src.holyrics : {};
  const dSrc = src.display && typeof src.display === 'object' ? src.display : {};

  let token = base.holyrics.token;
  if (hSrc.clearToken === true) {
    token = '';
  } else if (typeof hSrc.token === 'string' && hSrc.token.trim().length > 0) {
    token = hSrc.token.trim();
  }

  const profiles = sanitizeProfilesList(src.profiles, base.profiles || BUILTIN_PROFILES);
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
      textEffect: VALID_TEXT_EFFECTS.includes(dSrc.textEffect) ? dSrc.textEffect : base.display.textEffect
    },
    activeProfileId,
    profiles,
    songProfiles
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
    return copy;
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
    current = sanitizeConfig({ profiles: list }, current);
    saveToDisk();
    return clean;
  }

  function deleteProfile(profileId) {
    const isBuilt = BUILTIN_PROFILES.some(bp => bp.id === profileId);
    if (isBuilt) return false;
    const before = current.profiles.length;
    const nextProfiles = current.profiles.filter(p => p.id !== profileId);
    if (nextProfiles.length === before) return false;

    const nextActive = current.activeProfileId === profileId ? '' : current.activeProfileId;
    const nextSongProfiles = {};
    for (const [k, v] of Object.entries(current.songProfiles || {})) {
      if (v.profileId !== profileId) nextSongProfiles[k] = v;
    }
    current = sanitizeConfig({
      profiles: nextProfiles,
      activeProfileId: nextActive,
      songProfiles: nextSongProfiles
    }, current);
    saveToDisk();
    return true;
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
    setActiveProfile,
    linkSongProfile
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
