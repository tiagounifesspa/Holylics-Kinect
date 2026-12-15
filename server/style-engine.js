export const KINETIC_PRESETS = Object.freeze([
  'brush-impact',
  'tech-eclipse',
  'wide-minimal',
  'ribbon-red',
  'mixed-editorial',
  'ribbon-contrast',
  'kinetic-poster',
  'worship-serif',
  'neon-frame',
  'highlight-marker',
  'staircase-flow',
  'cinema-bars',
  'split-duotone',
  'glass-card'
]);

export const ALL_PRESETS = Object.freeze([...KINETIC_PRESETS, 'clean-editorial']);

const TEXT_ITEM_TYPES = new Set(['text', 'announcement', 'quick_presentation', 'cp', 'cp_announcement']);
const BIBLE_ITEM_TYPES = new Set(['bible', 'verse', 'bible_verse', 'scripture']);
const SONG_ITEM_TYPES = new Set(['song', 'music', 'lyric', 'lyrics']);
const CHORUS_DESC_RE = /(refr[aã]o|coro|chorus|ponte|bridge)/i;

export function isBibleItemType(itemType) {
  if (typeof itemType !== 'string') return false;
  const norm = itemType.toLowerCase().trim();
  return BIBLE_ITEM_TYPES.has(norm) || /b[ií]bl|verse|vers[ií]culo|scripture/i.test(norm);
}

export function isChorusDescription(slideDescription) {
  if (typeof slideDescription !== 'string' || !slideDescription.trim()) return false;
  return CHORUS_DESC_RE.test(slideDescription);
}

export function shouldDisplayItemType(itemType, contentFilter = 'all') {
  const normalized = typeof itemType === 'string' ? itemType.toLowerCase().trim() : 'song';
  if (!normalized || SONG_ITEM_TYPES.has(normalized)) return true;
  if (contentFilter === 'all') {
    return normalized !== 'empty';
  }
  if (isBibleItemType(normalized)) {
    return contentFilter === 'songs-and-bible' || contentFilter === 'songs-and-text';
  }
  if (contentFilter === 'songs-and-text' && TEXT_ITEM_TYPES.has(normalized)) {
    return true;
  }
  return false;
}

function hashText(str) {
  let h = 0;
  for (let i = 0; i < str.length; i++) {
    h = ((h << 5) - h + str.charCodeAt(i)) | 0;
  }
  return Math.abs(h);
}

function pickFromPool(pool, previousPreset, seed) {
  if (pool.length === 1) return pool[0];
  const filtered = previousPreset ? pool.filter(p => p !== previousPreset) : pool;
  const candidates = filtered.length > 0 ? filtered : pool;
  return candidates[Math.abs(seed) % candidates.length];
}

export function selectPreset({
  parsedSlide,
  slideDescription = '',
  itemType = 'song',
  configPreset = 'auto',
  explicitPreset = null,
  previousPreset = null,
  slideIndex = 0
} = {}) {
  if (parsedSlide?.presetOverride && ALL_PRESETS.includes(parsedSlide.presetOverride)) {
    return parsedSlide.presetOverride;
  }
  if (explicitPreset && explicitPreset !== 'auto' && ALL_PRESETS.includes(explicitPreset)) {
    return explicitPreset;
  }
  if (configPreset && configPreset !== 'auto' && ALL_PRESETS.includes(configPreset)) {
    return configPreset;
  }

  const normalizedType = typeof itemType === 'string' ? itemType.toLowerCase().trim() : 'song';
  if (normalizedType && !SONG_ITEM_TYPES.has(normalizedType)) {
    return 'clean-editorial';
  }

  const lines = parsedSlide?.lines || [];
  const lineCount = lines.length;
  const totalChars = parsedSlide?.totalChars || 0;
  const chorus = Boolean(parsedSlide?.isChorus) || isChorusDescription(slideDescription);
  const seed = Number.isFinite(slideIndex) && slideIndex > 0
    ? slideIndex + hashText(parsedSlide?.cleanText || '')
    : hashText(parsedSlide?.cleanText || '');

  if (lineCount === 1 && totalChars <= 22) {
    return pickFromPool(['ribbon-red', 'ribbon-contrast'], previousPreset, seed);
  }

  if (chorus && lineCount <= 2 && totalChars <= 34) {
    return pickFromPool(['ribbon-red', 'ribbon-contrast', 'brush-impact'], previousPreset, seed);
  }

  if (lineCount >= 4) {
    return pickFromPool(['wide-minimal', 'tech-eclipse', 'mixed-editorial'], previousPreset, seed);
  }

  if (lineCount === 3) {
    return pickFromPool(['mixed-editorial', 'brush-impact', 'tech-eclipse'], previousPreset, seed);
  }

  if (lineCount === 2) {
    return pickFromPool(['tech-eclipse', 'wide-minimal', 'brush-impact', 'ribbon-red'], previousPreset, seed);
  }

  return pickFromPool(KINETIC_PRESETS, previousPreset, seed);
}
