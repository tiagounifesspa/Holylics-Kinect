import path from 'node:path';
import { ALL_PRESETS, isBibleItemType, isChorusDescription } from './style-engine.js';

const VALID_STATIC_BGS = new Set(['eclipse-dark', 'paper-light', 'transparent']);
const VALID_LETTER_STYLES = new Set([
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
const VALID_TRANSITIONS = new Set([
  'preset',
  'fade-blur',
  'zoom-punch',
  'slide-up',
  'slide-side',
  'glitch-cut',
  'flip-3d'
]);
const VALID_SPEEDS = new Set(['slow', 'normal', 'intense']);
const VALID_CASES = new Set(['uppercase', 'normal', 'capitalize']);
const VALID_EFFECTS = new Set(['shadow', 'outline', 'glow', 'none']);

export const BUILTIN_PROFILES = Object.freeze([
  Object.freeze({
    id: 'adoracao',
    name: 'Adoração Profunda',
    description: 'Ideal para músicas de adoração (ex.: Poderoso Deus). Vídeos suaves, fontes elegantes e transições fluidas.',
    accentColor: '#F5A623',
    animationSpeed: 'slow',
    textCase: 'uppercase',
    textEffect: 'shadow',
    scrimOpacity: 0.35,
    fontScale: 100,
    backgrounds: ['custom-media:aurora-adoracao.mp4', 'custom-media:particulas-ouro.mp4'],
    presets: ['wide-minimal', 'mixed-editorial', 'tech-eclipse'],
    letterStyles: ['editorial-serif', 'clean-modern', 'gradient-chrome'],
    transitions: ['fade-blur', 'slide-up', 'flip-3d'],
    varyOnSlide: true,
    varyBgOnSong: true,
    varyBgEveryNSlides: 4,
    builtin: true
  }),
  Object.freeze({
    id: 'animada',
    name: 'Louvor Animado & Jovem',
    description: 'Energia alta para músicas rápidas e celebração. Variação intensa de neon, faixas rasgadas e zoom/glitch.',
    accentColor: '#E5192D',
    animationSpeed: 'intense',
    textCase: 'uppercase',
    textEffect: 'glow',
    scrimOpacity: 0.25,
    fontScale: 105,
    backgrounds: ['custom-media:ondas-neon.mp4', 'custom-media:eclipse-fogo.mp4'],
    presets: ['ribbon-red', 'brush-impact', 'tech-eclipse', 'ribbon-contrast'],
    letterStyles: ['brush-urban', 'tech-wide', 'condensed-impact', 'outline-neon'],
    transitions: ['zoom-punch', 'glitch-cut', 'slide-side'],
    varyOnSlide: true,
    varyBgOnSong: true,
    varyBgEveryNSlides: 3,
    builtin: true
  }),
  Object.freeze({
    id: 'calma',
    name: 'Calma, Oração & Ministração',
    description: 'Visual sereno e contemplativo com bokeh dourado, tipografia limpa e entradas suaves sem cortes bruscos.',
    accentColor: '#38BDF8',
    animationSpeed: 'slow',
    textCase: 'normal',
    textEffect: 'shadow',
    scrimOpacity: 0.45,
    fontScale: 95,
    backgrounds: ['custom-media:particulas-ouro.mp4', 'custom-media:aurora-adoracao.mp4'],
    presets: ['wide-minimal', 'clean-editorial'],
    letterStyles: ['editorial-serif', 'clean-modern'],
    transitions: ['fade-blur', 'slide-up'],
    varyOnSlide: true,
    varyBgOnSong: true,
    varyBgEveryNSlides: 0,
    builtin: true
  }),
  Object.freeze({
    id: 'lyric-play',
    name: 'Impacto / Lyric Play',
    description: 'Estilo completo do exemplo1.mp4 alternando vídeos escuros e papel claro, mistura de fontes e faixas de impacto.',
    accentColor: '#E5192D',
    animationSpeed: 'normal',
    textCase: 'uppercase',
    textEffect: 'shadow',
    scrimOpacity: 0.3,
    fontScale: 100,
    backgrounds: ['custom-media:eclipse-fogo.mp4', 'custom-media:papel-grunge-loop.mp4', 'custom-media:ondas-neon.mp4'],
    presets: ['brush-impact', 'tech-eclipse', 'wide-minimal', 'ribbon-red', 'mixed-editorial', 'ribbon-contrast'],
    letterStyles: ['preset', 'brush-urban', 'tech-wide'],
    transitions: ['preset', 'zoom-punch', 'glitch-cut'],
    varyOnSlide: true,
    varyBgOnSong: true,
    varyBgEveryNSlides: 3,
    builtin: true
  }),
  Object.freeze({
    id: 'editorial-claro',
    name: 'Editorial Claro Moderno',
    description: 'Estética contemporânea clara com papel texturizado, tinta escura e destaques em azul/vermelho.',
    accentColor: '#2563EB',
    animationSpeed: 'normal',
    textCase: 'uppercase',
    textEffect: 'none',
    scrimOpacity: 0.15,
    fontScale: 100,
    backgrounds: ['custom-media:papel-grunge-loop.mp4', 'paper-light'],
    presets: ['brush-impact', 'mixed-editorial', 'wide-minimal', 'ribbon-contrast'],
    letterStyles: ['brush-urban', 'editorial-serif', 'condensed-impact'],
    transitions: ['fade-blur', 'slide-up', 'zoom-punch'],
    varyOnSlide: true,
    varyBgOnSong: true,
    varyBgEveryNSlides: 0,
    builtin: true
  })
]);

export function normalizeSongKey(title) {
  if (typeof title !== 'string') return '';
  return title
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

function slugifyId(raw) {
  if (typeof raw !== 'string') return '';
  return raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
}

function sanitizeBackgroundEntry(entry) {
  if (typeof entry !== 'string') return null;
  const trimmed = entry.trim();
  if (VALID_STATIC_BGS.has(trimmed)) return trimmed;
  if (trimmed.startsWith('custom-media:')) {
    const file = path.basename(trimmed.slice('custom-media:'.length).trim());
    if (file && file !== '.' && file !== '..') {
      return `custom-media:${file}`;
    }
  }
  return null;
}

function clamp(val, min, max, fallback) {
  const num = Number(val);
  if (!Number.isFinite(num)) return fallback;
  return Math.min(max, Math.max(min, num));
}

export function sanitizeProfile(raw, fallbackId = '') {
  const src = raw && typeof raw === 'object' ? raw : {};
  const name = typeof src.name === 'string' && src.name.trim() ? src.name.trim().slice(0, 60) : 'Nova Predefinição';
  const id = slugifyId(src.id || fallbackId || name) || `perfil-${Date.now()}`;
  const description = typeof src.description === 'string' ? src.description.trim().slice(0, 180) : '';

  const backgrounds = Array.isArray(src.backgrounds)
    ? [...new Set(src.backgrounds.map(sanitizeBackgroundEntry).filter(Boolean))]
    : [];
  const presets = Array.isArray(src.presets)
    ? [...new Set(src.presets.filter(p => ALL_PRESETS.includes(p)))]
    : [];
  const letterStyles = Array.isArray(src.letterStyles)
    ? [...new Set(src.letterStyles.filter(l => VALID_LETTER_STYLES.has(l)))]
    : [];
  const transitions = Array.isArray(src.transitions)
    ? [...new Set(src.transitions.filter(t => VALID_TRANSITIONS.has(t)))]
    : [];

  const accentColor = typeof src.accentColor === 'string' && /^#[0-9a-fA-F]{6}$/.test(src.accentColor.trim())
    ? src.accentColor.trim().toUpperCase()
    : '#E5192D';

  return {
    id,
    name,
    description,
    accentColor,
    animationSpeed: VALID_SPEEDS.has(src.animationSpeed) ? src.animationSpeed : 'normal',
    textCase: VALID_CASES.has(src.textCase) ? src.textCase : 'uppercase',
    textEffect: VALID_EFFECTS.has(src.textEffect) ? src.textEffect : 'shadow',
    scrimOpacity: Number(clamp(src.scrimOpacity ?? 0.35, 0, 1, 0.35).toFixed(2)),
    fontScale: Math.round(clamp(src.fontScale ?? 100, 70, 140, 100)),
    backgrounds: backgrounds.length > 0 ? backgrounds : ['custom-media:eclipse-fogo.mp4'],
    presets: presets.length > 0 ? presets : ['brush-impact', 'tech-eclipse', 'wide-minimal'],
    letterStyles: letterStyles.length > 0 ? letterStyles : ['preset'],
    transitions: transitions.length > 0 ? transitions : ['preset'],
    varyOnSlide: typeof src.varyOnSlide === 'boolean' ? src.varyOnSlide : true,
    varyBgOnSong: typeof src.varyBgOnSong === 'boolean' ? src.varyBgOnSong : true,
    varyBgEveryNSlides: Math.round(clamp(src.varyBgEveryNSlides ?? 0, 0, 20, 0)),
    builtin: Boolean(src.builtin)
  };
}

export function resolveActiveProfile({ config, songTitle = '' }) {
  const profiles = Array.isArray(config?.profiles) && config.profiles.length > 0
    ? config.profiles
    : BUILTIN_PROFILES;

  const songKey = normalizeSongKey(songTitle);
  if (songKey && config?.songProfiles && typeof config.songProfiles === 'object') {
    const entry = config.songProfiles[songKey];
    const linkedId = typeof entry === 'string' ? entry : entry?.profileId;
    if (linkedId) {
      const found = profiles.find(p => p.id === linkedId);
      if (found) return found;
    }
  }

  if (config?.activeProfileId) {
    const active = profiles.find(p => p.id === config.activeProfileId);
    if (active) return active;
  }

  return null;
}

function hashStr(str) {
  let h = 0;
  for (let i = 0; i < str.length; i++) {
    h = ((h << 5) - h + str.charCodeAt(i)) | 0;
  }
  return Math.abs(h);
}

function pickFromPool(pool, previousVal, seed) {
  if (!Array.isArray(pool) || pool.length === 0) return null;
  if (pool.length === 1) return pool[0];
  const filtered = previousVal ? pool.filter(v => v !== previousVal) : pool;
  const candidates = filtered.length > 0 ? filtered : pool;
  return candidates[Math.abs(seed) % candidates.length];
}

function parseBackgroundSpec(spec) {
  if (typeof spec === 'string' && spec.startsWith('custom-media:')) {
    return {
      background: 'custom-media',
      customMedia: spec.slice('custom-media:'.length)
    };
  }
  return {
    background: VALID_STATIC_BGS.has(spec) ? spec : 'eclipse-dark',
    customMedia: ''
  };
}

export function resolveSlideAppearance({
  profile,
  parsedSlide,
  slideDescription = '',
  itemType = 'song',
  explicitPreset = null,
  previousAppearance = null,
  songChanged = false,
  songSlideCount = 1,
  slideCounter = 1
}) {
  if (!profile) return null;

  const sameProfile = previousAppearance?.profileId === profile.id;
  const textHash = hashStr(parsedSlide?.cleanText || '');
  const seed = slideCounter + textHash;
  const normalizedType = typeof itemType === 'string' ? itemType.toLowerCase().trim() : 'song';

  // 1. Preset selection (inline [tag] > explicit webhook > non-song clean > profile pool)
  let preset;
  if (parsedSlide?.presetOverride && ALL_PRESETS.includes(parsedSlide.presetOverride)) {
    preset = parsedSlide.presetOverride;
  } else if (explicitPreset && explicitPreset !== 'auto' && ALL_PRESETS.includes(explicitPreset)) {
    preset = explicitPreset;
  } else if (normalizedType && normalizedType !== 'song') {
    preset = 'clean-editorial';
  } else {
    let presetPool = profile.presets;
    const isChorus = Boolean(parsedSlide?.isChorus) || isChorusDescription(slideDescription);
    if (isChorus) {
      const impactSubset = presetPool.filter(p => (
        p === 'ribbon-red'
        || p === 'ribbon-contrast'
        || p === 'brush-impact'
        || p === 'kinetic-poster'
        || p === 'highlight-marker'
        || p === 'neon-frame'
        || p === 'split-duotone'
      ));
      if (impactSubset.length > 0) presetPool = impactSubset;
    }
    if (!profile.varyOnSlide && sameProfile && previousAppearance?.preset && presetPool.includes(previousAppearance.preset)) {
      preset = previousAppearance.preset;
    } else {
      preset = pickFromPool(presetPool, sameProfile ? previousAppearance?.preset : null, seed);
    }
  }

  // 2. Letter style selection
  const isBible = isBibleItemType(normalizedType);
  let letterStyle;
  if (isBible) {
    letterStyle = profile.letterStyles.includes('editorial-serif') ? 'editorial-serif' : 'clean-modern';
  } else if (!profile.varyOnSlide && sameProfile && previousAppearance?.letterStyle && profile.letterStyles.includes(previousAppearance.letterStyle)) {
    letterStyle = previousAppearance.letterStyle;
  } else {
    letterStyle = pickFromPool(profile.letterStyles, sameProfile ? previousAppearance?.letterStyle : null, seed + 7);
  }

  // 3. Transition selection
  let transition;
  if (!profile.varyOnSlide && sameProfile && previousAppearance?.transition && profile.transitions.includes(previousAppearance.transition)) {
    transition = previousAppearance.transition;
  } else {
    transition = pickFromPool(profile.transitions, sameProfile ? previousAppearance?.transition : null, seed + 13);
  }

  // 4. Background / video selection (changes on profile switch, new song if varyBgOnSong, or every N slides)
  const prevBgSpec = sameProfile && previousAppearance?.backgroundSpec ? previousAppearance.backgroundSpec : null;
  const everyN = Number(profile.varyBgEveryNSlides) || 0;
  const shouldRotateBg = !sameProfile
    || !prevBgSpec
    || !profile.backgrounds.includes(prevBgSpec)
    || (songChanged && profile.varyBgOnSong)
    || (everyN > 0 && songSlideCount > 1 && ((songSlideCount - 1) % everyN === 0));

  const backgroundSpec = shouldRotateBg
    ? pickFromPool(profile.backgrounds, prevBgSpec, slideCounter + (songChanged ? 3 : 1))
    : prevBgSpec;
  const { background, customMedia } = parseBackgroundSpec(backgroundSpec);

  return {
    profileId: profile.id,
    profileName: profile.name,
    backgroundSpec,
    background,
    customMedia,
    preset,
    letterStyle,
    transition,
    accentColor: profile.accentColor,
    animationSpeed: profile.animationSpeed,
    textCase: isBible ? 'normal' : profile.textCase,
    textEffect: isBible ? 'shadow' : profile.textEffect,
    scrimOpacity: profile.scrimOpacity,
    fontScale: profile.fontScale
  };
}
