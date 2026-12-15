const params = new URLSearchParams(window.location.search);
const queryBg = params.get('bg');
const queryPreset = params.get('preset');
const queryTransition = params.get('transition');
const queryLetterStyle = params.get('letterStyle');
const queryMedia = params.get('media');
const showSafeGuide = params.get('safe') === '1';

const container = document.getElementById('slide-container');
const stageMediaLayer = document.getElementById('stage-media-layer');
const stageMediaImg = document.getElementById('stage-media-img');
const stageAlertBar = document.getElementById('stage-alert-bar');
const stageAlertText = document.getElementById('stage-alert-text');
const bibleBgWatermark = document.getElementById('bible-bg-watermark');
const videoA = document.getElementById('custom-video-a');
const videoB = document.getElementById('custom-video-b');
const customImage = document.getElementById('custom-image');
const safeGuide = document.getElementById('safe-guide');

if (showSafeGuide && safeGuide) {
  safeGuide.hidden = false;
}

let currentRevision = -1;
let currentPresetApplied = '';
let currentStyleKey = '';
let currentCustomMedia = '';
let currentStageImageUrl = '';
let currentStageAlert = '';
let currentFontScalePercent = 100;
let lastRenderedSlide = null;
let lastRenderedDisplay = null;
let currentVideoPlaybackRate = 1;
let activeVideoSlot = 'a';
let swapTimer = null;
let cursorTimer = null;
let mediaCleanupTimer = null;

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
  currentFontScalePercent = Number(display.fontScale) || 100;
  root.style.setProperty('--accent-color', accent);
  root.style.setProperty('--accent-glow', hexToRgba(accent, 0.58));
  root.style.setProperty('--font-scale', String(currentFontScalePercent / 100));
  root.style.setProperty('--scrim-opacity', String(display.scrimOpacity ?? 0.35));
  applyVideoPlaybackRate(display.videoPlaybackRate ?? 1);

  const effectiveBg = queryBg || display.background || 'custom-media';
  document.body.classList.remove('bg-transparent', 'bg-eclipse-dark', 'bg-paper-light', 'bg-custom-media', 'media-is-light');
  document.body.classList.add(`bg-${effectiveBg}`);

  const speed = display.animationSpeed || 'normal';
  document.body.classList.remove('speed-slow', 'speed-normal', 'speed-intense');
  document.body.classList.add(`speed-${speed}`);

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

function clearCustomMedia() {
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
  clearTimeout(mediaCleanupTimer);

  const url = `/backgrounds/${encodeURIComponent(fileName)}`;
  const isVideo = /\.(mp4|webm)$/i.test(fileName);

  if (isVideo) {
    customImage.classList.remove('is-active');
    const incoming = activeVideoSlot === 'a' ? videoB : videoA;
    const outgoing = activeVideoSlot === 'a' ? videoA : videoB;
    activeVideoSlot = activeVideoSlot === 'a' ? 'b' : 'a';

    incoming.defaultPlaybackRate = currentVideoPlaybackRate;
    incoming.src = url;
    incoming.currentTime = 0;

    const reveal = () => {
      try {
        incoming.playbackRate = currentVideoPlaybackRate;
      } catch {
        // ignore
      }
      incoming.classList.add('is-active');
      outgoing.classList.remove('is-active');
      mediaCleanupTimer = setTimeout(() => {
        outgoing.pause();
        outgoing.removeAttribute('src');
        outgoing.load();
      }, 720);
    };

    incoming.addEventListener('loadeddata', reveal, { once: true });
    incoming.play().then(() => {
      try {
        incoming.playbackRate = currentVideoPlaybackRate;
      } catch {
        // ignore
      }
    }).catch(() => {
      reveal();
    });
  } else {
    for (const v of [videoA, videoB]) {
      v.classList.remove('is-active');
      v.pause();
    }
    customImage.src = url;
    customImage.classList.add('is-active');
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
      const refText = document.createElement('span');
      refText.textContent = slide.title.trim();
      refBadge.appendChild(refText);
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
        const span = document.createElement('span');
        span.className = seg.accent ? 'lyric-segment is-accent' : 'lyric-segment';
        span.textContent = formatSegmentText(seg.text, textCase);
        lineEl.appendChild(span);
      });
      stack.appendChild(lineEl);
    });

    centerStage.appendChild(stack);
    layout.appendChild(centerStage);
    return layout;
  }

  const stack = document.createElement('div');
  stack.className = 'lyric-stack';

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
    }

    const segments = Array.isArray(lineObj.segments) && lineObj.segments.length > 0
      ? lineObj.segments
      : [{ text: lineObj.text || '', accent: false }];

    segments.forEach((seg) => {
      const span = document.createElement('span');
      span.className = seg.accent ? 'lyric-segment is-accent' : 'lyric-segment';
      span.textContent = formatSegmentText(seg.text, textCase);
      lineEl.appendChild(span);
    });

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
  let low = 20;
  let high = Math.round(Math.min(170, Math.max(48, availH * 0.28 * scaleFactor)));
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
  const desired = Math.max(20, Math.round(best * (scaleFactor < 1 ? scaleFactor : 1)));
  for (const el of verseLines) {
    el.style.fontSize = `${desired}px`;
  }
}

function autoFitSlide() {
  const root = document.documentElement;
  root.style.setProperty('--fit-scale', '1');

  if (container.classList.contains('slide-is-bible')) {
    fitBibleText();
    return;
  }

  const content = container.firstElementChild;
  if (!content) return;

  const maxW = window.innerWidth * 0.90;
  const maxH = window.innerHeight * 0.86;
  const fontScale = Number.parseFloat(getComputedStyle(root).getPropertyValue('--font-scale')) || 1;
  const baseW = Math.max(content.offsetWidth, content.scrollWidth);
  const baseH = Math.max(content.offsetHeight, content.scrollHeight);
  const measuredW = baseW * fontScale;
  const measuredH = baseH * fontScale;
  if (measuredW <= 0 || measuredH <= 0) return;

  const scaleX = maxW / measuredW;
  const scaleY = maxH / measuredH;
  const fit = Math.min(1, scaleX, scaleY);
  if (fit < 0.995) {
    root.style.setProperty('--fit-scale', String(Math.max(0.28, Number(fit.toFixed(3)))));
  }
}

function mountSlide(slide, presetName, display) {
  const isBible = slide?.itemType === 'bible' || slide?.itemType === 'verse';
  container.className = getEffectiveStyleClasses(display, presetName, isBible);
  container.replaceChildren(buildSlideDom(slide, presetName, display));
  currentPresetApplied = presetName;
  requestAnimationFrame(() => {
    autoFitSlide();
  });
}

container.addEventListener('animationend', () => {
  requestAnimationFrame(autoFitSlide);
});

function updateProjectedImage(slide) {
  if (!stageMediaLayer || !stageMediaImg) return;
  const nextUrl = slide?.visible && slide?.imageUrl ? String(slide.imageUrl) : '';
  if (!nextUrl) {
    if (currentStageImageUrl) {
      stageMediaLayer.classList.add('is-hidden');
      currentStageImageUrl = '';
    }
    return;
  }
  if (nextUrl !== currentStageImageUrl) {
    currentStageImageUrl = nextUrl;
    stageMediaImg.src = nextUrl;
  }
  stageMediaLayer.classList.remove('is-hidden');
}

function updateProjectedAlert(slide) {
  if (!stageAlertBar || !stageAlertText) return;
  const nextAlert = slide?.visible && slide?.alert ? String(slide.alert).trim() : '';
  if (!nextAlert) {
    if (currentStageAlert) {
      stageAlertBar.classList.add('is-hidden');
      currentStageAlert = '';
    }
    return;
  }
  if (nextAlert !== currentStageAlert) {
    currentStageAlert = nextAlert;
    stageAlertText.textContent = nextAlert;
  }
  stageAlertBar.classList.remove('is-hidden');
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
        fontScale: appearance.fontScale || baseDisplay.fontScale
      }
    : baseDisplay;

  applyDisplayConfig(display, payload.backgroundItems || []);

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

  if (!slide.visible || !slide.parsed?.lines?.length) {
    container.classList.add('is-hidden');
    swapTimer = setTimeout(() => {
      container.replaceChildren();
    }, 240);
    return;
  }

  const hadVisibleContent = container.childElementCount > 0 && !container.classList.contains('is-hidden');
  if (hadVisibleContent && !styleChangedOnly) {
    container.classList.add('is-exiting');
    swapTimer = setTimeout(() => {
      mountSlide(slide, effectivePreset, display);
    }, 190);
  } else {
    mountSlide(slide, effectivePreset, display);
  }
}

function connectSse() {
  const es = new EventSource('/api/events');

  es.addEventListener('state', (ev) => {
    try {
      renderState(JSON.parse(ev.data), true);
    } catch {
      // ignore malformed frame
    }
  });

  es.addEventListener('slide', (ev) => {
    try {
      renderState(JSON.parse(ev.data), false);
    } catch {
      // ignore
    }
  });

  es.addEventListener('config', (ev) => {
    try {
      renderState(JSON.parse(ev.data), false);
    } catch {
      // ignore
    }
  });

  es.onerror = () => {
    // Native EventSource reconnects automatically
  };
}

// Instant real-time sync from /control preview iframe (zero-latency alongside SSE)
window.addEventListener('message', (ev) => {
  if (ev.origin !== window.location.origin) return;
  if (ev.data?.type === 'kinetic-state' && ev.data.payload) {
    renderState(ev.data.payload, Boolean(ev.data.forceRemount));
  }
});

function toggleFullscreen() {
  if (!document.fullscreenElement) {
    document.documentElement.requestFullscreen?.().catch(() => {});
  } else {
    document.exitFullscreen?.().catch(() => {});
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
