import { VALID_PROJECTION_MODES } from '../public/shared/catalog.js';
import { parseSlideText, normalizeForCompare } from './slide-parser.js';
import { isBibleItemType, selectPreset, shouldDisplayItemType } from './style-engine.js';
import { normalizeSongKey, resolveActiveProfile, resolveSlideAppearance } from './profile-engine.js';
import { parseBibleText, formatBiblePresentation } from './holyrics-client.js';

const WEBHOOK_SUPPRESSION_MS = 1500;
const MAX_RECENT_SLIDES = 15;
const LIVE_OVERRIDE_KEYS = [
  'accentColor',
  'fontScale',
  'scrimOpacity',
  'videoPlaybackRate',
  'animationSpeed',
  'textCase',
  'textEffect',
  'background',
  'customMedia',
  'preset',
  'letterStyle',
  'transition',
  'verticalAlign',
  'safeMarginPct',
  'performanceMode',
  'imageFitMode'
];

function makeEmptySlide(revision = 0) {
  return {
    visible: false,
    rawVisible: false,
    title: '',
    artist: '',
    slideNumber: 0,
    totalSlides: 0,
    slideDescription: '',
    nextSlideText: '',
    nextSlideDescription: '',
    itemType: 'song',
    imageUrl: '',
    imageId: '',
    alert: '',
    fromCpInfo: false,
    explicitPreset: null,
    preset: 'brush-impact',
    appearance: null,
    parsed: parseSlideText(''),
    source: 'none',
    signature: 'hidden',
    revision,
    updatedAt: 0
  };
}

export function createStateManager({ getConfig, now = () => Date.now() }) {
  let revision = 0;
  let slideCounter = 0;
  let blackout = false;
  let projectionMode = 'live';
  let simulatorMode = false;
  let lastPreset = null;
  let lastAppearance = null;
  let lastSongKey = '';
  let songSlideCount = 0;
  let lastWebhookAt = -Infinity;
  let stickyWebhookText = '';
  let stickyWebhookPreset = null;
  let liveOverrides = {};
  let recentSlides = [];
  let stageMessage = { text: '', urgent: false, updatedAt: 0 };
  let stageTimer = {
    mode: 'countdown',
    running: false,
    durationSec: 1800,
    remainingSec: 1800,
    endsAt: null,
    startedAt: null,
    elapsedSec: 0,
    label: 'Sermão'
  };
  let standbyCountdown = {
    running: false,
    durationSec: 300,
    endsAt: null,
    label: 'O culto começa em'
  };
  let activeQrOverlay = {
    visible: false,
    label: '',
    text: '',
    url: ''
  };

  function applyLiveOverrides(appearance) {
    if (!appearance) return null;
    if (Object.keys(liveOverrides).length === 0) return appearance;
    const merged = { ...appearance, ...liveOverrides };
    if (liveOverrides.background && liveOverrides.background !== 'custom-media' && !liveOverrides.customMedia) {
      merged.customMedia = '';
    }
    return merged;
  }

  let liveSlide = makeEmptySlide(0);
  let pendingSlide = makeEmptySlide(0);
  let apiConnected = false;
  let triggerConnected = false;
  let triggerLastTitle = '';
  let connectionStatus = {
    state: 'disconnected',
    mode: 'none',
    message: 'Aguardando conexão com o Holyrics',
    lastSuccessAt: null,
    apiConnected: false,
    triggerConnected: false
  };

  const listeners = new Set();

  function emit(eventType, payload) {
    for (const fn of listeners) {
      try {
        fn(eventType, payload);
      } catch {
        // Isolate subscriber errors so one broken client never breaks the state manager
      }
    }
  }

  function isAllowedByConfig(itemType, fromCpInfo, source, cfg) {
    if (source === 'simulator') return true;
    if ((fromCpInfo || itemType === 'cp_announcement') && cfg.holyrics?.useCpInfoFallback) {
      return true;
    }
    return shouldDisplayItemType(itemType, cfg.display.contentFilter);
  }

  function buildSlideRecord(payload, source, previousPresetForAuto) {
    const cfg = getConfig();
    const rawItemType = typeof payload?.itemType === 'string' && payload.itemType.trim()
      ? payload.itemType.trim().toLowerCase()
      : 'song';
    const isBible = isBibleItemType(rawItemType);
    const itemType = isBible ? 'bible' : (rawItemType === 'music' ? 'song' : rawItemType);
    const fromCpInfo = Boolean(payload?.fromCpInfo) || itemType === 'cp_announcement';
    let rawText = typeof payload?.text === 'string' ? payload.text : '';
    let title = typeof payload?.title === 'string' ? payload.title : '';
    const artist = typeof payload?.artist === 'string' ? payload.artist : '';
    const imageUrl = typeof payload?.imageUrl === 'string' ? payload.imageUrl.trim() : '';
    const imageId = typeof payload?.imageId === 'string' ? payload.imageId.trim() : '';
    const alert = typeof payload?.alert === 'string' ? payload.alert.trim() : '';

    if (isBible && (rawText || title)) {
      const formattedBible = formatBiblePresentation(rawText, title);
      if (formattedBible.body) rawText = formattedBible.body;
      if (formattedBible.title) title = formattedBible.title;
    }

    const parsed = parseSlideText(rawText, { preserveProse: isBible });
    const allowedType = isAllowedByConfig(itemType, fromCpInfo, source, cfg);

    const hasVisualContent = !parsed.isEmpty || Boolean(imageUrl) || Boolean(alert);
    const rawVisible = Boolean(payload?.visible) && hasVisualContent;
    const visible = rawVisible && (allowedType || (parsed.isEmpty && !imageUrl && Boolean(alert)));
    const normalizedText = normalizeForCompare(parsed.cleanText);

    let explicitPreset = payload?.preset && payload.preset !== 'auto' ? payload.preset : null;
    if (!explicitPreset && source === 'poll' && stickyWebhookPreset && normalizedText === stickyWebhookText) {
      explicitPreset = stickyWebhookPreset;
    }

    const slideNumber = Number.isFinite(Number(payload?.slideNumber)) ? Number(payload.slideNumber) : 0;
    const totalSlides = Number.isFinite(Number(payload?.totalSlides)) ? Number(payload.totalSlides) : 0;
    const slideDescription = typeof payload?.slideDescription === 'string' ? payload.slideDescription : '';
    const nextSlideText = typeof payload?.nextSlideText === 'string' ? payload.nextSlideText.trim() : '';
    const nextSlideDescription = typeof payload?.nextSlideDescription === 'string' ? payload.nextSlideDescription.trim() : '';

    const songKey = normalizeSongKey(title);
    const isSongChanged = Boolean(songKey && songKey !== lastSongKey);
    const nextSongSlideCount = isSongChanged ? 1 : (songSlideCount + 1);

    const activeProfile = visible ? resolveActiveProfile({ config: cfg, songTitle: title }) : null;
    const baseAppearance = activeProfile
      ? resolveSlideAppearance({
          profile: activeProfile,
          parsedSlide: parsed,
          slideDescription,
          itemType,
          explicitPreset,
          previousAppearance: lastAppearance,
          songChanged: isSongChanged,
          songSlideCount: nextSongSlideCount,
          slideCounter: slideCounter + 1
        })
      : null;
    const appearance = applyLiveOverrides(baseAppearance);

    const preset = appearance
      ? appearance.preset
      : (visible
          ? selectPreset({
              parsedSlide: parsed,
              slideDescription,
              itemType,
              configPreset: cfg.display.preset,
              explicitPreset,
              previousPreset: previousPresetForAuto,
              slideIndex: slideCounter + 1
            })
          : (liveSlide.preset || 'brush-impact'));

    const signature = rawVisible
      ? `${itemType}|${visible ? '1' : '0'}|${normalizedText}|${imageId || imageUrl}|${alert}|${explicitPreset || ''}|${activeProfile ? activeProfile.id : ''}`
      : 'hidden';

    return {
      visible,
      rawVisible,
      title,
      artist,
      slideNumber,
      totalSlides,
      slideDescription,
      nextSlideText,
      nextSlideDescription,
      itemType,
      imageUrl,
      imageId,
      alert,
      fromCpInfo,
      explicitPreset,
      preset,
      appearance,
      parsed,
      source,
      signature,
      revision,
      updatedAt: now(),
      _songKey: songKey,
      _isSongChanged: isSongChanged
    };
  }

  function getSnapshot() {
    return structuredClone({
      liveSlide,
      pendingSlide,
      blackout,
      projectionMode,
      simulatorMode,
      connectionStatus,
      liveOverrides,
      hasLiveOverrides: Object.keys(liveOverrides).length > 0,
      stageMessage,
      stageTimer,
      standbyCountdown,
      activeQrOverlay,
      recentSlides
    });
  }

  function recordRecentSlide(slide) {
    if (!slide?.visible) return;
    const snippet = (slide.parsed?.cleanText || slide.alert || (slide.imageUrl ? '[Imagem]' : '')).trim();
    if (!snippet) return;
    const entry = {
      title: slide.title || '',
      snippet: snippet.slice(0, 120),
      itemType: slide.itemType || 'song',
      slideNumber: slide.slideNumber || 0,
      totalSlides: slide.totalSlides || 0,
      preset: slide.preset || '',
      source: slide.source || 'poll',
      at: slide.updatedAt || now()
    };
    const prev = recentSlides[0];
    if (prev && prev.snippet === entry.snippet && prev.title === entry.title) return;
    recentSlides = [entry, ...recentSlides].slice(0, MAX_RECENT_SLIDES);
  }

  function applyIncomingSlide(payload, source = 'poll') {
    const timestamp = now();

    if (simulatorMode && source === 'poll') {
      return false;
    }

    const parsedIncoming = parseSlideText(typeof payload?.text === 'string' ? payload.text : '');
    const normalizedIncoming = normalizeForCompare(parsedIncoming.cleanText);
    const hasIncomingVisual = !parsedIncoming.isEmpty
      || Boolean(typeof payload?.imageUrl === 'string' && payload.imageUrl.trim())
      || Boolean(typeof payload?.alert === 'string' && payload.alert.trim());
    const incomingVisible = Boolean(payload?.visible) && hasIncomingVisual;

    if (source === 'poll') {
      const withinWebhookWindow = (timestamp - lastWebhookAt) < WEBHOOK_SUPPRESSION_MS;
      if (withinWebhookWindow && incomingVisible && normalizedIncoming !== stickyWebhookText) {
        return false;
      }
      if (!incomingVisible) {
        stickyWebhookText = '';
        stickyWebhookPreset = null;
      }
    }

    if (source === 'webhook') {
      lastWebhookAt = timestamp;
      triggerConnected = true;
      if (typeof payload?.title === 'string' && payload.title.trim()) {
        triggerLastTitle = payload.title.trim();
      }
      if (connectionStatus.state !== 'connected' || !connectionStatus.triggerConnected) {
        const mode = apiConnected ? 'hybrid' : 'trigger';
        connectionStatus = {
          state: 'connected',
          mode,
          message: mode === 'hybrid'
            ? 'Conectado ao Holyrics (API + Botão em Tempo Real)'
            : (triggerLastTitle
              ? `Conectado via Botão do Holyrics • ${triggerLastTitle}`
              : 'Conectado via Botão do Holyrics (Tempo Real)'),
          lastSuccessAt: timestamp,
          apiConnected,
          triggerConnected: true
        };
      }
      if (incomingVisible) {
        stickyWebhookText = normalizedIncoming;
        stickyWebhookPreset = payload?.preset && payload.preset !== 'auto' ? payload.preset : null;
      } else {
        stickyWebhookText = '';
        stickyWebhookPreset = null;
      }
    }

    const target = blackout ? pendingSlide : liveSlide;
    const candidate = buildSlideRecord(payload, source, lastPreset);

    if (candidate.signature === target.signature && candidate.visible === target.visible) {
      if (candidate.visible && candidate.preset !== target.preset && source === 'webhook' && payload?.preset) {
        // Explicit webhook preset change on same text should still update
      } else {
        return false;
      }
    }

    revision += 1;
    if (candidate.visible) {
      slideCounter += 1;
      lastPreset = candidate.preset;
      if (candidate.appearance) {
        lastAppearance = candidate.appearance;
      }
      if (candidate._songKey) {
        if (candidate._isSongChanged) {
          lastSongKey = candidate._songKey;
          songSlideCount = 1;
        } else {
          songSlideCount += 1;
        }
      }
    }
    delete candidate._songKey;
    delete candidate._isSongChanged;
    candidate.revision = revision;

    pendingSlide = candidate;
    if (candidate.visible) {
      recordRecentSlide(candidate);
    }
    if (!blackout) {
      liveSlide = candidate;
      emit('slide', getSnapshot());
    } else {
      emit('status', getSnapshot());
    }
    return true;
  }

  function setProjectionMode(mode) {
    const nextMode = VALID_PROJECTION_MODES.includes(mode) ? mode : 'live';
    const nextBlackout = nextMode !== 'live';
    if (nextMode === projectionMode && nextBlackout === blackout) {
      return getSnapshot();
    }
    projectionMode = nextMode;
    blackout = nextBlackout;
    revision += 1;

    if (blackout) {
      liveSlide = {
        ...makeEmptySlide(revision),
        preset: liveSlide.preset,
        updatedAt: now()
      };
    } else {
      liveSlide = {
        ...pendingSlide,
        revision,
        updatedAt: now()
      };
    }

    emit('slide', getSnapshot());
    return getSnapshot();
  }

  function setBlackout(enabled) {
    return setProjectionMode(Boolean(enabled) ? 'blackout' : 'live');
  }

  function replayCurrentSlide() {
    if (!liveSlide.visible) {
      return { replayed: false, state: getSnapshot() };
    }
    revision += 1;
    liveSlide = {
      ...liveSlide,
      revision,
      updatedAt: now()
    };
    emit('slide', getSnapshot());
    return { replayed: true, state: getSnapshot() };
  }

  function setStageMessage(text, urgent = false) {
    const clean = typeof text === 'string' ? text.trim().slice(0, 220) : '';
    stageMessage = {
      text: clean,
      urgent: Boolean(urgent) && Boolean(clean),
      updatedAt: clean ? now() : 0
    };
    emit('status', getSnapshot());
    return getSnapshot();
  }

  function updateStageTimer(cmd = {}) {
    const ts = now();
    const action = typeof cmd.action === 'string' ? cmd.action.trim().toLowerCase() : '';
    const mode = cmd.mode === 'countup' ? 'countup' : (cmd.mode === 'countdown' ? 'countdown' : stageTimer.mode);
    const label = typeof cmd.label === 'string' ? cmd.label.trim().slice(0, 60) : stageTimer.label;
    const rawDuration = Number(cmd.durationSec);
    const durationSec = Number.isFinite(rawDuration) && rawDuration >= 10
      ? Math.min(86400, Math.round(rawDuration))
      : stageTimer.durationSec;

    if (action === 'reset') {
      stageTimer = {
        mode,
        running: false,
        durationSec,
        remainingSec: durationSec,
        endsAt: null,
        startedAt: null,
        elapsedSec: 0,
        label
      };
    } else if (action === 'pause') {
      if (stageTimer.running) {
        if (stageTimer.mode === 'countdown' && stageTimer.endsAt) {
          const rem = Math.round((stageTimer.endsAt - ts) / 1000);
          stageTimer = { ...stageTimer, running: false, remainingSec: rem, endsAt: null, label };
        } else if (stageTimer.mode === 'countup' && stageTimer.startedAt) {
          const elap = Math.max(0, Math.round((ts - stageTimer.startedAt) / 1000));
          stageTimer = { ...stageTimer, running: false, elapsedSec: elap, startedAt: null, label };
        } else {
          stageTimer = { ...stageTimer, running: false, label };
        }
      }
    } else if (action === 'start' || action === 'toggle') {
      if (action === 'toggle' && stageTimer.running) {
        return updateStageTimer({ action: 'pause' });
      }
      if (mode === 'countdown') {
        const baseRem = Number.isFinite(rawDuration) && rawDuration >= 10
          ? durationSec
          : (stageTimer.mode === 'countdown' && Number.isFinite(stageTimer.remainingSec) ? stageTimer.remainingSec : durationSec);
        stageTimer = {
          mode: 'countdown',
          running: true,
          durationSec,
          remainingSec: baseRem,
          endsAt: ts + baseRem * 1000,
          startedAt: ts,
          elapsedSec: 0,
          label
        };
      } else {
        const prevElapsed = stageTimer.mode === 'countup' ? (stageTimer.elapsedSec || 0) : 0;
        stageTimer = {
          mode: 'countup',
          running: true,
          durationSec,
          remainingSec: durationSec,
          endsAt: null,
          startedAt: ts - prevElapsed * 1000,
          elapsedSec: prevElapsed,
          label
        };
      }
    } else if (Number.isFinite(rawDuration) && rawDuration >= 10) {
      stageTimer = {
        ...stageTimer,
        mode,
        durationSec,
        remainingSec: durationSec,
        endsAt: stageTimer.running && mode === 'countdown' ? ts + durationSec * 1000 : null,
        label
      };
    }

    emit('status', getSnapshot());
    return getSnapshot();
  }

  function updateStandbyCountdown(cmd = {}) {
    const ts = now();
    const action = typeof cmd.action === 'string' ? cmd.action.trim().toLowerCase() : '';
    const label = typeof cmd.label === 'string' ? cmd.label.trim().slice(0, 80) : standbyCountdown.label;
    const rawDuration = Number(cmd.durationSec);
    const durationSec = Number.isFinite(rawDuration) && rawDuration >= 10
      ? Math.min(86400, Math.round(rawDuration))
      : standbyCountdown.durationSec;

    if (action === 'stop' || action === 'reset') {
      standbyCountdown = { running: false, durationSec, endsAt: null, label };
    } else if (action === 'start') {
      standbyCountdown = { running: true, durationSec, endsAt: ts + durationSec * 1000, label };
    } else {
      standbyCountdown = { ...standbyCountdown, durationSec, label };
    }
    emit('config', getSnapshot());
    return getSnapshot();
  }

  function setQrOverlay(payload = {}) {
    const visible = Boolean(payload.visible) && Boolean(typeof payload.url === 'string' && payload.url.trim());
    activeQrOverlay = visible
      ? {
          visible: true,
          label: typeof payload.label === 'string' ? payload.label.trim().slice(0, 60) : '',
          text: typeof payload.text === 'string' ? payload.text.trim().slice(0, 180) : '',
          url: payload.url.trim().slice(0, 300)
        }
      : { visible: false, label: '', text: '', url: '' };
    emit('config', getSnapshot());
    return getSnapshot();
  }

  function setSimulatorMode(enabled) {
    const next = Boolean(enabled);
    if (next === simulatorMode) return getSnapshot();
    simulatorMode = next;
    emit('status', getSnapshot());
    return getSnapshot();
  }

  function setConnectionStatus(status) {
    const incomingState = status?.state || 'disconnected';
    apiConnected = incomingState === 'connected';

    // When connected via Holyrics Button/Trigger without API token (or polling disabled/unreachable),
    // never degrade the live trigger connection back to disconnected.
    if (triggerConnected && !apiConnected) {
      const nextTrigger = {
        state: 'connected',
        mode: 'trigger',
        message: triggerLastTitle
          ? `Conectado via Botão do Holyrics • ${triggerLastTitle}`
          : 'Conectado via Botão do Holyrics (Tempo Real)',
        lastSuccessAt: connectionStatus.lastSuccessAt ?? now(),
        apiConnected: false,
        triggerConnected: true
      };
      const changed = nextTrigger.state !== connectionStatus.state
        || nextTrigger.mode !== connectionStatus.mode
        || nextTrigger.message !== connectionStatus.message
        || nextTrigger.apiConnected !== connectionStatus.apiConnected
        || nextTrigger.triggerConnected !== connectionStatus.triggerConnected;
      connectionStatus = nextTrigger;
      if (changed) {
        emit('status', getSnapshot());
      }
      return;
    }

    const incomingMode = status?.mode || '';
    const mode = apiConnected
      ? (incomingMode === 'plugin' ? 'plugin' : (triggerConnected ? 'hybrid' : 'api'))
      : (incomingMode === 'plugin' ? 'plugin' : (triggerConnected ? 'trigger' : 'none'));

    const next = {
      state: apiConnected ? 'connected' : incomingState,
      mode,
      message: mode === 'hybrid'
        ? 'Conectado ao Holyrics (API + Botão em Tempo Real)'
        : (status?.message || ''),
      lastSuccessAt: status?.lastSuccessAt ?? connectionStatus.lastSuccessAt,
      apiConnected,
      triggerConnected
    };
    const changed = next.state !== connectionStatus.state
      || next.mode !== connectionStatus.mode
      || next.message !== connectionStatus.message
      || next.apiConnected !== connectionStatus.apiConnected
      || next.triggerConnected !== connectionStatus.triggerConnected;
    connectionStatus = next;
    if (changed) {
      emit('status', getSnapshot());
    }
  }

  function registerTriggerHandshake(meta = {}) {
    const timestamp = now();
    triggerConnected = true;
    if (typeof meta?.title === 'string' && meta.title.trim()) {
      triggerLastTitle = meta.title.trim();
    }
    if (simulatorMode && meta?.keepSimulator !== true) {
      simulatorMode = false;
    }
    const mode = apiConnected ? 'hybrid' : 'trigger';
    connectionStatus = {
      state: 'connected',
      mode,
      message: mode === 'hybrid'
        ? 'Conectado ao Holyrics (API + Botão em Tempo Real)'
        : (triggerLastTitle
          ? `Conectado via Botão do Holyrics • ${triggerLastTitle}`
          : 'Conectado via Botão do Holyrics (Tempo Real)'),
      lastSuccessAt: timestamp,
      apiConnected,
      triggerConnected: true
    };
    emit('status', getSnapshot());
    return getSnapshot();
  }

  function disconnectAll(message = 'Desconectado do Holyrics') {
    apiConnected = false;
    triggerConnected = false;
    triggerLastTitle = '';
    lastWebhookAt = -Infinity;
    connectionStatus = {
      state: 'disconnected',
      mode: 'none',
      message,
      lastSuccessAt: connectionStatus.lastSuccessAt,
      apiConnected: false,
      triggerConnected: false
    };
    emit('status', getSnapshot());
    return getSnapshot();
  }

  function onConfigChanged(patch = null) {
    const cfg = getConfig();
    let visibilityChanged = false;

    const hasProfileContext = Boolean(cfg.activeProfileId || liveSlide.appearance);
    if (patch?.display && typeof patch.display === 'object' && hasProfileContext) {
      for (const key of LIVE_OVERRIDE_KEYS) {
        if (!(key in patch.display)) continue;
        const val = cfg.display[key];
        if ((key === 'preset' && val === 'auto') || (key === 'letterStyle' && val === 'preset') || (key === 'transition' && val === 'preset')) {
          delete liveOverrides[key];
        } else {
          liveOverrides[key] = val;
        }
      }
      if (patch.display.background && patch.display.background !== 'custom-media' && !('customMedia' in patch.display)) {
        delete liveOverrides.customMedia;
      }
    }
    if (!hasProfileContext) {
      liveOverrides = {};
    }

    if (pendingSlide.rawVisible) {
      const nextAllowed = isAllowedByConfig(pendingSlide.itemType, pendingSlide.fromCpInfo, pendingSlide.source, cfg);
      if (nextAllowed !== pendingSlide.visible) {
        pendingSlide = { ...pendingSlide, visible: nextAllowed, updatedAt: now() };
        if (nextAllowed) {
          pendingSlide.preset = selectPreset({
            parsedSlide: pendingSlide.parsed,
            slideDescription: pendingSlide.slideDescription,
            itemType: pendingSlide.itemType,
            configPreset: cfg.display.preset,
            explicitPreset: pendingSlide.explicitPreset,
            previousPreset: null,
            slideIndex: slideCounter
          });
        }
        if (!blackout) {
          revision += 1;
          liveSlide = { ...pendingSlide, revision };
          visibilityChanged = true;
        }
      }
    }

    if (liveSlide.visible) {
      const activeProfile = resolveActiveProfile({ config: cfg, songTitle: liveSlide.title });
      if (activeProfile) {
        const sameProfile = lastAppearance?.profileId === activeProfile.id;
        const isDisplayOnlyPatch = Boolean(patch?.display && typeof patch.display === 'object');
        const baseAppearance = isDisplayOnlyPatch && sameProfile && lastAppearance
          ? {
              ...lastAppearance,
              profileName: activeProfile.name
            }
          : resolveSlideAppearance({
              profile: activeProfile,
              parsedSlide: liveSlide.parsed,
              slideDescription: liveSlide.slideDescription,
              itemType: liveSlide.itemType,
              explicitPreset: liveSlide.explicitPreset,
              previousAppearance: sameProfile ? lastAppearance : null,
              songChanged: !sameProfile,
              songSlideCount: Math.max(1, songSlideCount),
              slideCounter: Math.max(1, slideCounter)
            });
        const nextAppearance = applyLiveOverrides(baseAppearance);
        liveSlide = {
          ...liveSlide,
          preset: nextAppearance.preset,
          appearance: nextAppearance,
          updatedAt: now()
        };
        lastPreset = nextAppearance.preset;
        lastAppearance = baseAppearance;
      } else {
        const nextPreset = cfg.display.preset !== 'auto'
          ? selectPreset({
              parsedSlide: liveSlide.parsed,
              slideDescription: liveSlide.slideDescription,
              itemType: liveSlide.itemType,
              configPreset: cfg.display.preset,
              explicitPreset: null,
              previousPreset: null,
              slideIndex: slideCounter
            })
          : (liveSlide.explicitPreset || selectPreset({
              parsedSlide: liveSlide.parsed,
              slideDescription: liveSlide.slideDescription,
              itemType: liveSlide.itemType,
              configPreset: 'auto',
              explicitPreset: null,
              previousPreset: null,
              slideIndex: slideCounter
            }));
        liveSlide = { ...liveSlide, preset: nextPreset, appearance: null, updatedAt: now() };
        lastPreset = nextPreset;
        lastAppearance = null;
      }
    }
    emit(visibilityChanged ? 'slide' : 'config', getSnapshot());
  }

  function clearLiveOverrides() {
    liveOverrides = {};
    lastAppearance = null;
    if (liveSlide.visible && liveSlide.appearance) {
      liveSlide = { ...liveSlide, appearance: null };
    }
    onConfigChanged();
  }

  function subscribe(listener) {
    listeners.add(listener);
    return () => listeners.delete(listener);
  }

  return {
    getSnapshot,
    applyIncomingSlide,
    setBlackout,
    setProjectionMode,
    replayCurrentSlide,
    setStageMessage,
    updateStageTimer,
    updateStandbyCountdown,
    setQrOverlay,
    setSimulatorMode,
    setConnectionStatus,
    registerTriggerHandshake,
    disconnectAll,
    onConfigChanged,
    clearLiveOverrides,
    subscribe
  };
}
