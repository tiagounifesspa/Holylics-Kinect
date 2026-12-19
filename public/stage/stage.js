import {
  VALID_BACKGROUNDS,
  VALID_PRESETS,
  VALID_TRANSITIONS,
  VALID_LETTER_STYLES
} from '/shared/catalog.js';
import { createQrSvgElement } from '/shared/qr-svg.js';

const params = new URLSearchParams(window.location.search);
if (params.get('mode') === 'confidence') {
  window.location.replace('/retorno');
}

function sanitizeParam(val, validList) {
  if (!val) return null;
  const clean = val.trim();
  return validList.includes(clean) ? clean : null;
}

const queryBg = sanitizeParam(params.get('bg'), VALID_BACKGROUNDS);
const queryPreset = sanitizeParam(params.get('preset'), VALID_PRESETS);
const queryTransition = sanitizeParam(params.get('transition'), VALID_TRANSITIONS);
const queryLetterStyle = sanitizeParam(params.get('letterStyle'), VALID_LETTER_STYLES);
const queryMedia = params.get('media') ? params.get('media').trim() : null;
const queryLayout = params.get('layout') === 'lower-third' ? 'lower-third' : null;
const queryFontScale = params.get('fontScale') ? Number(params.get('fontScale')) : null;
const isPreviewMode = params.get('preview') === '1';
const hideAlertsFlag = params.get('hideAlerts') === '1';
const hideMediaFlag = params.get('hideMedia') === '1';
const perfFlag = params.get('perf') === '1';
const debugFlag = params.get('debug') === '1';
const showSafeGuide = params.get('safe') === '1';

const container = document.getElementById('slide-container');
const stageMediaLayer = document.getElementById('stage-media-layer');
const stageMediaImgA = document.getElementById('stage-media-img');
const stageMediaImgB = document.getElementById('stage-media-img-b');
const stageAlertBar = document.getElementById('stage-alert-bar');
const stageAlertText = document.getElementById('stage-alert-text');
const bibleBgWatermark = document.getElementById('bible-bg-watermark');
const videoA = document.getElementById('custom-video-a');
const videoB = document.getElementById('custom-video-b');
const customImage = document.getElementById('custom-image');
const safeGuide = document.getElementById('safe-guide');
const standbyLayer = document.getElementById('stage-standby-layer');
const standbyLogo = document.getElementById('stage-standby-logo');
const standbyMessageEl = document.getElementById('stage-standby-message');
const standbyCountdownEl = document.getElementById('stage-standby-countdown');
const blackoutCurtain = document.getElementById('stage-blackout-curtain');
const qrOverlay = document.getElementById('stage-qr-overlay');
const qrBox = document.getElementById('stage-qr-box');
const qrLabelEl = document.getElementById('stage-qr-label');
const qrTextEl = document.getElementById('stage-qr-text');
const brandBug = document.getElementById('stage-brand-bug');
const brandBugImg = document.getElementById('stage-brand-bug-img');
const debugPill = document.getElementById('stage-debug-pill');

if (showSafeGuide && safeGuide) {
  safeGuide.hidden = false;
}
if (queryLayout === 'lower-third') {
  document.body.classList.add('layout-lower-third');
}
if (perfFlag) {
  document.body.classList.add('perf-mode');
}

let currentRevision = -1;
let currentPresetApplied = '';
let currentStyleKey = '';
let currentCustomMedia = '';
let currentStageImageUrl = '';
let activeStageImageSlot = 'a';
let currentStageAlert = '';
let currentQrKey = '';
let currentFontScalePercent = 100;
let lastRenderedSlide = null;
let lastRenderedDisplay = null;
let currentVideoPlaybackRate = 1;
let currentProjectionMode = 'live';
let activeVideoSlot = 'a';
let mediaSwapGen = 0;
let swapTimer = null;
let cursorTimer = null;
let mediaCleanupTimer = null;
let standbyTickTimer = null;
let jovemKaraokeTimers = [];
let currentStandbyCountdown = null;

function clearJovemKaraokeTimers() {
  while (jovemKaraokeTimers.length > 0) {
    clearTimeout(jovemKaraokeTimers.pop());
  }
}

function getContrastInk(hex) {
  const clean = (hex || '#E5192D').replace('#', '');
  if (clean.length !== 6) return '#FFF8EF';
  const r = Number.parseInt(clean.slice(0, 2), 16) / 255;
  const g = Number.parseInt(clean.slice(2, 4), 16) / 255;
  const b = Number.parseInt(clean.slice(4, 6), 16) / 255;
  const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return lum > 0.42 ? '#141210' : '#FFF8EF';
}
let sseSource = null;
let sseWatchdogTimer = null;
let sseReconnectTimer = null;
let sseRetryDelay = 1200;

function getSpeedMultiplier() {
  const val = Number.parseFloat(getComputedStyle(document.body).getPropertyValue('--speed-mult'));
  return Number.isFinite(val) && val > 0 ? val : 1;
}

function hexToRgba(hex, alpha) {
  const clean = (hex || '#E5192D').replace('#', '');
  if (clean.length !== 6) return `rgba(229, 25, 45, ${alpha})`;
  const r = Number.parseInt(clean.slice(0, 2), 16);
  const g = Number.parseInt(clean.slice(2, 4), 16);
  const b = Number.parseInt(clean.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

function getEffectiveStyleClasses(display, presetName, isBible = false) {
  const transition = queryTransition || display?.transition || 'preset';
  const letterStyle = queryLetterStyle || display?.letterStyle || 'preset';
  const textCase = display?.textCase || (isBible ? 'normal' : 'uppercase');
  const textEffect = display?.textEffect || 'shadow';
  const speed = display?.animationSpeed || 'normal';
  return [
    'slide-container',
    `preset-${presetName}`,
    `transition-${transition}`,
    `letter-${letterStyle}`,
    `case-${textCase}`,
    `effect-${textEffect}`,
    `speed-key-${speed}`,
    isBible ? 'slide-is-bible' : ''
  ].filter(Boolean).join(' ');
}

function applyVideoPlaybackRate(rate) {
  const num = Number(rate);
  const clamped = Number.isFinite(num) ? Math.min(5, Math.max(0.25, num)) : 1;
  currentVideoPlaybackRate = clamped;
  for (const v of [videoA, videoB]) {
    if (!v) continue;
    v.defaultPlaybackRate = clamped;
    if (v.playbackRate !== clamped) {
      try {
        v.playbackRate = clamped;
      } catch {
        // ignore if media not ready yet
      }
    }
  }
}

function applyDisplayConfig(display, backgroundItems = []) {
  if (!display) return;
  const root = document.documentElement;
  const accent = display.accentColor || '#E5192D';
  const rawScale = Number.isFinite(queryFontScale) && queryFontScale >= 50 && queryFontScale <= 180
    ? queryFontScale
    : (Number(display.fontScale) || 100);
  currentFontScalePercent = rawScale;
  root.style.setProperty('--accent-color', accent);
  root.style.setProperty('--accent-glow', hexToRgba(accent, 0.58));
  root.style.setProperty('--stamp-ink', getContrastInk(accent));
  root.style.setProperty('--font-scale', String(currentFontScalePercent / 100));
  root.style.setProperty('--scrim-opacity', String(display.scrimOpacity ?? 0.35));
  root.style.setProperty('--safe-margin-pct', String(display.safeMarginPct ?? 6));
  applyVideoPlaybackRate(display.videoPlaybackRate ?? 1);

  const effectiveBg = queryBg || (VALID_BACKGROUNDS.includes(display.background) ? display.background : 'custom-media');
  document.body.classList.remove(
    'bg-transparent',
    'bg-eclipse-dark',
    'bg-paper-light',
    'bg-custom-media',
    'bg-emerald-mist',
    'bg-golden-orbit',
    'bg-chroma-green',
    'bg-chroma-magenta',
    'media-is-light'
  );
  document.body.classList.add(`bg-${effectiveBg}`);

  const speed = display.animationSpeed || 'normal';
  document.body.classList.remove('speed-slow', 'speed-normal', 'speed-intense');
  document.body.classList.add(`speed-${speed}`);

  const vAlign = display.verticalAlign || 'center';
  document.body.classList.remove('align-top', 'align-center', 'align-bottom');
  document.body.classList.add(`align-${vAlign}`);

  document.body.classList.toggle('perf-mode', perfFlag || Boolean(display.performanceMode));

  if (stageMediaLayer) {
    stageMediaLayer.classList.toggle('is-full-bleed', display.imageFitMode === 'full-bleed');
  }

  // Brand bug in corner
  if (brandBug && brandBugImg) {
    const logoUrl = typeof display.standbyLogoUrl === 'string' && display.standbyLogoUrl.startsWith('/backgrounds/')
      ? display.standbyLogoUrl
      : '';
    if (display.showBrandBug && logoUrl && currentProjectionMode === 'live') {
      if (brandBugImg.getAttribute('src') !== logoUrl) brandBugImg.src = logoUrl;
      brandBug.classList.remove('is-hidden');
    } else {
      brandBug.classList.add('is-hidden');
    }
  }

  if (effectiveBg === 'custom-media') {
    const mediaFile = queryMedia || display.customMedia || (Array.isArray(backgroundItems) && backgroundItems[0]?.file) || '';
    const meta = Array.isArray(backgroundItems)
      ? backgroundItems.find(item => item.file === mediaFile)
      : null;
    const isLight = meta ? Boolean(meta.isLight) : /claro|light|paper|papel|white/i.test(mediaFile);
    if (isLight) {
      document.body.classList.add('media-is-light');
    }
    updateCustomMedia(mediaFile);
  } else {
    clearCustomMedia();
  }
}

function setVideosPausedForBlackout(paused) {
  for (const v of [videoA, videoB]) {
    if (!v || !v.getAttribute('src')) continue;
    if (paused) {
      v.pause();
    } else if (v.classList.contains('is-active') && !document.hidden) {
      v.play().catch(() => { });
    }
  }
}

function clearCustomMedia() {
  mediaSwapGen += 1;
  clearTimeout(mediaCleanupTimer);
  if (currentCustomMedia) {
    for (const v of [videoA, videoB]) {
      v.classList.remove('is-active');
      v.pause();
      v.removeAttribute('src');
      v.load();
    }
    customImage.classList.remove('is-active');
    customImage.removeAttribute('src');
    currentCustomMedia = '';
  }
}

function updateCustomMedia(fileName) {
  if (!fileName) {
    clearCustomMedia();
    return;
  }
  if (fileName === currentCustomMedia) return;
  currentCustomMedia = fileName;
  const swapId = ++mediaSwapGen;
  clearTimeout(mediaCleanupTimer);

  const url = `/backgrounds/${encodeURIComponent(fileName)}`;
  const isVideo = /\.(mp4|webm)$/i.test(fileName);

  if (isVideo) {
    customImage.classList.remove('is-active');
    customImage.removeAttribute('src');
    const incoming = activeVideoSlot === 'a' ? videoB : videoA;
    const outgoing = activeVideoSlot === 'a' ? videoA : videoB;
    activeVideoSlot = activeVideoSlot === 'a' ? 'b' : 'a';

    let revealed = false;
    incoming.defaultPlaybackRate = currentVideoPlaybackRate;
    incoming.src = url;
    incoming.currentTime = 0;

    const reveal = () => {
      if (revealed || swapId !== mediaSwapGen) return;
      revealed = true;
      try {
        incoming.playbackRate = currentVideoPlaybackRate;
      } catch {
        // ignore
      }
      incoming.classList.add('is-active');
      outgoing.classList.remove('is-active');
      if (currentProjectionMode === 'blackout' || (isPreviewMode && document.hidden)) {
        incoming.pause();
      }
      mediaCleanupTimer = setTimeout(() => {
        if (swapId !== mediaSwapGen) return;
        outgoing.pause();
        outgoing.removeAttribute('src');
        outgoing.load();
      }, 720);
    };

    const onError = () => {
      if (swapId !== mediaSwapGen) return;
      // Fallback cleanly to eclipse-dark if video fails to load/decode
      document.body.classList.remove('bg-custom-media');
      document.body.classList.add('bg-eclipse-dark');
    };

    incoming.addEventListener('loadeddata', reveal, { once: true });
    incoming.addEventListener('error', onError, { once: true });
    if (currentProjectionMode !== 'blackout' && !(isPreviewMode && document.hidden)) {
      incoming.play().then(() => {
        if (swapId !== mediaSwapGen) return;
        try {
          incoming.playbackRate = currentVideoPlaybackRate;
        } catch {
          // ignore
        }
      }).catch(() => {
        reveal();
      });
    } else {
      reveal();
    }
  } else {
    for (const v of [videoA, videoB]) {
      v.classList.remove('is-active');
      v.pause();
      v.removeAttribute('src');
      v.load();
    }
    const loader = new Image();
    loader.src = url;
    const showImg = () => {
      if (swapId !== mediaSwapGen) return;
      customImage.src = url;
      customImage.classList.add('is-active');
    };
    if (typeof loader.decode === 'function') {
      loader.decode().then(showImg).catch(showImg);
    } else {
      loader.onload = showImg;
      loader.onerror = showImg;
    }
  }
}

function createRibbonSvg(isContrast) {
  const svgNS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(svgNS, 'svg');
  svg.setAttribute('class', 'ribbon-bg-svg');
  svg.setAttribute('viewBox', '0 0 1000 240');
  svg.setAttribute('preserveAspectRatio', 'none');
  svg.setAttribute('aria-hidden', 'true');

  const path = document.createElementNS(svgNS, 'path');
  path.setAttribute('class', 'ribbon-path');
  path.setAttribute(
    'd',
    'M 18 32 L 986 14 L 964 216 L 12 228 L 28 164 L 8 110 Z'
  );
  svg.appendChild(path);

  if (isContrast) {
    const edge = document.createElementNS(svgNS, 'path');
    edge.setAttribute('class', 'ribbon-accent-edge');
    edge.setAttribute('d', 'M 22 218 L 962 206');
    svg.appendChild(edge);
  }
  return svg;
}

function createCornerSparksSvg() {
  const svgNS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(svgNS, 'svg');
  svg.setAttribute('class', 'ribbon-sparks');
  svg.setAttribute('viewBox', '0 0 1000 400');
  svg.setAttribute('preserveAspectRatio', 'none');
  svg.setAttribute('aria-hidden', 'true');

  const p1 = document.createElementNS(svgNS, 'path');
  p1.setAttribute('d', 'M 40 72 Q 95 24 148 56');
  const p2 = document.createElementNS(svgNS, 'path');
  p2.setAttribute('d', 'M 860 342 Q 918 370 966 312');
  svg.appendChild(p1);
  svg.appendChild(p2);
  return svg;
}

function createNeonBracketsSvg() {
  const svgNS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(svgNS, 'svg');
  svg.setAttribute('class', 'neon-brackets-svg');
  svg.setAttribute('viewBox', '0 0 1000 400');
  svg.setAttribute('preserveAspectRatio', 'none');
  svg.setAttribute('aria-hidden', 'true');

  const paths = [
    'M 12 92 L 12 12 L 118 12',
    'M 882 12 L 988 12 L 988 92',
    'M 12 308 L 12 388 L 118 388',
    'M 882 388 L 988 388 L 988 308'
  ];
  paths.forEach((d) => {
    const p = document.createElementNS(svgNS, 'path');
    p.setAttribute('d', d);
    svg.appendChild(p);
  });
  return svg;
}

function createWorshipOrnamentSvg() {
  const svgNS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(svgNS, 'svg');
  svg.setAttribute('class', 'serif-ornament-svg');
  svg.setAttribute('viewBox', '0 0 420 24');
  svg.setAttribute('aria-hidden', 'true');

  const l1 = document.createElementNS(svgNS, 'line');
  l1.setAttribute('x1', '0');
  l1.setAttribute('y1', '12');
  l1.setAttribute('x2', '186');
  l1.setAttribute('y2', '12');

  const diamond = document.createElementNS(svgNS, 'polygon');
  diamond.setAttribute('points', '210,4 218,12 210,20 202,12');

  const l2 = document.createElementNS(svgNS, 'line');
  l2.setAttribute('x1', '234');
  l2.setAttribute('y1', '12');
  l2.setAttribute('x2', '420');
  l2.setAttribute('y2', '12');

  svg.appendChild(l1);
  svg.appendChild(diamond);
  svg.appendChild(l2);
  return svg;
}

function getHeroLineIndex(lines) {
  if (lines.length <= 1) return 0;
  if (lines.length === 3) return 1;
  let heroIdx = 0;
  let bestLen = -1;
  lines.forEach((l, idx) => {
    const len = (l.text || '').length;
    if (len >= bestLen) {
      bestLen = len;
      heroIdx = idx;
    }
  });
  return heroIdx;
}

function formatSegmentText(text, textCase) {
  if (textCase === 'capitalize' && typeof text === 'string' && text === text.toUpperCase() && text !== text.toLowerCase()) {
    return text.toLowerCase();
  }
  return text;
}

function createBibleHeaderIconSvg() {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('class', 'bible-ref-icon');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '2');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  svg.setAttribute('aria-hidden', 'true');
  const p1 = document.createElementNS(ns, 'path');
  p1.setAttribute('d', 'M2 5.5A2.5 2.5 0 0 1 4.5 3H12v16.5H4.5A2.5 2.5 0 0 0 2 22V5.5z');
  const p2 = document.createElementNS(ns, 'path');
  p2.setAttribute('d', 'M22 5.5A2.5 2.5 0 0 0 19.5 3H12v16.5h7.5A2.5 2.5 0 0 1 22 22V5.5z');
  svg.appendChild(p1);
  svg.appendChild(p2);
  return svg;
}

function buildSlideDom(slide, presetName, display = {}) {
  const lines = slide?.parsed?.lines || [];
  const heroIdx = getHeroLineIndex(lines);
  const isBible = slide?.itemType === 'bible' || slide?.itemType === 'verse';
  const textCase = display?.textCase || (isBible ? 'normal' : 'uppercase');

  if (isBible) {
    const layout = document.createElement('div');
    layout.className = 'bible-layout';

    const topHeader = document.createElement('header');
    topHeader.className = 'bible-top-header';
    if (slide?.title && slide.title.trim()) {
      const leftRule = document.createElement('span');
      leftRule.className = 'bible-header-rule';
      const refBadge = document.createElement('div');
      refBadge.className = 'bible-ref-badge';
      refBadge.appendChild(createBibleHeaderIconSvg());
      const rawRefTitle = slide.title.trim();
      const dashParts = rawRefTitle.split(' - ');
      const refText = document.createElement('span');
      refText.textContent = dashParts[0].trim();
      refBadge.appendChild(refText);
      if (dashParts.length > 1 && dashParts[1].trim()) {
        const verPill = document.createElement('span');
        verPill.className = 'bible-version-pill';
        verPill.textContent = dashParts.slice(1).join(' - ').trim();
        refBadge.appendChild(verPill);
      }
      const rightRule = document.createElement('span');
      rightRule.className = 'bible-header-rule is-right';
      topHeader.appendChild(leftRule);
      topHeader.appendChild(refBadge);
      topHeader.appendChild(rightRule);
    }
    layout.appendChild(topHeader);

    const centerStage = document.createElement('div');
    centerStage.className = 'bible-center-stage';

    const stack = document.createElement('div');
    stack.className = 'lyric-stack bible-stack';

    lines.forEach((lineObj, idx) => {
      const lineEl = document.createElement('div');
      lineEl.className = 'lyric-line bible-verse-line';
      lineEl.style.setProperty('--line-idx', String(idx));
      const segments = Array.isArray(lineObj.segments) && lineObj.segments.length > 0
        ? lineObj.segments
        : [{ text: lineObj.text || '', accent: false }];
      segments.forEach((seg) => {
        const formatted = formatSegmentText(seg.text, textCase);
        // Style leading verse numbers (e.g., "16 Porque...") with superscript cleanly via DOM nodes
        const numMatch = formatted.match(/^(\d{1,3})\s+([\s\S]+)$/);
        if (numMatch && !seg.accent) {
          const sup = document.createElement('sup');
          sup.className = 'bible-verse-num';
          sup.textContent = numMatch[1];
          lineEl.appendChild(sup);
          const span = document.createElement('span');
          span.className = 'lyric-segment';
          span.textContent = numMatch[2];
          lineEl.appendChild(span);
        } else {
          const span = document.createElement('span');
          span.className = seg.accent ? 'lyric-segment is-accent' : 'lyric-segment';
          span.textContent = formatted;
          lineEl.appendChild(span);
        }
      });
      stack.appendChild(lineEl);
    });

    centerStage.appendChild(stack);
    layout.appendChild(centerStage);
    return layout;
  }

  const stack = document.createElement('div');
  stack.className = 'lyric-stack';

  if (queryLayout === 'lower-third' && slide?.title && slide.title.trim()) {
    const pill = document.createElement('div');
    pill.className = 'lower-third-pill';
    pill.textContent = slide.title.trim();
    stack.appendChild(pill);
  }

  const effectiveTransition = queryTransition || display?.transition || 'preset';
  const useWordSpans = effectiveTransition === 'word-blur'
    || effectiveTransition === 'jovem-rise'
    || (!isBible && presetName === 'jovem-karaoke');
  let wordCounter = 0;

  lines.forEach((lineObj, idx) => {
    const lineEl = document.createElement('div');
    lineEl.className = isBible ? 'lyric-line bible-verse-line' : 'lyric-line';
    lineEl.style.setProperty('--line-idx', String(idx));

    if (!isBible && presetName === 'brush-impact') {
      if (idx === heroIdx) {
        lineEl.classList.add('is-hero');
      } else if (idx < heroIdx) {
        lineEl.classList.add('is-support-top');
      } else {
        lineEl.classList.add('is-support-bottom');
      }
    } else if (!isBible && presetName === 'tech-eclipse') {
      if (idx === heroIdx && lines.length >= 2) {
        lineEl.classList.add('is-hero');
      }
    } else if (!isBible && presetName === 'mixed-editorial') {
      if (idx === heroIdx && lines.length >= 2) {
        lineEl.classList.add('is-hero');
      } else {
        lineEl.classList.add('is-brush');
      }
    } else if (!isBible && presetName === 'kinetic-poster') {
      if (idx === heroIdx || lines.length === 1) {
        lineEl.classList.add('is-hero');
      } else {
        lineEl.classList.add('is-outline-line');
      }
      lineEl.classList.add(idx % 2 === 0 ? 'is-from-left' : 'is-from-right');
    } else if (!isBible && presetName === 'worship-serif') {
      if (lines.length >= 2 && idx === 0 && heroIdx !== 0) {
        lineEl.classList.add('is-eyebrow');
      } else if (idx === heroIdx) {
        lineEl.classList.add('is-hero');
      } else {
        lineEl.classList.add('is-serif-support');
      }
    } else if (!isBible && presetName === 'neon-frame') {
      if (idx === heroIdx && lines.length >= 2) {
        lineEl.classList.add('is-hero');
      }
    } else if (!isBible && presetName === 'highlight-marker') {
      const rots = [-1.4, 1.1, -0.9, 1.3];
      lineEl.style.setProperty('--line-rot', `${rots[idx % rots.length]}deg`);
      if (idx === heroIdx || lines.length === 1) {
        lineEl.classList.add('is-hero');
      } else {
        lineEl.classList.add('is-marker-alt');
      }
    } else if (!isBible && presetName === 'staircase-flow') {
      const step = lines.length <= 2 ? 4.2 : Math.min(4.2, 11 / lines.length);
      const offsetVw = lines.length > 1 ? ((idx - (lines.length - 1) / 2) * step) : 0;
      lineEl.style.setProperty('--cascade-x', `${offsetVw.toFixed(2)}vw`);
      if (idx === heroIdx && lines.length >= 2) {
        lineEl.classList.add('is-hero');
      }
    } else if (!isBible && presetName === 'cinema-bars') {
      if (idx === heroIdx || lines.length === 1) {
        lineEl.classList.add('is-hero');
      } else {
        lineEl.classList.add('is-cinema-track');
      }
    } else if (!isBible && presetName === 'split-duotone') {
      if (idx === heroIdx || lines.length === 1) {
        lineEl.classList.add('is-hero');
      } else {
        lineEl.classList.add('is-duotone-sub');
      }
    } else if (!isBible && presetName === 'glass-card') {
      if (idx === heroIdx && lines.length >= 2) {
        lineEl.classList.add('is-hero');
      }
    } else if (!isBible && presetName === 'emerald-editorial') {
      if (idx === heroIdx || lines.length === 1) {
        lineEl.classList.add('is-hero');
      }
      if (lines.length >= 2) {
        lineEl.classList.add(idx % 2 === 0 ? 'is-align-left' : 'is-align-right');
      }
    } else if (!isBible && (presetName === 'worship-focus' || presetName === 'golden-orbit' || presetName === 'glory-spotlight')) {
      if (idx === heroIdx || lines.length === 1) {
        lineEl.classList.add('is-hero');
      }
    } else if (!isBible && presetName === 'jovem-karaoke') {
      if (idx === heroIdx || lines.length === 1) {
        lineEl.classList.add('is-hero');
      } else {
        lineEl.classList.add('is-jovem-tier');
      }
    } else if (!isBible && presetName === 'cromo-scan') {
      if (idx === heroIdx || lines.length === 1) {
        lineEl.classList.add('is-hero');
      } else {
        lineEl.classList.add('is-cromo-tier');
      }
    } else if (!isBible && presetName === 'cromo-y2k') {
      if (idx === heroIdx || lines.length === 1) {
        lineEl.classList.add('is-hero');
      } else {
        lineEl.classList.add('is-y2k-script');
      }
    } else if (!isBible && presetName === 'neon-liquido') {
      if (idx === heroIdx || lines.length === 1) {
        lineEl.classList.add('is-hero');
      } else {
        lineEl.classList.add('is-liquid-tier');
      }
    } else if (!isBible && presetName === 'carimbo-stamp') {
      if (idx === heroIdx || lines.length === 1) {
        lineEl.classList.add('is-hero');
        const plainUpper = String(lineObj.text || '').toUpperCase();
        if (/[ÀÁÂÃÉÊÍÓÔÕÚÑ]/.test(plainUpper)) {
          lineEl.classList.add('has-top-accent');
        }
      } else {
        lineEl.classList.add('is-carimbo-tier');
      }
    }

    const segments = Array.isArray(lineObj.segments) && lineObj.segments.length > 0
      ? lineObj.segments
      : [{ text: lineObj.text || '', accent: false }];

    const isCromoY2kHero = !isBible && presetName === 'cromo-y2k' && lineEl.classList.contains('is-hero');
    const isNeonLiquidHero = !isBible && presetName === 'neon-liquido' && lineEl.classList.contains('is-hero');
    const isCarimboHero = !isBible && presetName === 'carimbo-stamp' && lineEl.classList.contains('is-hero');

    if (isCromoY2kHero) {
      const fullText = segments.map((s) => formatSegmentText(s.text, textCase)).join('');
      const wrap = document.createElement('span');
      wrap.className = 'cromo-y2k-hero-wrap';
      const base = document.createElement('span');
      base.className = 'cromo-y2k-base';
      base.textContent = fullText;
      const sweep = document.createElement('span');
      sweep.className = 'cromo-y2k-sweep';
      sweep.setAttribute('aria-hidden', 'true');
      sweep.textContent = fullText;
      wrap.appendChild(base);
      wrap.appendChild(sweep);
      lineEl.appendChild(wrap);
    } else if (isNeonLiquidHero) {
      const fullText = segments.map((s) => formatSegmentText(s.text, textCase)).join('');
      const wrap = document.createElement('span');
      wrap.className = 'liquid-rgb-wrap';
      const host = document.createElement('span');
      host.className = 'liquid-rgb-host';
      host.textContent = fullText;
      wrap.appendChild(host);
      ['is-r', 'is-g', 'is-b'].forEach((chClass) => {
        const layer = document.createElement('span');
        layer.className = `liquid-rgb-layer ${chClass}`;
        layer.setAttribute('aria-hidden', 'true');
        layer.textContent = fullText;
        wrap.appendChild(layer);
      });
      lineEl.appendChild(wrap);
    } else {
      const targetParent = isCarimboHero ? document.createElement('span') : lineEl;
      if (isCarimboHero) {
        targetParent.className = 'carimbo-stamp-box';
        lineEl.appendChild(targetParent);
      }

      segments.forEach((seg) => {
        const formatted = formatSegmentText(seg.text, textCase);
        if (useWordSpans) {
          const parts = formatted.split(/(\s+)/);
          parts.forEach((part) => {
            if (!part) return;
            if (/^\s+$/.test(part)) {
              targetParent.appendChild(document.createTextNode(part));
              return;
            }
            const wSpan = document.createElement('span');
            wSpan.className = [
              'lyric-segment',
              seg.accent ? 'is-accent' : '',
              'lyric-word',
              (!isBible && presetName === 'jovem-karaoke') ? 'jovem-word' : ''
            ].filter(Boolean).join(' ');
            wSpan.style.setProperty('--word-idx', String(wordCounter++));
            wSpan.textContent = part;
            targetParent.appendChild(wSpan);
          });
        } else {
          const span = document.createElement('span');
          span.className = seg.accent ? 'lyric-segment is-accent' : 'lyric-segment';
          span.textContent = formatted;
          targetParent.appendChild(span);
        }
      });
    }

    stack.appendChild(lineEl);
  });

  if (!isBible && (presetName === 'ribbon-red' || presetName === 'ribbon-contrast')) {
    const wrapper = document.createElement('div');
    wrapper.className = 'ribbon-wrapper';
    wrapper.appendChild(createRibbonSvg(presetName === 'ribbon-contrast'));
    if (presetName === 'ribbon-contrast') {
      wrapper.appendChild(createCornerSparksSvg());
    }
    wrapper.appendChild(stack);
    return wrapper;
  }

  if (!isBible && presetName === 'kinetic-poster') {
    const wrapper = document.createElement('div');
    wrapper.className = 'poster-wrapper';
    const topRule = document.createElement('div');
    topRule.className = 'poster-rule';
    const botRule = document.createElement('div');
    botRule.className = 'poster-rule is-bottom';
    wrapper.appendChild(topRule);
    wrapper.appendChild(stack);
    wrapper.appendChild(botRule);
    return wrapper;
  }

  if (!isBible && presetName === 'worship-serif') {
    const wrapper = document.createElement('div');
    wrapper.className = 'serif-wrapper';
    wrapper.appendChild(createWorshipOrnamentSvg());
    wrapper.appendChild(stack);
    wrapper.appendChild(createWorshipOrnamentSvg());
    return wrapper;
  }

  if (!isBible && presetName === 'neon-frame') {
    const wrapper = document.createElement('div');
    wrapper.className = 'neon-frame-wrapper';
    wrapper.appendChild(createNeonBracketsSvg());
    wrapper.appendChild(stack);
    return wrapper;
  }

  if (!isBible && presetName === 'staircase-flow') {
    const wrapper = document.createElement('div');
    wrapper.className = 'cascade-wrapper';
    const rail = document.createElement('div');
    rail.className = 'cascade-rail';
    wrapper.appendChild(rail);
    wrapper.appendChild(stack);
    return wrapper;
  }

  if (!isBible && presetName === 'cinema-bars') {
    const wrapper = document.createElement('div');
    wrapper.className = 'cinema-wrapper';
    const topBar = document.createElement('div');
    topBar.className = 'cinema-rule';
    const botBar = document.createElement('div');
    botBar.className = 'cinema-rule is-bottom';
    wrapper.appendChild(topBar);
    wrapper.appendChild(stack);
    wrapper.appendChild(botBar);
    return wrapper;
  }

  if (!isBible && presetName === 'split-duotone') {
    const wrapper = document.createElement('div');
    wrapper.className = 'duotone-wrapper';
    const slash = document.createElement('div');
    slash.className = 'duotone-slash';
    wrapper.appendChild(slash);
    wrapper.appendChild(stack);
    return wrapper;
  }

  if (!isBible && presetName === 'glass-card') {
    const wrapper = document.createElement('div');
    wrapper.className = 'glass-card-wrapper';
    const accentBar = document.createElement('div');
    accentBar.className = 'glass-accent-bar';
    wrapper.appendChild(accentBar);
    wrapper.appendChild(stack);
    return wrapper;
  }

  if (!isBible && presetName === 'jovem-karaoke') {
    const wrapper = document.createElement('div');
    wrapper.className = 'jovem-wrapper';
    const bar = document.createElement('i');
    bar.className = 'jovem-fx-bar';
    bar.setAttribute('aria-hidden', 'true');
    wrapper.appendChild(bar);
    wrapper.appendChild(stack);
    return wrapper;
  }

  if (!isBible && presetName === 'cromo-scan') {
    const wrapper = document.createElement('div');
    wrapper.className = 'cromo-scan-wrapper';
    const scanline = document.createElement('div');
    scanline.className = 'cromo-scanline';
    scanline.setAttribute('aria-hidden', 'true');
    wrapper.appendChild(stack);
    wrapper.appendChild(scanline);
    return wrapper;
  }

  return stack;
}

function fitBibleText() {
  const centerStage = container.querySelector('.bible-center-stage');
  const stack = container.querySelector('.bible-stack');
  if (!centerStage || !stack) return;

  const verseLines = stack.querySelectorAll('.bible-verse-line');
  if (!verseLines.length) return;

  const availW = Math.max(200, centerStage.clientWidth - 16);
  const availH = Math.max(120, centerStage.clientHeight - 16);
  const scaleFactor = Math.max(0.7, Math.min(1.4, (currentFontScalePercent || 100) / 100));

  // Binary search for the largest font size that fills the available central viewport without overflow
  let low = 12;
  let high = Math.round(Math.min(180, Math.max(48, availH * 0.28 * scaleFactor)));
  let best = low;

  while (low <= high) {
    const mid = Math.floor((low + high) / 2);
    for (const el of verseLines) {
      el.style.fontSize = `${mid}px`;
    }
    const fitsH = stack.scrollHeight <= availH;
    const fitsW = stack.scrollWidth <= availW + 4;
    if (fitsH && fitsW) {
      best = mid;
      low = mid + 1;
    } else {
      high = mid - 1;
    }
  }

  // Apply user fontScale cleanly while guaranteeing zero clipping
  const desired = Math.max(12, Math.round(best * (scaleFactor < 1 ? scaleFactor : 1)));
  for (const el of verseLines) {
    el.style.fontSize = `${desired}px`;
  }
}

function autoFitSlide() {
  const root = document.documentElement;
  root.style.setProperty('--fit-scale', '1');

  if (container.classList.contains('slide-is-bible') && queryLayout !== 'lower-third') {
    fitBibleText();
    return;
  }

  const content = container.firstElementChild;
  if (!content) return;

  const safeMargin = Number.parseFloat(getComputedStyle(root).getPropertyValue('--safe-margin-pct')) || 6;
  const maxW = window.innerWidth * (1 - (safeMargin * 2) / 100);
  const maxH = queryLayout === 'lower-third'
    ? window.innerHeight * 0.28
    : window.innerHeight * (1 - (safeMargin * 2.2) / 100);
  const fontScale = Number.parseFloat(getComputedStyle(root).getPropertyValue('--font-scale')) || 1;
  const rect = content.getBoundingClientRect();
  const baseW = Math.max(content.offsetWidth, content.scrollWidth, rect.width / (fontScale || 1));
  const baseH = Math.max(content.offsetHeight, content.scrollHeight, rect.height / (fontScale || 1));
  const measuredW = baseW * fontScale;
  const measuredH = baseH * fontScale;
  if (measuredW <= 0 || measuredH <= 0) return;

  // Support proportional up-scaling on 4K displays (>= 2560px) while keeping 1080p capped at 1.0
  const maxAllowedFit = window.innerWidth >= 2560 ? 1.45 : 1;
  const scaleX = maxW / measuredW;
  const scaleY = maxH / measuredH;
  const fit = Math.min(maxAllowedFit, scaleX, scaleY);
  if (Math.abs(fit - 1) > 0.005) {
    root.style.setProperty('--fit-scale', String(Math.max(0.28, Number(fit.toFixed(3)))));
  }
}

function startJovemKaraokeHighlight() {
  clearJovemKaraokeTimers();
  if (document.body.classList.contains('perf-mode')) return;
  const wrapper = container.querySelector('.jovem-wrapper');
  const bar = wrapper?.querySelector('.jovem-fx-bar');
  const words = wrapper ? [...wrapper.querySelectorAll('.jovem-word')] : [];
  if (!wrapper || !bar || words.length < 2) return;

  const mult = getSpeedMultiplier();
  const startDelay = Math.round(680 * mult);
  const beatMs = Math.round(560 * mult);
  const padX = 7;

  const moveBarToWord = (wordEl) => {
    if (!wrapper.isConnected || !wordEl.isConnected) return;
    const wRect = wrapper.getBoundingClientRect();
    const tRect = wordEl.getBoundingClientRect();
    const scaleX = wrapper.offsetWidth > 0 && wRect.width > 0 ? wRect.width / wrapper.offsetWidth : 1;
    const scaleY = wrapper.offsetHeight > 0 && wRect.height > 0 ? wRect.height / wrapper.offsetHeight : 1;
    const left = (tRect.left - wRect.left) / scaleX - padX;
    const top = (tRect.top - wRect.top) / scaleY;
    const width = tRect.width / scaleX + padX * 2;
    const height = tRect.height / scaleY;
    bar.style.left = `${left.toFixed(1)}px`;
    bar.style.top = `${top.toFixed(1)}px`;
    bar.style.width = `${width.toFixed(1)}px`;
    bar.style.height = `${height.toFixed(1)}px`;
    bar.classList.add('is-visible');
  };

  words.forEach((wordEl, idx) => {
    const t = setTimeout(() => {
      words.forEach((w) => w.classList.remove('is-kon'));
      wordEl.classList.add('is-kon');
      moveBarToWord(wordEl);
    }, startDelay + idx * beatMs);
    jovemKaraokeTimers.push(t);
  });

  const endTimer = setTimeout(() => {
    words.forEach((w) => w.classList.remove('is-kon'));
    bar.classList.remove('is-visible');
  }, startDelay + words.length * beatMs + Math.round(420 * mult));
  jovemKaraokeTimers.push(endTimer);
}

function mountSlide(slide, presetName, display) {
  clearJovemKaraokeTimers();
  const isBible = slide?.itemType === 'bible' || slide?.itemType === 'verse';
  container.className = getEffectiveStyleClasses(display, presetName, isBible);
  container.replaceChildren(buildSlideDom(slide, presetName, display));
  currentPresetApplied = presetName;
  requestAnimationFrame(() => {
    autoFitSlide();
    if (!isBible && presetName === 'jovem-karaoke') {
      startJovemKaraokeHighlight();
    }
  });
}

container.addEventListener('animationend', () => {
  requestAnimationFrame(autoFitSlide);
});

function updateProjectedImage(slide) {
  if (!stageMediaLayer || !stageMediaImgA || !stageMediaImgB) return;
  if (hideMediaFlag || currentProjectionMode !== 'live') {
    stageMediaLayer.classList.add('is-hidden');
    stageMediaImgA.classList.remove('is-active');
    stageMediaImgB.classList.remove('is-active');
    currentStageImageUrl = '';
    return;
  }
  const rawUrl = slide?.visible && slide?.imageUrl ? String(slide.imageUrl).trim() : '';
  const nextUrl = rawUrl.startsWith('/api/live-image') ? rawUrl : '';
  if (!nextUrl) {
    if (currentStageImageUrl) {
      stageMediaLayer.classList.add('is-hidden');
      stageMediaImgA.classList.remove('is-active');
      stageMediaImgB.classList.remove('is-active');
      stageMediaImgA.removeAttribute('src');
      stageMediaImgB.removeAttribute('src');
      currentStageImageUrl = '';
    }
    return;
  }
  if (nextUrl !== currentStageImageUrl) {
    currentStageImageUrl = nextUrl;
    const incoming = activeStageImageSlot === 'a' ? stageMediaImgB : stageMediaImgA;
    const outgoing = activeStageImageSlot === 'a' ? stageMediaImgA : stageMediaImgB;
    activeStageImageSlot = activeStageImageSlot === 'a' ? 'b' : 'a';

    const loader = new Image();
    loader.src = nextUrl;
    const revealImg = () => {
      if (currentStageImageUrl !== nextUrl) return;
      incoming.src = nextUrl;
      stageMediaLayer.classList.remove('is-hidden');
      incoming.classList.add('is-active');
      outgoing.classList.remove('is-active');
    };
    if (typeof loader.decode === 'function') {
      loader.decode().then(revealImg).catch(revealImg);
    } else {
      loader.onload = revealImg;
      loader.onerror = revealImg;
    }
  } else {
    stageMediaLayer.classList.remove('is-hidden');
  }
}

function updateProjectedAlert(slide) {
  if (!stageAlertBar || !stageAlertText) return;
  if (hideAlertsFlag || currentProjectionMode !== 'live') {
    stageAlertBar.classList.add('is-hidden');
    document.body.classList.remove('has-active-alert');
    currentStageAlert = '';
    return;
  }
  const nextAlert = slide?.visible && slide?.alert ? String(slide.alert).trim() : '';
  if (!nextAlert) {
    if (currentStageAlert) {
      stageAlertBar.classList.add('is-hidden');
      document.body.classList.remove('has-active-alert');
      currentStageAlert = '';
    }
    return;
  }
  if (nextAlert !== currentStageAlert) {
    currentStageAlert = nextAlert;
    stageAlertText.textContent = nextAlert;
    stageAlertText.classList.toggle('is-marquee', nextAlert.length > 68);
  }
  stageAlertBar.classList.remove('is-hidden');
  document.body.classList.add('has-active-alert');
}

function updateQrOverlay(qr) {
  if (!qrOverlay || !qrBox || !qrLabelEl || !qrTextEl) return;
  if (!qr?.visible || !qr?.url || currentProjectionMode !== 'live') {
    qrOverlay.classList.add('is-hidden');
    currentQrKey = '';
    return;
  }
  const key = `${qr.url}|${qr.label || ''}|${qr.text || ''}`;
  if (key !== currentQrKey) {
    currentQrKey = key;
    qrBox.replaceChildren(createQrSvgElement(qr.url));
    qrLabelEl.textContent = qr.label || 'Escaneie o QR Code';
    qrTextEl.textContent = qr.text || qr.url;
  }
  qrOverlay.classList.remove('is-hidden');
}

function formatCountdownMMSS(totalSec) {
  const s = Math.max(0, Math.floor(totalSec));
  const hrs = Math.floor(s / 3600);
  const mins = Math.floor((s % 3600) / 60);
  const secs = s % 60;
  if (hrs > 0) {
    return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function tickStandbyCountdown() {
  if (!standbyCountdownEl || !currentStandbyCountdown) return;
  if (!currentStandbyCountdown.running || !currentStandbyCountdown.endsAt) {
    standbyCountdownEl.hidden = true;
    return;
  }
  const remSec = Math.max(0, Math.ceil((currentStandbyCountdown.endsAt - Date.now()) / 1000));
  standbyCountdownEl.textContent = formatCountdownMMSS(remSec);
  standbyCountdownEl.hidden = false;
}

function updateProjectionModeLayers(payload, display) {
  const mode = payload.projectionMode || (payload.blackout ? 'blackout' : 'live');
  currentProjectionMode = mode;

  // F8 True Blackout: #000 curtain + pause videos
  if (blackoutCurtain) {
    blackoutCurtain.classList.toggle('is-hidden', mode !== 'blackout');
  }
  setVideosPausedForBlackout(mode === 'blackout');

  // F9 Standby / Church Logo + Pre-Service Countdown
  if (standbyLayer) {
    const isStandby = mode === 'standby-logo';
    standbyLayer.classList.toggle('is-hidden', !isStandby);
    if (isStandby) {
      const logoUrl = typeof display?.standbyLogoUrl === 'string' && display.standbyLogoUrl.startsWith('/backgrounds/')
        ? display.standbyLogoUrl
        : '';
      if (standbyLogo) {
        if (logoUrl) {
          if (standbyLogo.getAttribute('src') !== logoUrl) standbyLogo.src = logoUrl;
          standbyLogo.hidden = false;
        } else {
          standbyLogo.hidden = true;
        }
      }
      currentStandbyCountdown = payload.standbyCountdown || null;
      if (standbyMessageEl) {
        const msg = currentStandbyCountdown?.running && currentStandbyCountdown?.label
          ? currentStandbyCountdown.label
          : (display?.standbyMessage || 'O culto já vai começar');
        standbyMessageEl.textContent = msg;
      }
      tickStandbyCountdown();
      if (!standbyTickTimer) {
        standbyTickTimer = setInterval(tickStandbyCountdown, 500);
      }
    } else if (standbyTickTimer) {
      clearInterval(standbyTickTimer);
      standbyTickTimer = null;
    }
  }
}

function renderState(payload, forceRemount = false) {
  if (!payload) return;
  const baseDisplay = payload.config?.display || {};
  const slide = payload.liveSlide;
  const appearance = slide?.appearance || null;
  const display = appearance
    ? {
      ...baseDisplay,
      background: appearance.background || baseDisplay.background,
      customMedia: appearance.customMedia !== undefined ? appearance.customMedia : baseDisplay.customMedia,
      preset: appearance.preset || baseDisplay.preset,
      letterStyle: appearance.letterStyle || baseDisplay.letterStyle,
      transition: appearance.transition || baseDisplay.transition,
      accentColor: appearance.accentColor || baseDisplay.accentColor,
      animationSpeed: appearance.animationSpeed || baseDisplay.animationSpeed,
      textCase: appearance.textCase || baseDisplay.textCase,
      textEffect: appearance.textEffect || baseDisplay.textEffect,
      scrimOpacity: appearance.scrimOpacity !== undefined ? appearance.scrimOpacity : baseDisplay.scrimOpacity,
      videoPlaybackRate: appearance.videoPlaybackRate !== undefined ? appearance.videoPlaybackRate : baseDisplay.videoPlaybackRate,
      fontScale: appearance.fontScale || baseDisplay.fontScale,
      verticalAlign: appearance.verticalAlign || baseDisplay.verticalAlign,
      safeMarginPct: appearance.safeMarginPct !== undefined ? appearance.safeMarginPct : baseDisplay.safeMarginPct,
      performanceMode: appearance.performanceMode !== undefined ? appearance.performanceMode : baseDisplay.performanceMode,
      imageFitMode: appearance.imageFitMode || baseDisplay.imageFitMode
    }
    : baseDisplay;

  updateProjectionModeLayers(payload, display);
  applyDisplayConfig(display, payload.backgroundItems || []);
  updateQrOverlay(payload.activeQrOverlay);

  if (!slide) return;

  lastRenderedSlide = slide;
  lastRenderedDisplay = display;

  updateProjectedImage(slide);
  updateProjectedAlert(slide);

  const isBible = Boolean(slide.visible) && (slide.itemType === 'bible' || slide.itemType === 'verse');
  document.body.classList.toggle('is-bible-active', isBible);
  if (bibleBgWatermark) {
    const cleanRef = isBible && slide.title ? slide.title.split(' - ')[0].trim() : '';
    bibleBgWatermark.textContent = cleanRef;
  }

  const effectivePreset = (queryPreset && queryPreset !== 'auto')
    ? queryPreset
    : (appearance?.preset || slide.preset || 'brush-impact');

  const styleKey = getEffectiveStyleClasses(display, effectivePreset, isBible);
  const slideChanged = slide.revision !== currentRevision || forceRemount;
  const styleChangedOnly = !slideChanged && slide.visible && (effectivePreset !== currentPresetApplied || styleKey !== currentStyleKey);

  if (!slideChanged && !styleChangedOnly) {
    requestAnimationFrame(autoFitSlide);
    return;
  }

  currentRevision = slide.revision;
  currentStyleKey = styleKey;

  if (swapTimer) {
    clearTimeout(swapTimer);
    swapTimer = null;
  }

  const speedMult = getSpeedMultiplier();
  const hideDelayMs = Math.round(240 * speedMult);
  const exitDelayMs = Math.round(190 * speedMult);

  if (!slide.visible || !slide.parsed?.lines?.length) {
    clearJovemKaraokeTimers();
    container.classList.add('is-hidden');
    swapTimer = setTimeout(() => {
      container.replaceChildren();
    }, hideDelayMs);
    return;
  }

  const hadVisibleContent = container.childElementCount > 0 && !container.classList.contains('is-hidden');
  if (hadVisibleContent && !styleChangedOnly) {
    clearJovemKaraokeTimers();
    container.classList.add('is-exiting');
    swapTimer = setTimeout(() => {
      mountSlide(slide, effectivePreset, display);
    }, exitDelayMs);
  } else {
    mountSlide(slide, effectivePreset, display);
  }
}

function setDebugStatus(msg, visible = false) {
  if (!debugFlag || !debugPill) return;
  debugPill.textContent = msg;
  debugPill.hidden = !visible;
}

function resetSseWatchdog() {
  clearTimeout(sseWatchdogTimer);
  sseWatchdogTimer = setTimeout(() => {
    setDebugStatus('SSE sem resposta — reconectando...', true);
    if (sseSource) {
      try { sseSource.close(); } catch { /* ignore */ }
      sseSource = null;
    }
    scheduleSseReconnect();
  }, 35000);
}

function scheduleSseReconnect() {
  clearTimeout(sseReconnectTimer);
  sseReconnectTimer = setTimeout(() => {
    connectSse();
  }, sseRetryDelay);
  sseRetryDelay = Math.min(10000, Math.round(sseRetryDelay * 1.5));
}

function connectSse() {
  if (isPreviewMode) return;
  clearTimeout(sseReconnectTimer);
  if (sseSource) {
    try { sseSource.close(); } catch { /* ignore */ }
  }
  const role = queryBg === 'transparent' || queryLayout === 'lower-third' ? 'obs' : 'stage';
  const es = new EventSource(`/api/events?role=${role}`);
  sseSource = es;
  resetSseWatchdog();

  es.addEventListener('ping', () => {
    sseRetryDelay = 1200;
    setDebugStatus('', false);
    resetSseWatchdog();
  });

  es.addEventListener('state', (ev) => {
    sseRetryDelay = 1200;
    setDebugStatus('', false);
    resetSseWatchdog();
    try {
      const data = JSON.parse(ev.data);
      // Avoid unnecessary flicker on reconnect if revision did not change
      const firstMount = currentRevision === -1;
      renderState(data, firstMount);
    } catch {
      // ignore malformed frame
    }
  });

  es.addEventListener('slide', (ev) => {
    resetSseWatchdog();
    try {
      renderState(JSON.parse(ev.data), false);
    } catch {
      // ignore
    }
  });

  es.addEventListener('config', (ev) => {
    resetSseWatchdog();
    try {
      renderState(JSON.parse(ev.data), false);
    } catch {
      // ignore
    }
  });

  es.addEventListener('status', (ev) => {
    resetSseWatchdog();
    try {
      renderState(JSON.parse(ev.data), false);
    } catch {
      // ignore
    }
  });

  es.onerror = () => {
    setDebugStatus('Conexão SSE instável — reconectando...', true);
    if (es.readyState === EventSource.CLOSED) {
      scheduleSseReconnect();
    }
  };
}

// Instant real-time sync from /control preview iframe (zero-latency alongside SSE)
window.addEventListener('message', (ev) => {
  if (ev.origin !== window.location.origin) return;
  if (ev.data?.type === 'kinetic-state' && ev.data.payload) {
    renderState(ev.data.payload, Boolean(ev.data.forceRemount));
  }
  if (ev.data?.type === 'kinetic-safe-guide' && safeGuide) {
    safeGuide.hidden = !ev.data.enabled;
  }
});

// Re-fit lyrics automatically once local fonts finish loading
if (document.fonts) {
  document.fonts.ready.then(() => requestAnimationFrame(autoFitSlide));
  document.fonts.addEventListener?.('loadingdone', () => requestAnimationFrame(autoFitSlide));
}

// Pause preview videos when tab is hidden to save GPU
document.addEventListener('visibilitychange', () => {
  if (isPreviewMode) {
    setVideosPausedForBlackout(document.hidden || currentProjectionMode === 'blackout');
  }
});

window.addEventListener('pagehide', () => {
  clearTimeout(sseWatchdogTimer);
  clearTimeout(sseReconnectTimer);
  if (sseSource) {
    try { sseSource.close(); } catch { /* ignore */ }
  }
});

function toggleFullscreen() {
  if (!document.fullscreenElement) {
    document.documentElement.requestFullscreen?.().catch(() => { });
  } else {
    document.exitFullscreen?.().catch(() => { });
  }
}

window.addEventListener('keydown', (e) => {
  if (e.key === 'f' || e.key === 'F') {
    toggleFullscreen();
  }
});

window.addEventListener('dblclick', () => {
  toggleFullscreen();
});

function resetCursorTimer() {
  document.body.classList.remove('cursor-hidden');
  clearTimeout(cursorTimer);
  cursorTimer = setTimeout(() => {
    document.body.classList.add('cursor-hidden');
  }, 2000);
}

window.addEventListener('mousemove', resetCursorTimer, { passive: true });
window.addEventListener('resize', () => requestAnimationFrame(autoFitSlide));
resetCursorTimer();

connectSse();
