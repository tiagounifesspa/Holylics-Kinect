import {
  PRESET_CATALOG as PRESETS,
  BACKGROUND_CATALOG as BACKGROUNDS,
  TRANSITION_CATALOG as TRANSITIONS,
  LETTER_STYLE_CATALOG as LETTER_STYLES
} from '/shared/catalog.js';
import {
  postJson,
  deleteJson,
  uploadBinaryWithProgress,
  createLiveThrottle,
  setApiHooks
} from './js/api.js';
import {
  showToast,
  openConfirmDialog,
  openPromptDialog,
  showPinUnlockModal
} from './js/confirm-modal.js';
import {
  initLiveExtras,
  renderLiveExtras,
  pushUndoSnapshot,
  performUndo,
  performRedo,
  openCommandPalette
} from './js/live-extras.js';
import {
  initDisplaysModule,
  renderDisplaysUi,
  refreshDisplays
} from './js/displays.js';

// Sequência inspirada diretamente no exemplo1.mp4 para demonstração imediata
const SIMULATOR_SLIDES = [
  { label: '1 • Brush Impacto', text: 'VAMOS\nAO SEU\nENCONTRO', preset: 'brush-impact', itemType: 'song' },
  { label: '2 • Tech Eclipse', text: 'QUANDO A\nMEIA-NOITE\nCHEGAR', preset: 'tech-eclipse', itemType: 'song' },
  { label: '3 • Minimalista', text: 'É NECESSÁRIO\nESTAR', preset: 'wide-minimal', itemType: 'song' },
  { label: '4 • Faixa Vermelha', text: 'COM A CHAMA', preset: 'ribbon-red', itemType: 'song' },
  { label: '5 • Faixa Impacto', text: 'ACESA', preset: 'ribbon-red', itemType: 'song' },
  { label: '6 • Editorial Misto', text: 'O FILHO\nDO HOMEM\nVIRÁ', preset: 'mixed-editorial', itemType: 'song' },
  { label: '7 • Espaçado', text: 'SERÁ QUE\nENCONTRARÁ', preset: 'wide-minimal', itemType: 'song' },
  { label: '8 • Faixa Contraste', text: 'FÉ NA TERRA?', preset: 'ribbon-contrast', itemType: 'song' },
  {
    label: 'BÍBLIA • João 3:16',
    title: 'João 3:16 (NVI)',
    text: 'Porque Deus tanto amou o mundo que deu o seu Filho Unigênito, para que todo o que nele crer não pereça, mas tenha a vida eterna.',
    preset: 'clean-editorial',
    itemType: 'bible'
  },
  {
    label: 'BÍBLIA • Salmos 23:1',
    title: 'Salmos 23:1 (NVI)',
    text: 'O Senhor é o meu pastor; de nada terei falta.',
    preset: 'clean-editorial',
    itemType: 'bible'
  }
];

const TAB_KEYS = ['live', 'profiles', 'backgrounds', 'typography', 'transitions', 'displays', 'integration', 'docs'];

const el = {
  studioShell: document.getElementById('studio-shell'),
  statusPill: document.getElementById('status-pill'),
  statusText: document.getElementById('status-text'),
  teleProfile: document.getElementById('tele-profile'),
  teleBg: document.getElementById('tele-bg'),
  teleTransition: document.getElementById('tele-transition'),
  teleLetter: document.getElementById('tele-letter'),
  navProfileBadge: document.getElementById('nav-profile-badge'),
  navMediaCount: document.getElementById('nav-media-count'),
  navConnDot: document.getElementById('nav-conn-dot'),
  profilesGrid: document.getElementById('profiles-grid'),
  btnProfPrev: document.getElementById('btn-prof-prev'),
  btnProfNext: document.getElementById('btn-prof-next'),
  btnNewProfile: document.getElementById('btn-new-profile'),
  btnRestoreBuiltinProfiles: document.getElementById('btn-restore-builtin-profiles'),
  btnFillCurrentSong: document.getElementById('btn-fill-current-song'),
  songLinkForm: document.getElementById('song-link-form'),
  inputSongTitle: document.getElementById('input-song-title'),
  selectSongProfile: document.getElementById('select-song-profile'),
  songLinksList: document.getElementById('song-links-list'),
  profileEditor: document.getElementById('profile-editor'),
  profileEditorTitle: document.getElementById('profile-editor-title'),
  profileEditorForm: document.getElementById('profile-editor-form'),
  btnCloseEditor: document.getElementById('btn-close-editor'),
  btnCancelEditor: document.getElementById('btn-cancel-editor'),
  btnDeleteProfileEditor: document.getElementById('btn-delete-profile-editor'),
  peLivePreview: document.getElementById('pe-live-preview'),
  pePreviewBg: document.getElementById('pe-preview-bg'),
  pePreviewScrim: document.getElementById('pe-preview-scrim'),
  pePreviewContent: document.getElementById('pe-preview-content'),
  pePreviewLines: document.getElementById('pe-preview-lines'),
  pePreviewTitle: document.getElementById('pe-preview-title'),
  pePreviewCounter: document.getElementById('pe-preview-counter'),
  pePreviewHud: document.getElementById('pe-preview-hud'),
  peComboSummary: document.getElementById('pe-combo-summary'),
  btnPeNextSample: document.getElementById('btn-pe-next-sample'),
  btnPeReplayTr: document.getElementById('btn-pe-replay-tr'),
  peColorSwatches: document.getElementById('pe-color-swatches'),
  peId: document.getElementById('pe-id'),
  peName: document.getElementById('pe-name'),
  peColor: document.getElementById('pe-color'),
  peDesc: document.getElementById('pe-desc'),
  peSpeed: document.getElementById('pe-speed'),
  peCase: document.getElementById('pe-case'),
  peEffect: document.getElementById('pe-effect'),
  peBgEvery: document.getElementById('pe-bg-every'),
  peFontScale: document.getElementById('pe-font-scale'),
  peFontScaleVal: document.getElementById('pe-font-scale-val'),
  peScrim: document.getElementById('pe-scrim'),
  peScrimVal: document.getElementById('pe-scrim-val'),
  peVarySlide: document.getElementById('pe-vary-slide'),
  peVarySong: document.getElementById('pe-vary-song'),
  peBackgrounds: document.getElementById('pe-backgrounds'),
  pePresets: document.getElementById('pe-presets'),
  peLetters: document.getElementById('pe-letters'),
  peTransitions: document.getElementById('pe-transitions'),
  tallyBadge: document.getElementById('tally-badge'),
  stagePreview: document.getElementById('stage-preview'),
  btnToggleSafe: document.getElementById('btn-toggle-safe'),
  btnReplayTransition: document.getElementById('btn-replay-transition'),
  btnTestTransitionPanel: document.getElementById('btn-test-transition-panel'),
  btnBlackout: document.getElementById('btn-blackout'),
  blackoutLabel: document.getElementById('blackout-label'),
  btnCopyObsLocal: document.getElementById('btn-copy-obs-local'),
  btnCopyObsLan: document.getElementById('btn-copy-obs-lan'),
  liveMeta: document.getElementById('live-meta'),
  activePresetBadge: document.getElementById('active-preset-badge'),
  blackoutBanner: document.getElementById('blackout-banner'),
  outdatedServerBanner: document.getElementById('outdated-server-banner'),
  pendingPreview: document.getElementById('pending-preview'),
  toggleSimulator: document.getElementById('toggle-simulator'),
  btnSimPrev: document.getElementById('btn-sim-prev'),
  btnSimNext: document.getElementById('btn-sim-next'),
  btnSimHide: document.getElementById('btn-sim-hide'),
  simSlideList: document.getElementById('sim-slide-list'),
  simEmptyFilter: document.getElementById('sim-empty-filter'),
  deckFilterPills: document.getElementById('deck-filter-pills'),
  btnDeckSearch: document.getElementById('btn-deck-search'),
  deckSearchInput: document.getElementById('deck-search-input'),
  monitorProgressFill: document.getElementById('monitor-progress-fill'),
  liveElapsed: document.getElementById('live-elapsed'),
  sbMode: document.getElementById('sb-mode'),
  sbModeText: document.getElementById('sb-mode-text'),
  sbObsLocal: document.getElementById('sb-obs-local'),
  sbObsLan: document.getElementById('sb-obs-lan'),
  sbLatency: document.getElementById('sb-latency'),
  sbFps: document.getElementById('sb-fps'),
  sbDeckPos: document.getElementById('sb-deck-pos'),
  customSimType: document.getElementById('custom-sim-type'),
  customSimRef: document.getElementById('custom-sim-ref'),
  customSimText: document.getElementById('custom-sim-text'),
  btnSimSendCustom: document.getElementById('btn-sim-send-custom'),
  inspectorModeSub: document.getElementById('inspector-mode-sub'),
  btnResetOverrides: document.getElementById('btn-reset-overrides'),
  presetGrid: document.getElementById('preset-grid'),
  bgGrid: document.getElementById('bg-grid'),
  transitionGrid: document.getElementById('transition-grid'),
  letterStyleGrid: document.getElementById('letter-style-grid'),
  motionGallery: document.getElementById('motion-gallery'),
  btnAddVideo: document.getElementById('btn-add-video'),
  btnAddVideoLabel: document.getElementById('btn-add-video-label'),
  inputAddVideo: document.getElementById('input-add-video'),
  btnRefreshMedia: document.getElementById('btn-refresh-media'),
  customMediaPanel: document.getElementById('custom-media-panel'),
  rangeScrim: document.getElementById('range-scrim'),
  scrimVal: document.getElementById('scrim-val'),
  rangeVideoSpeed: document.getElementById('range-video-speed'),
  videoSpeedVal: document.getElementById('video-speed-val'),
  accentSwatches: document.getElementById('accent-swatches'),
  inputAccentCustom: document.getElementById('input-accent-custom'),
  selectSpeed: document.getElementById('select-speed'),
  selectContentFilter: document.getElementById('select-content-filter'),
  selectTextCase: document.getElementById('select-text-case'),
  selectTextEffect: document.getElementById('select-text-effect'),
  selectVerticalAlign: document.getElementById('select-vertical-align'),
  selectImageFit: document.getElementById('select-image-fit'),
  checkPerfMode: document.getElementById('check-perf-mode'),
  rangeFontScale: document.getElementById('range-font-scale'),
  fontScaleVal: document.getElementById('font-scale-val'),
  previewFrameWrap: document.getElementById('preview-frame-wrap'),
  mediaDropzone: document.getElementById('media-dropzone'),
  uploadProgressWrap: document.getElementById('upload-progress-wrap'),
  uploadProgressBar: document.getElementById('upload-progress-bar'),
  uploadProgressText: document.getElementById('upload-progress-text'),
  connHeroCard: document.getElementById('conn-hero-card'),
  connHeroTitle: document.getElementById('conn-hero-title'),
  connHeroMode: document.getElementById('conn-hero-mode'),
  connHeroSub: document.getElementById('conn-hero-sub'),
  btnQuickConnect: document.getElementById('btn-quick-connect'),
  btnQuickConnectLabel: document.getElementById('btn-quick-connect-label'),
  btnQuickDisconnect: document.getElementById('btn-quick-disconnect'),
  btnOpenDocsConnect: document.getElementById('btn-open-docs-connect'),
  docsFrame: document.getElementById('docs-frame'),
  holyricsForm: document.getElementById('holyrics-form'),
  inputPluginUrl: document.getElementById('input-plugin-url'),
  btnTestHolyrics: document.getElementById('btn-test-holyrics'),
  testResult: document.getElementById('test-result'),
  urlSummary: document.getElementById('url-summary'),
  toast: document.getElementById('toast')
};

let currentState = null;
let currentSimIdx = -1;
let activeBgThumbUrl = '';
let lastLiveSlideKey = '';
let slideStartTime = 0;
let formHydrated = false;
let lastGallerySig = '';
let lastProfilesSig = '';
let lastUrlsSig = '';
let autoPersistedMedia = false;
let safeGuideEnabled = false;
let quickConnectBusy = false;
let activeSse = null;
let sseWatchdog = null;
let sseReconnect = null;
let fpsRafId = null;

function setTeleChip(chipEl, key, value) {
  if (!chipEl) return;
  chipEl.replaceChildren();
  const k = document.createElement('span');
  k.className = 'tele-key';
  k.textContent = `${key}:`;
  const v = document.createElement('span');
  v.className = 'tele-val';
  v.textContent = value;
  chipEl.appendChild(k);
  chipEl.appendChild(document.createTextNode(' '));
  chipEl.appendChild(v);
}

function formatDuration(ms) {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const mins = String(Math.floor(totalSec / 60)).padStart(2, '0');
  const secs = String(totalSec % 60).padStart(2, '0');
  return `${mins}:${secs}`;
}

function updateElapsedDisplay() {
  if (!el.liveElapsed) return;
  if (!slideStartTime || !currentState?.liveSlide?.visible || currentState?.blackout) {
    el.liveElapsed.textContent = '00:00';
    return;
  }
  el.liveElapsed.textContent = formatDuration(Date.now() - slideStartTime);
}

function updateLatencyDisplay(ms) {
  if (!el.sbLatency || !Number.isFinite(ms)) return;
  el.sbLatency.textContent = `${Math.max(1, Math.round(ms))}ms`;
}

setApiHooks({
  onPinRequired: showPinUnlockModal,
  onLatency: (ms) => updateLatencyDisplay(ms)
});

function startFpsMonitor() {
  if (!el.sbFps || typeof requestAnimationFrame !== 'function') return;
  let frames = 0;
  let lastTick = performance.now();
  const step = (now) => {
    if (document.hidden) {
      fpsRafId = null;
      return;
    }
    frames += 1;
    if (now - lastTick >= 1000) {
      const fps = Math.round((frames * 1000) / (now - lastTick));
      el.sbFps.textContent = `${Math.min(fps, 240)} FPS`;
      frames = 0;
      lastTick = now;
    }
    fpsRafId = requestAnimationFrame(step);
  };
  fpsRafId = requestAnimationFrame(step);
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && !fpsRafId) {
      frames = 0;
      lastTick = performance.now();
      fpsRafId = requestAnimationFrame(step);
    }
  });
}

async function copyText(text, label) {
  try {
    await navigator.clipboard.writeText(text);
    showToast(`${label} copiado!`);
  } catch {
    const area = document.createElement('textarea');
    area.value = text;
    document.body.appendChild(area);
    area.select();
    document.execCommand('copy');
    area.remove();
    showToast(`${label} copiado!`);
  }
}

function pushStateToPreviewIframe(statePayload, { forceRemount = false } = {}) {
  try {
    el.stagePreview?.contentWindow?.postMessage(
      { type: 'kinetic-state', payload: statePayload, forceRemount },
      window.location.origin
    );
  } catch {
    // ignore if iframe not ready yet
  }
}

async function applyConfigPatch(patch, { replay = false, skipUndo = false } = {}) {
  try {
    if (!skipUndo && patch?.display && currentState?.config?.display) {
      pushUndoSnapshot(currentState.config.display);
    }
    const res = await postJson('/api/config', patch);
    if (res?.state) {
      const disp = res.state.config?.display || {};
      const requestedNewField = patch?.display && (
        'transition' in patch.display ||
        'letterStyle' in patch.display ||
        'textCase' in patch.display ||
        'textEffect' in patch.display
      );
      if (requestedNewField && disp.transition === undefined && disp.letterStyle === undefined) {
        showToast('Servidor antigo rodando! Feche a janela preta e abra iniciar.bat novamente.', 'error');
      }
      renderState(res.state);
    }
    if (replay) {
      await replayCurrentAnimation();
    }
  } catch (err) {
    showToast(err?.message || 'Erro de comunicação com o servidor local.', 'error');
  }
}

function openDocsInSameScreen(hash = '') {
  const cleanHash = hash && hash.startsWith('#') ? hash : (hash ? `#${hash}` : '');
  const targetUrl = `/docs?embed=1${cleanHash}`;
  if (el.docsFrame) {
    const loadedAlready = Boolean(el.docsFrame.dataset.loaded);
    if (!loadedAlready) {
      el.docsFrame.src = targetUrl;
      el.docsFrame.dataset.loaded = '1';
    } else if (cleanHash) {
      try {
        el.docsFrame.contentWindow.location.hash = cleanHash;
      } catch {
        el.docsFrame.src = targetUrl;
      }
    }
  }
  setActiveTab('docs');
}

function setActiveTab(tabName) {
  const target = TAB_KEYS.includes(tabName) ? tabName : 'live';
  el.studioShell.dataset.activeTab = target;

  document.querySelectorAll('.studio-nav .nav-item[data-tab]').forEach((btn) => {
    const active = btn.dataset.tab === target;
    btn.classList.toggle('is-active', active);
    btn.setAttribute('aria-selected', active ? 'true' : 'false');
  });
  document.querySelectorAll('.studio-dock .dock-panel').forEach((panel) => {
    panel.classList.toggle('is-active', panel.dataset.panel === target);
  });

  try {
    sessionStorage.setItem('hkl-active-tab', target);
  } catch {
    // ignore storage errors
  }

  if (target === 'docs' && el.docsFrame && !el.docsFrame.dataset.loaded) {
    el.docsFrame.src = '/docs?embed=1';
    el.docsFrame.dataset.loaded = '1';
  }
  if (target === 'displays') {
    refreshDisplays({ force: true, silent: true });
  }
}

function getSelectedTriggerHost() {
  const val = el.selectTriggerHost?.value?.trim();
  return val || '127.0.0.1';
}

function getHolyricsScriptUrl(type = 'trigger', { download = false } = {}) {
  const host = getSelectedTriggerHost();
  const params = new URLSearchParams();
  if (type && type !== 'trigger') {
    params.set('type', type);
  }
  if (host && host !== '127.0.0.1') {
    params.set('host', host);
  }
  if (download) {
    params.set('download', '1');
  }
  const qs = params.toString();
  const basePath = type && type !== 'trigger' ? '/api/holyrics-script' : '/api/trigger-script';
  return qs ? `${basePath}?${qs}` : basePath;
}

function getTriggerScriptUrl({ download = false } = {}) {
  return getHolyricsScriptUrl('trigger', { download });
}

function getHolyricsStageUrl() {
  const host = getSelectedTriggerHost();
  const port = currentState?.config?.port || window.location.port || 3456;
  return `http://${host}:${port}/stage`;
}

function getAllowedHostLines() {
  const host = getSelectedTriggerHost();
  const port = currentState?.config?.port || window.location.port || 3456;
  return `http://${host}:${port}\n${host}:${port}\n${host}`;
}

function updateAllowedHostLabels() {
  const host = getSelectedTriggerHost();
  const port = currentState?.config?.port || window.location.port || 3456;
  if (el.allowedHostCode) el.allowedHostCode.textContent = `http://${host}:${port}`;
  if (el.btnCopyAllowedHost) el.btnCopyAllowedHost.textContent = 'Copiar Endereços Permitidos';
  if (el.holyricsStageUrlCode) el.holyricsStageUrlCode.textContent = getHolyricsStageUrl();
}

async function loadScriptPreviewInto(type, targetEl, fallbackMsg) {
  if (!targetEl) return;
  try {
    const res = await fetch(getHolyricsScriptUrl(type));
    if (!res.ok) throw new Error('indisponível');
    targetEl.textContent = await res.text();
  } catch {
    targetEl.textContent = fallbackMsg;
  }
}

async function loadTriggerPreview() {
  await Promise.all([
    loadScriptPreviewInto('trigger', el.triggerCodePreview, '// Não foi possível carregar o script do botão do Holyrics'),
    loadScriptPreviewInto('startup', el.startupCodePreview, '// Não foi possível carregar o script de Startup do Holyrics'),
    loadScriptPreviewInto('control', el.controlCodePreview, '// Não foi possível carregar o script de Controle do Holyrics')
  ]);
  triggerCodeLoaded = true;
}

function syncTriggerHostOptions(urls) {
  if (!el.selectTriggerHost || !el.triggerHostRow) return;
  const lanList = urls?.lan || [];
  const sig = JSON.stringify(lanList.map((i) => `${i.name}:${i.address}`));
  if (sig === lastLanSig) return;
  lastLanSig = sig;

  const prev = el.selectTriggerHost.value || '127.0.0.1';
  el.selectTriggerHost.replaceChildren();

  const localOpt = document.createElement('option');
  localOpt.value = '127.0.0.1';
  localOpt.textContent = 'Neste mesmo computador (127.0.0.1)';
  el.selectTriggerHost.appendChild(localOpt);

  lanList.forEach((iface) => {
    const opt = document.createElement('option');
    opt.value = iface.address;
    opt.textContent = `Outro PC na rede — ${iface.name} (${iface.address})`;
    el.selectTriggerHost.appendChild(opt);
  });

  if ([...el.selectTriggerHost.options].some((o) => o.value === prev)) {
    el.selectTriggerHost.value = prev;
  }
  el.triggerHostRow.hidden = lanList.length === 0;
  updateAllowedHostLabels();
}

function renderConnectionHero(state) {
  if (!el.connHeroCard) return;
  const { connectionStatus, simulatorMode, config } = state;
  const holyrics = config?.holyrics || {};
  const isConnected = connectionStatus?.state === 'connected';
  const isError = connectionStatus?.state === 'error';
  const mode = connectionStatus?.mode || 'none';

  el.connHeroCard.className = 'studio-card conn-hero-card';
  if (isConnected) {
    el.connHeroCard.classList.add('is-connected');
  } else if (isError) {
    el.connHeroCard.classList.add('is-error');
  } else {
    el.connHeroCard.classList.add('is-disconnected');
  }

  if (el.connHeroTitle) {
    if (isConnected) {
      el.connHeroTitle.textContent = 'Conectado ao Holyrics';
    } else if (isError) {
      el.connHeroTitle.textContent = 'Não foi possível conectar ao Holyrics';
    } else {
      el.connHeroTitle.textContent = 'Pronto para conectar ao Holyrics';
    }
  }

  if (el.connHeroMode) {
    const modeLabels = {
      plugin: 'PLUGIN HOLYRICS • HTML',
      hybrid: 'BOTÃO + API • TEMPO REAL',
      trigger: 'BOTÃO NO HOLYRICS',
      api: 'API SERVER',
      none: isError ? 'ATENÇÃO' : 'AGUARDANDO'
    };
    el.connHeroMode.textContent = modeLabels[mode] || (isConnected ? 'CONECTADO' : 'AGUARDANDO');
  }

  if (el.connHeroSub) {
    if (isConnected) {
      el.connHeroSub.textContent = connectionStatus?.message || 'Recebendo todas as projeções do Plugin Holyrics ao vivo.';
    } else if (isError) {
      el.connHeroSub.textContent = connectionStatus?.message || 'Verifique se o Plugin Holyrics está iniciado em Ferramentas → Plugin Holyrics.';
    } else if (holyrics.pluginUrl) {
      el.connHeroSub.textContent = `URL salva (${holyrics.pluginUrl}). Clique em "Salvar e Conectar" ou "Testar Conexão".`;
    } else {
      el.connHeroSub.textContent = 'Cole a URL da saída HTML do Plugin Holyrics (ex.: 192.168.1.6:80/view/text) e clique em Salvar e Conectar.';
    }
  }

  if (el.btnQuickConnect && el.btnQuickConnectLabel && !quickConnectBusy) {
    el.btnQuickConnect.classList.toggle('is-connected', isConnected);
    el.btnQuickConnectLabel.textContent = isConnected ? 'Salvar e Reconectar' : 'Salvar e Conectar';
  }
  if (el.btnQuickDisconnect) {
    el.btnQuickDisconnect.hidden = !isConnected;
  }

  if (el.stepServerBadge) {
    el.stepServerBadge.textContent = `Ativo (porta ${config?.port || 3456})`;
  }
  if (el.stepHolyricsPill && el.stepHolyricsBadge) {
    el.stepHolyricsPill.className = 'conn-step-pill';
    if (isConnected) {
      el.stepHolyricsPill.classList.add('is-ok');
      el.stepHolyricsBadge.textContent = mode === 'trigger'
        ? 'Conectado (Botão)'
        : (mode === 'hybrid' ? 'Conectado (Tempo Real)' : 'Conectado (API)');
    } else if (isError) {
      el.stepHolyricsPill.classList.add('is-warn');
      el.stepHolyricsBadge.textContent = 'Verificar';
    } else {
      el.stepHolyricsBadge.textContent = 'Aguardando';
    }
  }
  if (el.stepStagePill && el.stepStageBadge) {
    el.stepStagePill.className = 'conn-step-pill';
    if (simulatorMode) {
      el.stepStagePill.classList.add('is-warn');
      el.stepStageBadge.textContent = 'Modo Simulador';
    } else if (isConnected) {
      el.stepStagePill.classList.add('is-ok');
      el.stepStageBadge.textContent = 'Ao Vivo (Holyrics)';
    } else {
      el.stepStageBadge.textContent = 'Pronta';
    }
  }
}

async function runQuickConnect() {
  if (quickConnectBusy) return;
  const pluginUrl = el.inputPluginUrl ? el.inputPluginUrl.value.trim() : '';
  if (!pluginUrl) {
    if (el.testResult) {
      el.testResult.hidden = false;
      el.testResult.className = 'diagnostic-box is-warn';
      el.testResult.textContent = 'Cole a URL da saída HTML do Plugin Holyrics (ex.: http://192.168.1.6:80/view/text) antes de salvar.';
    }
    el.inputPluginUrl?.focus();
    return;
  }

  quickConnectBusy = true;
  if (el.btnQuickConnect) el.btnQuickConnect.disabled = true;
  if (el.btnQuickConnectLabel) el.btnQuickConnectLabel.textContent = 'Conectando...';

  if (el.testResult) {
    el.testResult.hidden = false;
    el.testResult.className = 'diagnostic-box';
    el.testResult.textContent = 'Salvando URL e conectando ao Plugin Holyrics...';
  }

  try {
    const payload = {
      holyrics: {
        pluginUrl,
        enabled: true
      }
    };
    const res = await postJson('/api/holyrics/connect', payload);

    if (res?.state) {
      renderState(res.state);
      if (el.inputPluginUrl && res.state.config?.holyrics?.pluginUrl) {
        el.inputPluginUrl.value = res.state.config.holyrics.pluginUrl;
      }
    }

    if (res?.ok) {
      if (el.testResult) {
        el.testResult.hidden = false;
        el.testResult.className = 'diagnostic-box is-ok';
        el.testResult.textContent = res.message || 'Conectado ao Plugin Holyrics com sucesso!';
      }
      showToast('URL salva e conectada ao Plugin Holyrics!');
    } else {
      if (el.testResult) {
        el.testResult.hidden = false;
        el.testResult.className = 'diagnostic-box is-error';
        el.testResult.textContent = res?.message || 'Não foi possível conectar ao Plugin Holyrics.';
      }
    }
  } catch {
    if (el.testResult) {
      el.testResult.hidden = false;
      el.testResult.className = 'diagnostic-box is-error';
      el.testResult.textContent = 'Erro de comunicação com o servidor local.';
    }
  } finally {
    quickConnectBusy = false;
    if (el.btnQuickConnect) el.btnQuickConnect.disabled = false;
    if (currentState) renderConnectionHero(currentState);
  }
}

async function replayCurrentAnimation() {
  // CRITICAL LIVE SAFETY: Never hijack a live Holyrics session into Simulator Mode!
  if (currentState?.liveSlide?.visible) {
    try {
      const res = await postJson('/api/stage/replay', {});
      if (res?.state) {
        renderState(res.state);
        pushStateToPreviewIframe(res.state, { forceRemount: true });
      }
      return;
    } catch (err) {
      showToast(err?.message || 'Erro ao re-animar slide', 'error');
      return;
    }
  }

  // Only auto-trigger a demo slide when Simulator Mode is already active or Holyrics is disconnected
  if (currentState?.simulatorMode || currentState?.connectionStatus?.state !== 'connected') {
    const idx = currentSimIdx >= 0 ? currentSimIdx : 0;
    await triggerSimSlide(idx);
  } else {
    showToast('Holyrics conectado! Exiba um slide no Holyrics para ver a transição ao vivo.');
  }
}

function renderStaticGrids() {
  PRESETS.forEach((p) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'chip preset-chip';
    btn.dataset.preset = p.id;

    const preview = document.createElement('div');
    preview.className = 'preset-chip-preview';
    const mini = document.createElement('span');
    mini.className = `pe-preset-mini ${p.miniClass || ''}`.trim();
    mini.textContent = p.sample || p.label;
    preview.appendChild(mini);

    const meta = document.createElement('div');
    meta.className = 'preset-chip-meta';
    const title = document.createElement('div');
    title.className = 'preset-chip-title';
    title.textContent = p.label;
    meta.appendChild(title);
    if (p.desc) {
      const desc = document.createElement('div');
      desc.className = 'preset-chip-desc';
      desc.textContent = p.desc;
      meta.appendChild(desc);
    }

    btn.appendChild(preview);
    btn.appendChild(meta);
    btn.addEventListener('click', () => {
      applyConfigPatch({ display: { preset: p.id } });
    });
    el.presetGrid.appendChild(btn);
  });

  BACKGROUNDS.forEach((bg) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'bg-card';
    btn.dataset.bg = bg.id;

    const thumb = document.createElement('div');
    thumb.className = `bg-thumb bg-preview-${bg.id}`;

    const previewLabel = document.createElement('span');
    previewLabel.className = 'bg-thumb-label';
    previewLabel.textContent = bg.previewText;
    thumb.appendChild(previewLabel);

    const pill = document.createElement('span');
    pill.className = 'media-pill';
    pill.textContent = bg.badge;
    thumb.appendChild(pill);

    const info = document.createElement('div');
    info.className = 'media-card-info';
    const title = document.createElement('div');
    title.className = 'media-card-title';
    title.textContent = bg.label;
    const sub = document.createElement('div');
    sub.className = 'media-card-sub';
    sub.textContent = bg.desc;
    info.appendChild(title);
    info.appendChild(sub);

    btn.appendChild(thumb);
    btn.appendChild(info);

    btn.addEventListener('click', () => {
      const displayPatch = { background: bg.id };
      if (bg.id === 'custom-media') {
        const backgrounds = currentState?.backgrounds || [];
        const currentMedia = currentState?.config?.display?.customMedia || '';
        if (backgrounds.length > 0 && (!currentMedia || !backgrounds.includes(currentMedia))) {
          displayPatch.customMedia = backgrounds[0];
        }
      }
      applyConfigPatch({ display: displayPatch });
    });
    el.bgGrid.appendChild(btn);
  });

  TRANSITIONS.forEach((tr) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'transition-card';
    btn.dataset.transition = tr.id;

    const title = document.createElement('div');
    title.className = 'transition-title';
    title.textContent = tr.label;

    const desc = document.createElement('div');
    desc.className = 'transition-desc';
    desc.textContent = tr.desc;

    btn.appendChild(title);
    btn.appendChild(desc);
    btn.addEventListener('click', () => {
      applyConfigPatch({ display: { transition: tr.id } }, { replay: true });
    });
    el.transitionGrid.appendChild(btn);
  });

  LETTER_STYLES.forEach((ls) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'letter-card';
    btn.dataset.letterStyle = ls.id;

    const preview = document.createElement('div');
    preview.className = 'letter-card-preview';
    const sample = document.createElement('div');
    sample.className = `letter-sample ${ls.sampleClass}`;
    sample.textContent = ls.sample;
    preview.appendChild(sample);

    const meta = document.createElement('div');
    meta.className = 'letter-card-meta';
    const name = document.createElement('div');
    name.className = 'letter-name';
    name.textContent = ls.label;
    meta.appendChild(name);
    if (ls.desc) {
      const desc = document.createElement('div');
      desc.className = 'letter-desc';
      desc.textContent = ls.desc;
      meta.appendChild(desc);
    }

    btn.appendChild(preview);
    btn.appendChild(meta);
    btn.addEventListener('click', () => {
      applyConfigPatch({ display: { letterStyle: ls.id } });
    });
    el.letterStyleGrid.appendChild(btn);
  });

  SIMULATOR_SLIDES.forEach((item, idx) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `sim-item${item.itemType === 'bible' ? ' is-bible' : ''}`;
    btn.dataset.simIdx = String(idx);
    btn.dataset.itemType = item.itemType || 'song';
    btn.dataset.searchText = `${item.label} ${item.title || ''} ${item.text}`.toLowerCase();

    const bgLayer = document.createElement('div');
    bgLayer.className = 'sim-item-bg';
    bgLayer.setAttribute('aria-hidden', 'true');

    const header = document.createElement('div');
    header.className = 'sim-item-header';

    const tag = document.createElement('div');
    tag.className = 'sim-item-tag';
    tag.textContent = item.label;

    const livePill = document.createElement('span');
    livePill.className = 'sim-item-live-pill';
    livePill.textContent = 'AO VIVO / NO AR';

    header.appendChild(tag);
    header.appendChild(livePill);

    const text = document.createElement('div');
    text.className = 'sim-item-text';
    text.textContent = item.text;

    btn.appendChild(bgLayer);
    btn.appendChild(header);
    btn.appendChild(text);
    btn.addEventListener('click', () => triggerSimSlide(idx));
    el.simSlideList.appendChild(btn);
  });
}

function applyDeckFilter() {
  if (!el.simSlideList) return;
  const q = currentDeckQuery.trim().toLowerCase();
  let visibleCount = 0;

  el.simSlideList.querySelectorAll('.sim-item').forEach((btn) => {
    const type = btn.dataset.itemType || 'song';
    const matchesType = currentDeckFilter === 'all' || type === currentDeckFilter;
    const matchesQuery = !q || (btn.dataset.searchText || '').includes(q);
    const show = matchesType && matchesQuery;
    btn.hidden = !show;
    if (show) visibleCount += 1;
  });

  if (el.simEmptyFilter) {
    el.simEmptyFilter.hidden = visibleCount > 0;
  }
}

async function triggerSimSlide(idx) {
  if (idx < 0 || idx >= SIMULATOR_SLIDES.length) return;
  currentSimIdx = idx;
  const item = SIMULATOR_SLIDES[idx];
  const cfgPreset = currentState?.config?.display?.preset || 'auto';
  const hasActiveProfile = Boolean(currentState?.config?.activeProfileId);
  const isBible = item.itemType === 'bible';
  await postJson('/api/simulator/slide', {
    text: item.text,
    title: item.title || 'Simulador (exemplo1.mp4)',
    slideNumber: idx + 1,
    totalSlides: SIMULATOR_SLIDES.length,
    itemType: item.itemType || 'song',
    visible: true,
    preset: isBible ? 'clean-editorial' : ((!hasActiveProfile && cfgPreset === 'auto') ? item.preset : null)
  });
  highlightSimItem();
}

function highlightSimItem() {
  el.simSlideList.querySelectorAll('.sim-item').forEach((btn) => {
    const isActive = Number(btn.dataset.simIdx) === currentSimIdx;
    btn.classList.toggle('is-active', isActive);
    const bgLayer = btn.querySelector('.sim-item-bg');
    if (bgLayer) {
      bgLayer.style.backgroundImage = isActive && activeBgThumbUrl ? `url("${activeBgThumbUrl}")` : '';
    }
  });
}

function renderMotionGallery(items, selectedFile, isMediaMode) {
  const sig = JSON.stringify((items || []).map(i => `${i.file}:${i.label}:${i.thumbUrl || ''}:${i.builtin ? '1' : '0'}`));
  if (sig !== lastGallerySig) {
    lastGallerySig = sig;
    el.motionGallery.replaceChildren();

    if (!items || items.length === 0) {
      const empty = document.createElement('p');
      empty.className = 'muted';
      empty.textContent = 'Nenhum vídeo ou imagem em public/backgrounds/. Arraste arquivos acima ou clique em Adicionar Vídeo.';
      el.motionGallery.appendChild(empty);
    } else {
      items.forEach((item) => {
        const card = document.createElement('div');
        card.className = 'media-card';
        card.dataset.mediaFile = item.file;
        card.tabIndex = 0;
        card.setAttribute('role', 'button');
        card.setAttribute('aria-label', `Selecionar fundo ${item.label}`);

        const thumb = document.createElement('div');
        thumb.className = 'media-thumb';

        if (item.thumbUrl) {
          const img = document.createElement('img');
          img.src = item.thumbUrl;
          img.alt = item.label;
          img.loading = 'lazy';
          thumb.appendChild(img);
        } else {
          const ph = document.createElement('span');
          ph.className = 'media-thumb-placeholder';
          ph.textContent = item.kind === 'video' ? 'VÍDEO LOOP' : 'IMAGEM';
          thumb.appendChild(ph);
        }

        const pill = document.createElement('span');
        pill.className = 'media-pill';
        pill.textContent = item.kind === 'video' ? 'LOOP' : 'IMG';
        thumb.appendChild(pill);

        // Rename & Delete tools for user-uploaded media
        if (!item.builtin) {
          const tools = document.createElement('div');
          tools.className = 'media-card-tools';

          const btnRen = document.createElement('button');
          btnRen.type = 'button';
          btnRen.className = 'media-tool-btn';
          btnRen.title = 'Renomear mídia';
          btnRen.setAttribute('aria-label', `Renomear ${item.label}`);
          btnRen.textContent = '✎';
          btnRen.addEventListener('click', async (ev) => {
            ev.stopPropagation();
            const newName = await openPromptDialog({
              title: 'Renomear Mídia',
              message: `Informe o novo nome para "${item.file}":`,
              initialValue: item.label,
              placeholder: 'Ex.: Adoração Azul',
              confirmLabel: 'Renomear'
            });
            if (!newName) return;
            try {
              const res = await postJson('/api/backgrounds/rename', { file: item.file, newName });
              if (res?.state) renderState(res.state);
              showToast(`Mídia renomeada para "${res.file}"!`);
            } catch (err) {
              showToast(err?.message || 'Erro ao renomear mídia', 'error');
            }
          });

          const btnDel = document.createElement('button');
          btnDel.type = 'button';
          btnDel.className = 'media-tool-btn is-danger';
          btnDel.title = 'Excluir mídia';
          btnDel.setAttribute('aria-label', `Excluir ${item.label}`);
          btnDel.textContent = '🗑';
          btnDel.addEventListener('click', async (ev) => {
            ev.stopPropagation();
            const usedBy = (currentState?.config?.profiles || [])
              .filter(p => (p.backgrounds || []).includes(`custom-media:${item.file}`))
              .map(p => p.name);
            const warnMsg = usedBy.length > 0
              ? `Este arquivo é usado nos Temas: ${usedBy.join(', ')}. Deseja excluir "${item.file}" mesmo assim?`
              : `Deseja excluir permanentemente o arquivo "${item.file}"?`;
            const ok = await openConfirmDialog({
              title: 'Excluir Mídia Local',
              message: warnMsg,
              confirmLabel: 'Excluir',
              danger: true
            });
            if (!ok) return;
            try {
              const res = await deleteJson(`/api/backgrounds/${encodeURIComponent(item.file)}`);
              if (res?.state) renderState(res.state);
              showToast(`Mídia "${item.label}" excluída.`);
            } catch (err) {
              showToast(err?.message || 'Erro ao excluir mídia', 'error');
            }
          });

          tools.append(btnRen, btnDel);
          thumb.appendChild(tools);
        }

        // Hover lightweight video preview for motion backgrounds
        if (item.kind === 'video') {
          let previewVid = null;
          card.addEventListener('mouseenter', () => {
            if (previewVid) return;
            previewVid = document.createElement('video');
            previewVid.src = item.url;
            previewVid.muted = true;
            previewVid.loop = true;
            previewVid.playsInline = true;
            previewVid.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;object-fit:cover;z-index:1;pointer-events:none;';
            thumb.appendChild(previewVid);
            previewVid.play().catch(() => { });
          });
          card.addEventListener('mouseleave', () => {
            if (!previewVid) return;
            previewVid.pause();
            previewVid.removeAttribute('src');
            previewVid.load();
            previewVid.remove();
            previewVid = null;
          });
        }

        const info = document.createElement('div');
        info.className = 'media-card-info';
        const title = document.createElement('div');
        title.className = 'media-card-title';
        title.textContent = item.label;
        const sub = document.createElement('div');
        sub.className = 'media-card-sub';
        sub.textContent = item.category;

        info.appendChild(title);
        info.appendChild(sub);
        card.appendChild(thumb);
        card.appendChild(info);

        const selectCard = () => {
          applyConfigPatch({
            display: {
              background: 'custom-media',
              customMedia: item.file
            }
          });
        };
        card.addEventListener('click', selectCard);
        card.addEventListener('keydown', (ev) => {
          if (ev.key === 'Enter' || ev.key === ' ') {
            ev.preventDefault();
            selectCard();
          }
        });
        el.motionGallery.appendChild(card);
      });
    }
  }

  el.motionGallery.querySelectorAll('.media-card').forEach((card) => {
    card.classList.toggle('is-active', isMediaMode && card.dataset.mediaFile === selectedFile);
  });
}

function captureVideoThumbnailBlob(file) {
  return new Promise((resolve) => {
    if (!file || !/\.(mp4|webm)$/i.test(file.name || '')) {
      resolve(null);
      return;
    }
    const url = URL.createObjectURL(file);
    const video = document.createElement('video');
    video.muted = true;
    video.playsInline = true;
    video.preload = 'auto';

    let settled = false;
    const finish = (blob) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      video.pause();
      video.removeAttribute('src');
      video.load();
      URL.revokeObjectURL(url);
      resolve(blob);
    };

    const timer = setTimeout(() => finish(null), 3500);

    const drawFrame = () => {
      try {
        const w = 384;
        const h = 216;
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) return finish(null);
        const vw = video.videoWidth || w;
        const vh = video.videoHeight || h;
        const scale = Math.max(w / vw, h / vh);
        const dw = vw * scale;
        const dh = vh * scale;
        ctx.drawImage(video, (w - dw) / 2, (h - dh) / 2, dw, dh);
        canvas.toBlob((blob) => finish(blob || null), 'image/jpeg', 0.82);
      } catch {
        finish(null);
      }
    };

    video.addEventListener('loadeddata', () => {
      const targetTime = Number.isFinite(video.duration) && video.duration > 0.4
        ? Math.min(1, video.duration * 0.2)
        : 0;
      if (targetTime > 0) {
        video.addEventListener('seeked', drawFrame, { once: true });
        try {
          video.currentTime = targetTime;
        } catch {
          drawFrame();
        }
      } else {
        drawFrame();
      }
    }, { once: true });

    video.addEventListener('error', () => finish(null), { once: true });
    video.src = url;
  });
}

async function uploadBackgroundFiles(fileList) {
  const files = [...(fileList || [])];
  if (files.length === 0) return;

  if (el.btnAddVideo) el.btnAddVideo.disabled = true;
  let uploadedCount = 0;
  let lastUploadedFile = '';
  let lastError = '';
  let latestState = null;

  try {
    for (let i = 0; i < files.length; i++) {
      const file = files[i];
      if (el.btnAddVideoLabel) {
        el.btnAddVideoLabel.textContent = files.length > 1
          ? `Enviando ${i + 1}/${files.length}...`
          : 'Enviando vídeo...';
      }

      if (el.uploadProgressWrap) el.uploadProgressWrap.hidden = false;
      let data = {};
      try {
        data = await uploadBinaryWithProgress(
          `/api/backgrounds/upload?filename=${encodeURIComponent(file.name)}`,
          file,
          file.type || 'application/octet-stream',
          (pct) => {
            if (el.uploadProgressBar) el.uploadProgressBar.style.width = `${pct}%`;
            if (el.uploadProgressText) el.uploadProgressText.textContent = `${file.name} • ${pct}%`;
          }
        );
      } catch (err) {
        lastError = err?.message || `Falha ao enviar "${file.name}".`;
        continue;
      }
      if (!data.ok) {
        lastError = data.error || `Falha ao enviar "${file.name}".`;
        continue;
      }

      uploadedCount += 1;
      lastUploadedFile = data.file;
      latestState = data.state || latestState;

      if (/\.(mp4|webm)$/i.test(data.file)) {
        const thumbBlob = await captureVideoThumbnailBlob(file);
        if (thumbBlob) {
          const thumbRes = await fetch(`/api/backgrounds/thumb?filename=${encodeURIComponent(data.file)}`, {
            method: 'POST',
            headers: {
              'Content-Type': 'image/jpeg',
              'X-File-Name': encodeURIComponent(data.file)
            },
            body: thumbBlob
          }).catch(() => null);
          const thumbData = thumbRes ? await thumbRes.json().catch(() => null) : null;
          if (thumbData?.state) {
            latestState = thumbData.state;
          }
        }
      }
    }

    if (latestState) {
      renderState(latestState);
    }
    if (lastUploadedFile) {
      await applyConfigPatch({
        display: {
          background: 'custom-media',
          customMedia: lastUploadedFile
        }
      });
    }
    if (uploadedCount > 0) {
      showToast(uploadedCount === 1
        ? 'Vídeo adicionado e ativado!'
        : `${uploadedCount} vídeos adicionados com sucesso!`);
    } else if (lastError) {
      showToast(lastError);
    }
  } catch {
    showToast('Erro de comunicação ao enviar vídeo.');
  } finally {
    if (el.btnAddVideo) el.btnAddVideo.disabled = false;
    if (el.btnAddVideoLabel) el.btnAddVideoLabel.textContent = 'Adicionar Vídeo';
    if (el.inputAddVideo) el.inputAddVideo.value = '';
    if (el.uploadProgressWrap) el.uploadProgressWrap.hidden = true;
    if (el.uploadProgressBar) el.uploadProgressBar.style.width = '0%';
  }
}

function renderUrlSummary(urls) {
  const sig = JSON.stringify(urls || {});
  if (sig === lastUrlsSig) return;
  lastUrlsSig = sig;
  el.urlSummary.replaceChildren();
  const baseLocal = urls?.local || window.location.origin;
  const entries = [
    { label: 'Telão (Tela Cheia)', url: `${baseLocal}/stage` },
    { label: 'Retorno de Palco (Confidence Monitor)', url: `${baseLocal}/retorno` },
    { label: 'OBS Local (Transparente)', url: `${baseLocal}/stage?bg=transparent` },
    { label: 'OBS Lower-Third (Rodapé Broadcast)', url: `${baseLocal}/stage?bg=transparent&layout=lower-third` },
    { label: 'Chroma Key Verde (ATEM / HDMI)', url: `${baseLocal}/stage?bg=chroma-green` },
    { label: 'Stream Deck / Companion (Blackout)', url: `${baseLocal}/api/quick/blackout` }
  ];
  (urls?.lan || []).slice(0, 2).forEach((iface) => {
    entries.push({ label: `OBS Rede (${iface.name})`, url: `${iface.baseUrl}/stage?bg=transparent` });
    entries.push({ label: `Retorno Rede (${iface.name})`, url: `${iface.baseUrl}/retorno` });
  });

  entries.forEach((item) => {
    const row = document.createElement('div');
    row.className = 'url-row';

    const left = document.createElement('div');
    const lbl = document.createElement('div');
    lbl.className = 'muted';
    lbl.textContent = item.label;
    const code = document.createElement('code');
    code.textContent = item.url;
    left.appendChild(lbl);
    left.appendChild(code);

    const copyBtn = document.createElement('button');
    copyBtn.type = 'button';
    copyBtn.className = 'btn btn-xs btn-secondary';
    copyBtn.textContent = 'Copiar';
    copyBtn.addEventListener('click', () => copyText(item.url, item.label));

    row.appendChild(left);
    row.appendChild(copyBtn);
    el.urlSummary.appendChild(row);
  });
}

function renderState(state) {
  if (!state) return;
  currentState = state;

  const { config, liveSlide, pendingSlide, blackout, simulatorMode, connectionStatus, backgrounds, backgroundItems, urls } = state;
  const display = config?.display || {};
  const holyrics = config?.holyrics || {};

  // Status pill, sidebar connection dot & bottom statusbar mode
  el.statusPill.className = 'status-pill';
  el.navConnDot.className = 'nav-status-dot';
  if (el.sbMode) el.sbMode.className = 'sb-item sb-mode';
  if (simulatorMode) {
    el.statusPill.classList.add('is-simulator');
    el.statusText.textContent = 'Modo Simulador Ativo';
    if (el.sbMode) el.sbMode.classList.add('is-simulator');
    if (el.sbModeText) el.sbModeText.textContent = 'MODO SIMULADOR ATIVO';
  } else if (connectionStatus?.state === 'connected') {
    el.statusPill.classList.add('is-connected');
    el.navConnDot.classList.add('is-connected');
    el.statusText.textContent = connectionStatus.message || 'Conectado ao Holyrics';
    if (el.sbMode) el.sbMode.classList.add('is-connected');
    if (el.sbModeText) el.sbModeText.textContent = 'HOLYRICS CONECTADO';
  } else if (connectionStatus?.state === 'error') {
    el.statusPill.classList.add('is-error');
    el.navConnDot.classList.add('is-error');
    el.statusText.textContent = connectionStatus.message || 'Erro de conexão com Holyrics';
    if (el.sbMode) el.sbMode.classList.add('is-error');
    if (el.sbModeText) el.sbModeText.textContent = 'ERRO DE CONEXÃO';
  } else {
    el.statusPill.classList.add('is-disconnected');
    el.statusText.textContent = connectionStatus?.message || 'Aguardando Holyrics';
    if (el.sbModeText) el.sbModeText.textContent = 'AGUARDANDO HOLYRICS';
  }
  if (el.sbObsLocal) {
    el.sbObsLocal.textContent = 'CONECTADO';
    el.sbObsLocal.className = 'sb-ok';
  }

  // Detect outdated Node server running from before new features were added
  const isOutdatedServer = display.transition === undefined || display.letterStyle === undefined;
  if (el.outdatedServerBanner) {
    el.outdatedServerBanner.hidden = !isOutdatedServer;
  }

  // Fallback metadata if an older server returned only backgrounds[] strings
  const effectiveMediaItems = Array.isArray(backgroundItems) && backgroundItems.length > 0
    ? backgroundItems
    : (backgrounds || []).map((file) => {
      const isVideo = /\.(mp4|webm)$/i.test(file);
      const base = file.replace(/\.[^.]+$/, '');
      return {
        file,
        label: base.replace(/[-_]+/g, ' '),
        category: isVideo ? 'Vídeo em Loop' : 'Imagem Local',
        kind: isVideo ? 'video' : 'image',
        thumbUrl: isVideo ? `/backgrounds/thumbs/${encodeURIComponent(`${base}.jpg`)}` : `/backgrounds/${encodeURIComponent(file)}`
      };
    });

  // Telemetry chips in topbar (shows live slide's profile appearance if active!)
  const profiles = config?.profiles || [];
  const activeProfileId = config?.activeProfileId || '';
  const liveApp = liveSlide?.appearance || null;
  const activeGlobalProfile = profiles.find(p => p.id === activeProfileId) || null;
  const activeProfileLabel = liveApp?.profileName
    ? liveApp.profileName
    : (activeGlobalProfile ? activeGlobalProfile.name : 'Manual');
  if (el.teleProfile) {
    setTeleChip(el.teleProfile, 'Perfil', activeProfileLabel);
  }
  if (el.navProfileBadge) {
    el.navProfileBadge.textContent = String(profiles.length);
  }

  const effBg = liveApp?.background || display.background;
  const effTr = liveApp?.transition || display.transition || 'preset';
  const effLs = liveApp?.letterStyle || display.letterStyle || 'preset';
  const bgMeta = BACKGROUNDS.find(b => b.id === effBg);
  const trMeta = TRANSITIONS.find(t => t.id === effTr);
  const lsMeta = LETTER_STYLES.find(l => l.id === effLs);
  setTeleChip(el.teleBg, 'Fundo', bgMeta ? bgMeta.label : effBg);
  setTeleChip(el.teleTransition, 'Transição', trMeta ? trMeta.label : 'Padrão');
  setTeleChip(el.teleLetter, 'Letra', lsMeta ? lsMeta.label : 'Auto');
  el.navMediaCount.textContent = String(effectiveMediaItems.length);

  // Render Predefinições grid & song links
  renderProfilesSection(
    profiles,
    activeProfileId,
    config?.songProfiles || {},
    liveSlide,
    effectiveMediaItems,
    config?.deletedBuiltinProfiles || []
  );

  // Blackout button, tally & banner
  el.btnBlackout.classList.toggle('is-active', Boolean(blackout));
  el.blackoutLabel.textContent = blackout ? 'TELA LIMPA — VOLTAR' : 'Limpar Tela (Blackout)';
  el.blackoutBanner.hidden = !blackout;
  if (blackout) {
    const pendingText = pendingSlide?.visible && pendingSlide?.parsed?.cleanText
      ? `Em espera: "${pendingSlide.parsed.cleanText.replace(/\n/g, ' / ')}"`
      : 'Nenhum slide em espera';
    el.pendingPreview.textContent = pendingText;
  }

  // Program monitor tally, progress bar & metadata
  el.tallyBadge.className = 'tally-badge';
  if (blackout) {
    el.tallyBadge.classList.add('is-blackout');
    el.tallyBadge.textContent = 'PGM • BLACKOUT';
    el.liveMeta.textContent = 'Saída oculta pelo operador';
    el.activePresetBadge.textContent = 'Blackout';
    if (el.monitorProgressFill) el.monitorProgressFill.style.width = '0%';
    if (el.sbDeckPos) el.sbDeckPos.textContent = 'BLACKOUT';
    lastLiveSlideKey = '';
    slideStartTime = 0;
  } else if (liveSlide?.visible) {
    const isBible = liveSlide.itemType === 'bible' || liveSlide.itemType === 'verse';
    const isImage = liveSlide.itemType === 'image' || Boolean(liveSlide.imageUrl);
    const isVideo = liveSlide.itemType === 'video';
    const isAudio = liveSlide.itemType === 'audio';
    const isText = liveSlide.itemType === 'text' || liveSlide.itemType === 'announcement' || liveSlide.itemType === 'cp';
    el.tallyBadge.classList.add('is-live');
    if (simulatorMode) {
      el.tallyBadge.textContent = 'PGM • SIMULADOR';
    } else if (isBible) {
      el.tallyBadge.textContent = 'PGM • BÍBLIA';
    } else if (isImage) {
      el.tallyBadge.textContent = 'PGM • IMAGEM';
    } else if (isVideo) {
      el.tallyBadge.textContent = 'PGM • VÍDEO';
    } else if (isAudio) {
      el.tallyBadge.textContent = 'PGM • ÁUDIO';
    } else if (isText) {
      el.tallyBadge.textContent = 'PGM • TEXTO';
    } else {
      el.tallyBadge.textContent = 'PGM • NO AR';
    }
    const pos = isBible
      ? (liveSlide.title || 'Versículo')
      : (liveSlide.slideNumber ? `Slide ${liveSlide.slideNumber}${liveSlide.totalSlides ? ' / ' + liveSlide.totalSlides : ''}` : 'Ao vivo');
    el.liveMeta.textContent = isBible ? pos : (liveSlide.slideNumber ? `${liveSlide.title ? liveSlide.title + ' • ' : ''}${pos}` : `${liveSlide.title || 'Projeção'} • ${pos}`);
    const presetMeta = PRESETS.find(p => p.id === liveSlide.preset);
    const presetName = presetMeta ? presetMeta.label : liveSlide.preset;
    el.activePresetBadge.textContent = isImage
      ? 'Imagem / Mídia'
      : (isBible
        ? 'Editorial Bíblia'
        : (liveApp?.profileName ? liveApp.profileName : presetName));
    const pct = liveSlide.slideNumber && liveSlide.totalSlides
      ? Math.min(100, Math.round((liveSlide.slideNumber / liveSlide.totalSlides) * 100))
      : 100;
    if (el.monitorProgressFill) el.monitorProgressFill.style.width = `${pct}%`;
    if (el.sbDeckPos) {
      el.sbDeckPos.textContent = liveSlide.slideNumber && liveSlide.totalSlides
        ? `${liveSlide.slideNumber} / ${liveSlide.totalSlides}`
        : (isBible ? 'BÍBLIA' : 'NO AR');
    }
    const slideKey = `${liveSlide.title || ''}|${liveSlide.slideNumber || 0}|${liveSlide.parsed?.cleanText || ''}`;
    if (slideKey !== lastLiveSlideKey) {
      lastLiveSlideKey = slideKey;
      slideStartTime = Date.now();
    }
  } else {
    el.tallyBadge.classList.add('is-idle');
    el.tallyBadge.textContent = 'PGM • LIVRE';
    const isEmptyBibleDetected = liveSlide.itemType === 'bible'
      && Boolean(liveSlide.title)
      && Boolean(liveSlide.parsed?.isEmpty);
    if (isEmptyBibleDetected && !config?.holyrics?.htmlViewUrl) {
      el.liveMeta.textContent = `Bíblia (${liveSlide.title}) recebida sem texto — configure a URL do Plugin HTML em Integração Holyrics`;
    } else if (isEmptyBibleDetected) {
      el.liveMeta.textContent = `Bíblia (${liveSlide.title}) recebida — verifique se o Plugin HTML do Holyrics está ativo`;
    } else {
      el.liveMeta.textContent = 'Nenhum slide em exibição';
    }
    el.activePresetBadge.textContent = activeGlobalProfile ? activeGlobalProfile.name : 'Tela Livre';
    if (el.monitorProgressFill) el.monitorProgressFill.style.width = '0%';
    if (el.sbDeckPos) el.sbDeckPos.textContent = 'LIVRE';
    lastLiveSlideKey = '';
    slideStartTime = 0;
  }
  updateElapsedDisplay();

  // Compute effective display values currently active on the stage (so Inspector always matches reality!)
  const liveOverrides = state.liveOverrides || {};
  const overrideCount = Object.keys(liveOverrides).length;
  const effDisplay = liveApp
    ? {
      ...display,
      accentColor: liveApp.accentColor || display.accentColor,
      animationSpeed: liveApp.animationSpeed || display.animationSpeed,
      textCase: liveApp.textCase || display.textCase,
      textEffect: liveApp.textEffect || display.textEffect,
      scrimOpacity: liveApp.scrimOpacity !== undefined ? liveApp.scrimOpacity : display.scrimOpacity,
      videoPlaybackRate: liveApp.videoPlaybackRate !== undefined ? liveApp.videoPlaybackRate : display.videoPlaybackRate,
      fontScale: liveApp.fontScale || display.fontScale,
      background: liveApp.background || display.background,
      customMedia: liveApp.customMedia !== undefined ? liveApp.customMedia : display.customMedia,
      transition: liveApp.transition || display.transition,
      letterStyle: liveApp.letterStyle || display.letterStyle
    }
    : display;

  if (el.btnResetOverrides) {
    el.btnResetOverrides.hidden = overrideCount === 0;
  }
  if (el.inspectorModeSub) {
    if (overrideCount > 0 && (activeGlobalProfile || liveApp?.profileName)) {
      el.inspectorModeSub.textContent = `Ajuste ao vivo sobre "${liveApp?.profileName || activeGlobalProfile?.name}"`;
    } else if (activeGlobalProfile || liveApp?.profileName) {
      el.inspectorModeSub.textContent = `Seguindo perfil "${liveApp?.profileName || activeGlobalProfile?.name}"`;
    } else {
      el.inspectorModeSub.textContent = 'Ajustes instantâneos no telão';
    }
  }

  // Simulator switch
  el.toggleSimulator.checked = Boolean(simulatorMode);

  // Active chips & cards
  el.presetGrid.querySelectorAll('.chip').forEach((btn) => {
    btn.classList.toggle('is-active', btn.dataset.preset === display.preset);
  });
  el.bgGrid.querySelectorAll('.bg-card').forEach((btn) => {
    btn.classList.toggle('is-active', btn.dataset.bg === effDisplay.background);
  });
  el.transitionGrid.querySelectorAll('.transition-card').forEach((btn) => {
    btn.classList.toggle('is-active', btn.dataset.transition === (effDisplay.transition || 'preset'));
  });
  el.letterStyleGrid.querySelectorAll('.letter-card').forEach((btn) => {
    btn.classList.toggle('is-active', btn.dataset.letterStyle === (effDisplay.letterStyle || 'preset'));
  });

  // Motion gallery, active slide background thumbnail & custom media
  renderMotionGallery(effectiveMediaItems, effDisplay.customMedia || '', effDisplay.background === 'custom-media');
  const activeMediaItem = effDisplay.background === 'custom-media'
    ? effectiveMediaItems.find((m) => m.file === effDisplay.customMedia) || effectiveMediaItems[0]
    : null;
  activeBgThumbUrl = activeMediaItem?.thumbUrl || '';
  if (liveSlide?.visible && simulatorMode && liveSlide.slideNumber >= 1 && liveSlide.slideNumber <= SIMULATOR_SLIDES.length) {
    const candidate = SIMULATOR_SLIDES[liveSlide.slideNumber - 1];
    if (candidate && (liveSlide.parsed?.rawText === candidate.text || liveSlide.parsed?.cleanText === candidate.text)) {
      currentSimIdx = liveSlide.slideNumber - 1;
    }
  } else if (!liveSlide?.visible) {
    currentSimIdx = -1;
  }
  highlightSimItem();
  if (!autoPersistedMedia && display.background === 'custom-media' && backgrounds?.length > 0 && (!display.customMedia || !backgrounds.includes(display.customMedia))) {
    autoPersistedMedia = true;
    postJson('/api/config', { display: { customMedia: backgrounds[0] } }).catch(() => { });
  }

  const scrimPct = Math.round((effDisplay.scrimOpacity ?? 0.35) * 100);
  if (document.activeElement !== el.rangeScrim) {
    el.rangeScrim.value = String(scrimPct);
    el.scrimVal.textContent = `${scrimPct}%`;
  }

  const videoRate = Number(effDisplay.videoPlaybackRate ?? 1);
  if (el.rangeVideoSpeed && el.videoSpeedVal && document.activeElement !== el.rangeVideoSpeed) {
    el.rangeVideoSpeed.value = String(videoRate);
    el.videoSpeedVal.textContent = `${videoRate.toFixed(2)}x`;
  }

  const accent = (effDisplay.accentColor || '#E5192D').toUpperCase();
  if (document.activeElement !== el.inputAccentCustom) {
    el.inputAccentCustom.value = accent;
  }
  el.accentSwatches.querySelectorAll('.swatch').forEach((s) => {
    const active = s.dataset.color.toUpperCase() === accent;
    s.classList.toggle('is-active', active);
    s.setAttribute('aria-pressed', active ? 'true' : 'false');
  });

  el.selectSpeed.value = effDisplay.animationSpeed || 'normal';
  el.selectContentFilter.value = display.contentFilter || 'songs-and-bible';
  el.selectTextCase.value = effDisplay.textCase || 'uppercase';
  el.selectTextEffect.value = effDisplay.textEffect || 'shadow';
  if (el.selectVerticalAlign) el.selectVerticalAlign.value = effDisplay.verticalAlign || 'center';
  if (el.selectImageFit) el.selectImageFit.value = effDisplay.imageFitMode || 'framed';
  if (el.checkPerfMode) el.checkPerfMode.checked = Boolean(effDisplay.performanceMode);
  if (document.activeElement !== el.rangeFontScale) {
    el.rangeFontScale.value = String(effDisplay.fontScale || 100);
    el.fontScaleVal.textContent = `${effDisplay.fontScale || 100}%`;
  }

  // Update Blackout ARIA & Transport safety indicator
  if (el.btnBlackout) {
    el.btnBlackout.setAttribute('aria-pressed', blackout ? 'true' : 'false');
  }
  const simTransportDisabled = !simulatorMode && connectionStatus?.state === 'connected';
  if (el.btnSimPrev) el.btnSimPrev.disabled = simTransportDisabled;
  if (el.btnSimNext) el.btnSimNext.disabled = simTransportDisabled;

  // LAN URLs
  const lanList = urls?.lan || [];
  if (lanList.length > 0) {
    el.btnCopyObsLan.hidden = false;
    el.btnCopyObsLan.dataset.url = `${lanList[0].baseUrl}/stage?bg=transparent`;
  } else {
    el.btnCopyObsLan.hidden = true;
  }
  el.btnCopyObsLocal.dataset.url = `${urls?.local || window.location.origin}/stage?bg=transparent`;
  renderUrlSummary(urls);
  renderConnectionHero(state);
  renderLiveExtras(state);
  renderDisplaysUi(state);
  pushStateToPreviewIframe(state, { forceRemount: false });

  // Hydrate Holyrics form once
  if (!formHydrated) {
    if (el.inputPluginUrl) el.inputPluginUrl.value = holyrics.pluginUrl || holyrics.htmlViewUrl || '';
    formHydrated = true;
  }
}

function bindEvents() {
  // Studio sidebar menu navigation
  document.querySelectorAll('.studio-nav .nav-item[data-tab]').forEach((btn) => {
    btn.addEventListener('click', () => setActiveTab(btn.dataset.tab));
  });

  if (el.teleProfile) {
    el.teleProfile.addEventListener('click', () => setActiveTab('profiles'));
  }

  if (el.statusPill) {
    el.statusPill.addEventListener('click', () => setActiveTab('integration'));
  }

  if (el.btnOpenDocsConnect) {
    el.btnOpenDocsConnect.addEventListener('click', () => openDocsInSameScreen('#conexao-holyrics'));
  }

  window.addEventListener('message', (ev) => {
    if (ev.origin !== window.location.origin) return;
    if (ev.data?.type === 'hkl-docs-tab' && typeof ev.data.tab === 'string') {
      setActiveTab(ev.data.tab);
    }
  });

  if (el.deckFilterPills) {
    el.deckFilterPills.querySelectorAll('.filter-pill').forEach((btn) => {
      btn.addEventListener('click', () => {
        currentDeckFilter = btn.dataset.filter || 'all';
        el.deckFilterPills.querySelectorAll('.filter-pill').forEach((p) => {
          p.classList.toggle('is-active', p === btn);
        });
        applyDeckFilter();
      });
    });
  }

  if (el.btnDeckSearch && el.deckSearchInput) {
    el.btnDeckSearch.addEventListener('click', () => {
      const opening = el.deckSearchInput.hidden;
      el.deckSearchInput.hidden = !opening;
      el.btnDeckSearch.classList.toggle('is-active', opening);
      if (opening) {
        el.deckSearchInput.focus();
      } else {
        el.deckSearchInput.value = '';
        currentDeckQuery = '';
        applyDeckFilter();
      }
    });
    el.deckSearchInput.addEventListener('input', () => {
      currentDeckQuery = el.deckSearchInput.value;
      applyDeckFilter();
    });
  }

  if (el.btnProfPrev && el.profilesGrid) {
    el.btnProfPrev.addEventListener('click', () => {
      el.profilesGrid.scrollBy({ left: -290, behavior: 'smooth' });
    });
  }
  if (el.btnProfNext && el.profilesGrid) {
    el.btnProfNext.addEventListener('click', () => {
      el.profilesGrid.scrollBy({ left: 290, behavior: 'smooth' });
    });
  }

  if (el.btnNewProfile) {
    el.btnNewProfile.addEventListener('click', () => openProfileEditor(null));
  }
  if (el.btnRestoreBuiltinProfiles) {
    el.btnRestoreBuiltinProfiles.addEventListener('click', async () => {
      const ok = await openConfirmDialog({
        title: 'Restaurar Temas Padrão',
        message: 'Deseja restaurar todos os Temas padrão que foram excluídos? Seus temas personalizados serão mantidos.',
        confirmLabel: 'Restaurar'
      });
      if (!ok) return;
      try {
        const res = await postJson('/api/profiles/restore-builtins', {});
        if (res?.state) renderState(res.state);
        showToast('Temas padrão restaurados!');
      } catch (err) {
        showToast(err?.message || 'Erro ao restaurar Temas padrão', 'error');
      }
    });
  }
  if (el.btnCloseEditor) {
    el.btnCloseEditor.addEventListener('click', () => { el.profileEditor.hidden = true; });
  }
  if (el.btnCancelEditor) {
    el.btnCancelEditor.addEventListener('click', () => { el.profileEditor.hidden = true; });
  }
  if (el.btnDeleteProfileEditor) {
    el.btnDeleteProfileEditor.addEventListener('click', async () => {
      const targetId = el.peId?.value?.trim() || '';
      if (!targetId) return;
      const prof = (currentState?.config?.profiles || []).find((p) => p.id === targetId)
        || { id: targetId, name: el.peName?.value?.trim() || targetId };
      await confirmAndDeleteProfile(prof);
    });
  }

  // Live preview bindings for every adjustment inside the Profile Editor
  if (el.peColorSwatches) {
    el.peColorSwatches.querySelectorAll('.pe-swatch').forEach((btn) => {
      btn.addEventListener('click', () => {
        el.peColor.value = btn.dataset.color;
        syncProfileColorSwatches(btn.dataset.color);
        updateProfileEditorPreview();
      });
    });
  }
  if (el.peColor) {
    el.peColor.addEventListener('input', () => {
      syncProfileColorSwatches(el.peColor.value);
      updateProfileEditorPreview();
    });
  }
  if (el.peName) {
    el.peName.addEventListener('input', () => updateProfileEditorPreview());
  }
  if (el.peSpeed) {
    el.peSpeed.addEventListener('change', () => updateProfileEditorPreview({ replayTransition: true }));
  }
  if (el.peCase) {
    el.peCase.addEventListener('change', () => updateProfileEditorPreview());
  }
  if (el.peEffect) {
    el.peEffect.addEventListener('change', () => updateProfileEditorPreview());
  }
  if (el.peFontScale) {
    el.peFontScale.addEventListener('input', () => {
      if (el.peFontScaleVal) el.peFontScaleVal.textContent = `${el.peFontScale.value}%`;
      updateProfileEditorPreview();
    });
  }
  if (el.peScrim) {
    el.peScrim.addEventListener('input', () => {
      if (el.peScrimVal) el.peScrimVal.textContent = `${el.peScrim.value}%`;
      updateProfileEditorPreview();
    });
  }
  if (el.btnPeNextSample) {
    el.btnPeNextSample.addEventListener('click', () => {
      pePreviewSlideIdx = (pePreviewSlideIdx + 1) % PE_SAMPLE_SLIDES.length;
      updateProfileEditorPreview({ replayTransition: true });
    });
  }
  if (el.btnPeReplayTr) {
    el.btnPeReplayTr.addEventListener('click', () => {
      updateProfileEditorPreview({ replayTransition: true });
    });
  }

  if (el.btnFillCurrentSong) {
    el.btnFillCurrentSong.addEventListener('click', () => {
      const title = currentState?.liveSlide?.title || currentState?.pendingSlide?.title || '';
      if (title) {
        el.inputSongTitle.value = title;
        el.inputSongTitle.focus();
      }
    });
  }

  if (el.songLinkForm) {
    el.songLinkForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const title = el.inputSongTitle.value.trim();
      const profileId = el.selectSongProfile.value;
      if (!title || !profileId) return;
      try {
        const res = await postJson('/api/profiles/song-link', { title, profileId });
        if (res?.state) renderState(res.state);
        el.inputSongTitle.value = '';
        showToast(`Música "${title}" vinculada!`);
      } catch (err) {
        showToast(err?.message || 'Erro ao vincular música', 'error');
      }
    });
  }

  if (el.profileEditorForm) {
    el.profileEditorForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const readChecked = (container) => [...container.querySelectorAll('input[type="checkbox"]:checked')].map(i => i.value);
      const name = el.peName.value.trim();
      if (!name) {
        showToast('Informe um nome válido para o Tema.', 'error');
        el.peName.focus();
        return;
      }
      const backgrounds = readChecked(el.peBackgrounds);
      const presets = readChecked(el.pePresets);
      const letterStyles = readChecked(el.peLetters);
      const transitions = readChecked(el.peTransitions);
      if (!backgrounds.length || !presets.length || !letterStyles.length || !transitions.length) {
        showToast('Selecione pelo menos 1 fundo, 1 layout, 1 estilo de letra e 1 transição.', 'error');
        return;
      }
      const profile = {
        id: el.peId.value.trim() || undefined,
        name,
        description: el.peDesc.value.trim(),
        accentColor: el.peColor.value,
        animationSpeed: el.peSpeed.value,
        textCase: el.peCase.value,
        textEffect: el.peEffect.value,
        varyBgEveryNSlides: Number(el.peBgEvery.value) || 0,
        fontScale: Number(el.peFontScale.value) || 100,
        scrimOpacity: el.peScrim ? Number(el.peScrim.value) / 100 : 0.35,
        varyOnSlide: el.peVarySlide.checked,
        varyBgOnSong: el.peVarySong.checked,
        backgrounds,
        presets,
        letterStyles,
        transitions
      };
      try {
        const res = await postJson('/api/profiles', { profile });
        if (res?.state) renderState(res.state);
        el.profileEditor.hidden = true;
        showToast(`Tema "${profile.name}" salvo!`);
      } catch (err) {
        showToast(err?.message || 'Erro ao salvar Tema', 'error');
      }
    });
  }

  el.btnToggleSafe.addEventListener('click', () => {
    safeGuideEnabled = !safeGuideEnabled;
    el.btnToggleSafe.classList.toggle('is-active', safeGuideEnabled);
    el.btnToggleSafe.setAttribute('aria-pressed', safeGuideEnabled ? 'true' : 'false');
    try {
      el.stagePreview?.contentWindow?.postMessage(
        { type: 'kinetic-safe-guide', enabled: safeGuideEnabled },
        window.location.origin
      );
    } catch {
      // ignore
    }
  });

  el.btnReplayTransition.addEventListener('click', replayCurrentAnimation);
  el.btnTestTransitionPanel.addEventListener('click', replayCurrentAnimation);

  el.btnBlackout.addEventListener('click', async () => {
    try {
      const res = await postJson('/api/blackout', { enabled: !currentState?.blackout });
      if (res?.state) renderState(res.state);
    } catch (err) {
      showToast(err?.message || 'Erro ao alternar Blackout', 'error');
    }
  });

  el.btnCopyObsLocal.addEventListener('click', () => {
    copyText(el.btnCopyObsLocal.dataset.url || `${window.location.origin}/stage?bg=transparent`, 'URL OBS Local');
  });

  el.btnCopyObsLan.addEventListener('click', () => {
    if (el.btnCopyObsLan.dataset.url) {
      copyText(el.btnCopyObsLan.dataset.url, 'URL OBS Rede');
    }
  });

  if (el.btnAddVideo && el.inputAddVideo) {
    el.btnAddVideo.addEventListener('click', () => {
      el.inputAddVideo.click();
    });
    el.inputAddVideo.addEventListener('change', () => {
      if (el.inputAddVideo.files?.length) {
        uploadBackgroundFiles(el.inputAddVideo.files);
      }
    });
  }

  if (el.mediaDropzone) {
    ['dragenter', 'dragover'].forEach((evName) => {
      el.mediaDropzone.addEventListener(evName, (ev) => {
        ev.preventDefault();
        el.mediaDropzone.classList.add('is-dragover');
      });
    });
    ['dragleave', 'drop'].forEach((evName) => {
      el.mediaDropzone.addEventListener(evName, (ev) => {
        ev.preventDefault();
        el.mediaDropzone.classList.remove('is-dragover');
      });
    });
    el.mediaDropzone.addEventListener('drop', (ev) => {
      const dropped = ev.dataTransfer?.files;
      if (dropped?.length) uploadBackgroundFiles(dropped);
    });
  }

  el.btnRefreshMedia.addEventListener('click', async () => {
    try {
      const res = await fetch('/api/backgrounds?refresh=1');
      const data = await res.json();
      if (currentState) {
        currentState.backgrounds = data.backgrounds || [];
        currentState.backgroundItems = data.backgroundItems || [];
        renderState(currentState);
      }
      showToast(`${(data.backgroundItems || []).length} fundo(s) encontrado(s)!`);
    } catch {
      showToast('Erro ao atualizar lista de vídeos.', 'error');
    }
  });

  el.toggleSimulator.addEventListener('change', async () => {
    try {
      const res = await postJson('/api/simulator/mode', { enabled: el.toggleSimulator.checked });
      if (res?.state) renderState(res.state);
    } catch (err) {
      showToast(err?.message || 'Erro ao alternar Simulador', 'error');
    }
  });

  el.btnSimPrev.addEventListener('click', () => {
    const nextIdx = currentSimIdx <= 0 ? SIMULATOR_SLIDES.length - 1 : currentSimIdx - 1;
    triggerSimSlide(nextIdx);
  });

  el.btnSimNext.addEventListener('click', () => {
    const nextIdx = currentSimIdx < 0 || currentSimIdx >= SIMULATOR_SLIDES.length - 1 ? 0 : currentSimIdx + 1;
    triggerSimSlide(nextIdx);
  });

  el.btnSimHide.addEventListener('click', async () => {
    try {
      if (currentState?.simulatorMode) {
        currentSimIdx = -1;
        highlightSimItem();
        const res = await postJson('/api/simulator/slide', { text: '', visible: false });
        if (res?.state) renderState(res.state);
      } else {
        const nextMode = currentState?.projectionMode === 'clear-text' ? 'live' : 'clear-text';
        const res = await postJson('/api/projection-mode', { mode: nextMode });
        if (res?.state) renderState(res.state);
      }
    } catch (err) {
      showToast(err?.message || 'Erro ao ocultar texto', 'error');
    }
  });

  if (el.customSimType && el.customSimRef) {
    el.customSimType.addEventListener('change', () => {
      el.customSimRef.hidden = el.customSimType.value !== 'bible';
    });
  }

  const sendQuickProjection = async () => {
    const text = el.customSimText.value;
    if (!text.trim()) return;
    if (!currentState?.simulatorMode && currentState?.connectionStatus?.state === 'connected') {
      const ok = await openConfirmDialog({
        title: 'Pausar Holyrics para Projeção Rápida?',
        message: 'O Holyrics está conectado ao vivo. Projetar texto manual ativará o Modo Simulador temporariamente até você desativá-lo.',
        confirmLabel: 'Projetar Agora'
      });
      if (!ok) return;
    }
    currentSimIdx = -1;
    highlightSimItem();
    const isBible = el.customSimType?.value === 'bible';
    const ref = el.customSimRef?.value.trim() || '';
    try {
      const res = await postJson('/api/simulator/slide', {
        text,
        title: isBible ? (ref || 'Bíblia') : 'Texto Personalizado',
        itemType: isBible ? 'bible' : 'song',
        visible: true,
        preset: isBible ? 'clean-editorial' : null
      });
      if (res?.state) renderState(res.state);
    } catch (err) {
      showToast(err?.message || 'Erro ao projetar texto', 'error');
    }
  };

  el.btnSimSendCustom.addEventListener('click', sendQuickProjection);
  el.customSimText?.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
      e.preventDefault();
      sendQuickProjection();
    }
  });

  if (el.btnResetOverrides) {
    el.btnResetOverrides.addEventListener('click', async () => {
      try {
        const res = await postJson('/api/overrides/reset', {});
        if (res?.state) {
          renderState(res.state);
          pushStateToPreviewIframe(res.state, { forceRemount: true });
        }
        showToast('Padrões do Tema restaurados!');
      } catch (err) {
        showToast(err?.message || 'Erro ao restaurar Tema', 'error');
      }
    });
  }

  window.addEventListener('keydown', (e) => {
    // Global Ctrl+K Command Palette & Undo/Redo
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
      e.preventDefault();
      openCommandPalette();
      return;
    }

    const tag = (e.target?.tagName || '').toLowerCase();
    const isEditable = tag === 'input' || tag === 'textarea' || tag === 'select' || Boolean(e.target?.isContentEditable);

    if (e.key === 'Escape') {
      const cmdBackdrop = document.getElementById('cmd-palette-backdrop');
      if (cmdBackdrop && !cmdBackdrop.hidden) {
        cmdBackdrop.hidden = true;
        return;
      }
      if (el.profileEditor && !el.profileEditor.hidden) {
        el.profileEditor.hidden = true;
        return;
      }
    }

    if (isEditable) return;

    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !e.shiftKey) {
      e.preventDefault();
      performUndo();
      return;
    }
    if ((e.ctrlKey || e.metaKey) && (e.key.toLowerCase() === 'y' || (e.shiftKey && e.key.toLowerCase() === 'z'))) {
      e.preventDefault();
      performRedo();
      return;
    }

    // Live cabin shortcuts
    if (!e.ctrlKey && !e.altKey && !e.metaKey) {
      const k = e.key.toLowerCase();
      if (k === 'b') {
        e.preventDefault();
        el.btnBlackout?.click();
        return;
      }
      if (k === 'r') {
        e.preventDefault();
        replayCurrentAnimation();
        return;
      }
      if (k === 'h') {
        e.preventDefault();
        el.btnSimHide?.click();
        return;
      }
      if (e.key >= '1' && e.key <= '6') {
        const tab = TAB_KEYS[Number(e.key) - 1];
        if (tab) setActiveTab(tab);
        return;
      }
      if (e.key === '?') {
        setActiveTab('docs');
        return;
      }
    }

    if (!currentState?.simulatorMode) return;
    if (e.key === 'ArrowRight') {
      el.btnSimNext.click();
    } else if (e.key === 'ArrowLeft') {
      el.btnSimPrev.click();
    }
  });

  const sendScrimLive = createLiveThrottle((val) => {
    applyConfigPatch({ display: { scrimOpacity: val / 100 } }, { skipUndo: true });
  }, 55);
  el.rangeScrim.addEventListener('input', () => {
    const val = Number(el.rangeScrim.value);
    el.scrimVal.textContent = `${val}%`;
    sendScrimLive(val);
  });
  el.rangeScrim.addEventListener('change', () => {
    sendScrimLive.cancel();
    applyConfigPatch({ display: { scrimOpacity: Number(el.rangeScrim.value) / 100 } });
  });

  if (el.rangeVideoSpeed && el.videoSpeedVal) {
    const sendVideoSpeedLive = createLiveThrottle((rate) => {
      applyConfigPatch({ display: { videoPlaybackRate: rate } }, { skipUndo: true });
    }, 55);
    el.rangeVideoSpeed.addEventListener('input', () => {
      const rate = Number(el.rangeVideoSpeed.value);
      el.videoSpeedVal.textContent = `${rate.toFixed(2)}x`;
      sendVideoSpeedLive(rate);
    });
    el.rangeVideoSpeed.addEventListener('change', () => {
      sendVideoSpeedLive.cancel();
      const rate = Number(el.rangeVideoSpeed.value);
      el.videoSpeedVal.textContent = `${rate.toFixed(2)}x`;
      applyConfigPatch({ display: { videoPlaybackRate: rate } });
    });
  }

  el.accentSwatches.querySelectorAll('.swatch').forEach((s) => {
    s.addEventListener('click', () => {
      applyConfigPatch({ display: { accentColor: s.dataset.color } });
    });
  });
  const sendColorLive = createLiveThrottle((color) => {
    applyConfigPatch({ display: { accentColor: color } }, { skipUndo: true });
  }, 55);
  el.inputAccentCustom.addEventListener('input', () => {
    sendColorLive(el.inputAccentCustom.value);
  });
  el.inputAccentCustom.addEventListener('change', () => {
    sendColorLive.cancel();
    applyConfigPatch({ display: { accentColor: el.inputAccentCustom.value } });
  });

  el.selectSpeed.addEventListener('change', () => {
    applyConfigPatch({ display: { animationSpeed: el.selectSpeed.value } }, { replay: true });
  });

  el.selectContentFilter.addEventListener('change', () => {
    applyConfigPatch({ display: { contentFilter: el.selectContentFilter.value } });
  });

  el.selectTextCase.addEventListener('change', () => {
    applyConfigPatch({ display: { textCase: el.selectTextCase.value } });
  });

  el.selectTextEffect.addEventListener('change', () => {
    applyConfigPatch({ display: { textEffect: el.selectTextEffect.value } });
  });

  el.selectVerticalAlign?.addEventListener('change', () => {
    applyConfigPatch({ display: { verticalAlign: el.selectVerticalAlign.value } });
  });

  el.selectImageFit?.addEventListener('change', () => {
    applyConfigPatch({ display: { imageFitMode: el.selectImageFit.value } });
  });

  el.checkPerfMode?.addEventListener('change', () => {
    applyConfigPatch({ display: { performanceMode: Boolean(el.checkPerfMode.checked) } });
  });

  const sendFontScaleLive = createLiveThrottle((scaleVal) => {
    applyConfigPatch({ display: { fontScale: scaleVal } }, { skipUndo: true });
  }, 55);
  el.rangeFontScale.addEventListener('input', () => {
    const scaleVal = Number(el.rangeFontScale.value);
    el.fontScaleVal.textContent = `${scaleVal}%`;
    sendFontScaleLive(scaleVal);
  });
  el.rangeFontScale.addEventListener('change', () => {
    sendFontScaleLive.cancel();
    applyConfigPatch({ display: { fontScale: Number(el.rangeFontScale.value) } });
  });

  if (el.btnQuickDisconnect) {
    el.btnQuickDisconnect.addEventListener('click', async () => {
      try {
        const res = await postJson('/api/holyrics/disconnect', {});
        if (res?.state) renderState(res.state);
        if (el.testResult) el.testResult.hidden = true;
        showToast('Desconectado do Holyrics.');
      } catch (err) {
        showToast(err?.message || 'Erro ao desconectar.', 'error');
      }
    });
  }

  if (el.holyricsForm) {
    el.holyricsForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      await runQuickConnect();
    });
  }

  if (el.btnTestHolyrics) {
    el.btnTestHolyrics.addEventListener('click', async () => {
      const pluginUrl = el.inputPluginUrl ? el.inputPluginUrl.value.trim() : '';
      el.btnTestHolyrics.disabled = true;
      if (el.testResult) {
        el.testResult.hidden = false;
        el.testResult.className = 'diagnostic-box';
        el.testResult.textContent = 'Testando conexão com o Plugin Holyrics...';
      }
      try {
        const res = await postJson('/api/holyrics/test', { holyrics: { pluginUrl } });
        if (el.testResult) {
          el.testResult.className = `diagnostic-box ${res.ok ? 'is-ok' : 'is-error'}`;
          el.testResult.textContent = res.message || (res.ok ? 'Conectado!' : 'Falha na conexão.');
        }
      } catch (err) {
        if (el.testResult) {
          el.testResult.className = 'diagnostic-box is-error';
          el.testResult.textContent = err?.message || 'Erro ao testar conexão com o servidor local.';
        }
      } finally {
        el.btnTestHolyrics.disabled = false;
      }
    });
  }
}

function resetSseWatchdog() {
  clearTimeout(sseWatchdog);
  sseWatchdog = setTimeout(() => {
    if (activeSse) {
      try { activeSse.close(); } catch { /* ignore */ }
      activeSse = null;
    }
    clearTimeout(sseReconnect);
    sseReconnect = setTimeout(connectSse, 1500);
  }, 35000);
}

function connectSse() {
  clearTimeout(sseReconnect);
  if (activeSse) {
    try { activeSse.close(); } catch { /* ignore */ }
  }
  const role = window.innerWidth <= 980 ? 'mobile' : 'control';
  const es = new EventSource(`/api/events?role=${role}`);
  activeSse = es;
  resetSseWatchdog();

  es.addEventListener('ping', resetSseWatchdog);
  for (const eventName of ['state', 'slide', 'config', 'status']) {
    es.addEventListener(eventName, (ev) => {
      resetSseWatchdog();
      try {
        renderState(JSON.parse(ev.data));
      } catch {
        // ignore
      }
    });
  }
  es.onerror = () => {
    el.statusPill.className = 'status-pill is-error';
    el.statusText.textContent = 'Desconectado do servidor local — tentando reconectar...';
    if (el.sbObsLocal) {
      el.sbObsLocal.textContent = 'OFFLINE';
      el.sbObsLocal.className = 'sb-warn';
    }
    if (es.readyState === EventSource.CLOSED) {
      sseReconnect = setTimeout(connectSse, 2000);
    }
  };
}

function setupPreviewScaler() {
  if (!el.previewFrameWrap || typeof ResizeObserver !== 'function') return;
  const updateScale = () => {
    const w = el.previewFrameWrap.clientWidth || 294;
    const scale = Math.max(0.08, w / 1920);
    el.previewFrameWrap.style.setProperty('--preview-scale', String(Number(scale.toFixed(5))));
  };
  const ro = new ResizeObserver(updateScale);
  ro.observe(el.previewFrameWrap);
  updateScale();
  el.stagePreview?.addEventListener('load', () => {
    if (currentState) pushStateToPreviewIframe(currentState, { forceRemount: true });
    if (safeGuideEnabled) {
      el.stagePreview?.contentWindow?.postMessage({ type: 'kinetic-safe-guide', enabled: true }, window.location.origin);
    }
  });
}

window.addEventListener('pagehide', () => {
  clearTimeout(sseWatchdog);
  clearTimeout(sseReconnect);
  if (activeSse) try { activeSse.close(); } catch { /* ignore */ }
});

async function measureInitialLatency() {
  try {
    const t0 = performance.now();
    await fetch('/api/backgrounds', { cache: 'no-store' });
    updateLatencyDisplay(performance.now() - t0);
  } catch {
    // ignore
  }
}

const PE_SAMPLE_SLIDES = [
  ['Poderoso', 'Deus'],
  ['Santo é', 'o Senhor'],
  ['Com a chama', 'acesa'],
  ['Tua graça', 'me basta']
];

const PE_PRESET_SAMPLES = Object.fromEntries(
  PRESETS.filter(p => p.id !== 'auto').map(p => [p.id, { sample: p.sample, cls: p.miniClass }])
);

const PE_TRANSITION_ICONS = {
  'preset': '✦',
  'fade-blur': '◎',
  'zoom-punch': '⊕',
  'slide-up': '↑',
  'slide-side': '→',
  'glitch-cut': '⚡',
  'flip-3d': '↻',
  'word-blur': '◌',
  'drift-editorial': '⇢',
  'zoom-dissolve': '◈',
  'curtain-wipe': '⇔',
  'iris-sweep': '◉',
  'jovem-rise': '↗',
  'cromo-scan': '▤',
  'liquid-zoom': '◉',
  'carimbo-slam': '■',
  'shutter-flash': '⧗'
};

const SPEED_LABELS = { slow: 'Suave', normal: 'Normal', intense: 'Intenso' };
const SPEED_DURATIONS = { slow: '860ms', normal: '520ms', intense: '310ms' };

let pePreviewSlideIdx = 0;

function syncProfileColorSwatches(color) {
  if (!el.peColorSwatches) return;
  const target = String(color || '').toUpperCase();
  el.peColorSwatches.querySelectorAll('.pe-swatch').forEach((s) => {
    s.classList.toggle('is-active', s.dataset.color.toUpperCase() === target);
  });
}

function resolveBgTokenMeta(bgToken, mediaItems) {
  const token = String(bgToken || 'eclipse-dark');
  if (token.startsWith('custom-media:')) {
    const file = token.slice('custom-media:'.length);
    const found = (mediaItems || []).find((m) => m.file === file);
    const isLight = found ? Boolean(found.isLight) : /papel|paper|light|claro/i.test(file);
    const base = file.replace(/\.[^.]+$/, '');
    const thumbUrl = found?.thumbUrl || (/(\.mp4|\.webm)$/i.test(file)
      ? `/backgrounds/thumbs/${encodeURIComponent(`${base}.jpg`)}`
      : `/backgrounds/${encodeURIComponent(file)}`);
    return {
      token,
      label: found?.label || base.replace(/[-_]+/g, ' '),
      thumbUrl,
      cssClass: '',
      isLight
    };
  }
  if (token === 'paper-light') {
    return { token, label: 'Papel Claro CSS', thumbUrl: '', cssClass: 'bg-preview-paper-light', isLight: true };
  }
  if (token === 'transparent') {
    return { token, label: 'Transparente OBS', thumbUrl: '', cssClass: 'bg-preview-transparent', isLight: false };
  }
  return { token: 'eclipse-dark', label: 'Eclipse CSS', thumbUrl: '', cssClass: 'bg-preview-eclipse-dark', isLight: false };
}

function readCheckedValues(container) {
  if (!container) return [];
  return [...container.querySelectorAll('input[type="checkbox"]:checked')].map((i) => i.value);
}

function updateProfileEditorPreview(overrides = {}) {
  if (!el.peLivePreview || !el.pePreviewBg || !el.pePreviewLines) return;

  const mediaItems = currentState?.backgroundItems || [];
  const bgs = readCheckedValues(el.peBackgrounds);
  const presets = readCheckedValues(el.pePresets);
  const letters = readCheckedValues(el.peLetters);
  const transitions = readCheckedValues(el.peTransitions);

  const pickFrom = (arr, fallback) => (arr.length > 0 ? arr[pePreviewSlideIdx % arr.length] : fallback);
  const activeBgToken = overrides.bg || pickFrom(bgs, 'eclipse-dark');
  const activePreset = overrides.preset || pickFrom(presets, 'wide-minimal');
  const activeLetter = overrides.letter || pickFrom(letters, 'preset');
  const activeTransition = overrides.transition || pickFrom(transitions, 'fade-blur');

  const accentColor = el.peColor?.value || '#E5192D';
  const speed = el.peSpeed?.value || 'normal';
  const textCase = el.peCase?.value || 'uppercase';
  const textEffect = el.peEffect?.value || 'shadow';
  const fontScale = (Number(el.peFontScale?.value) || 100) / 100;
  const scrimOpacity = el.peScrim ? Number(el.peScrim.value) / 100 : 0.35;
  const bgMeta = resolveBgTokenMeta(activeBgToken, mediaItems);

  // Stage CSS custom properties & classes
  el.peLivePreview.style.setProperty('--pe-accent', accentColor);
  el.peLivePreview.style.setProperty('--pe-scale', String(fontScale));
  el.peLivePreview.style.setProperty('--pe-dur', SPEED_DURATIONS[speed] || '520ms');

  el.peLivePreview.className = [
    'pe-live-stage',
    bgMeta.isLight ? 'is-light' : '',
    `pe-case-${textCase}`,
    `pe-effect-${textEffect}`,
    `pe-preset-${activePreset}`,
    activeLetter && activeLetter !== 'preset' ? `pe-letter-${activeLetter}` : ''
  ].filter(Boolean).join(' ');

  // Background layer
  el.pePreviewBg.className = `pe-preview-bg ${bgMeta.cssClass || ''}`.trim();
  el.pePreviewBg.replaceChildren();
  if (bgMeta.thumbUrl) {
    const img = document.createElement('img');
    img.src = bgMeta.thumbUrl;
    img.alt = bgMeta.label;
    el.pePreviewBg.appendChild(img);
  }

  // Scrim layer
  if (el.pePreviewScrim) {
    el.pePreviewScrim.style.opacity = bgMeta.token === 'transparent' ? '0' : String(bgMeta.isLight ? scrimOpacity * 0.35 : scrimOpacity);
  }

  // Sample lyric lines
  const lines = PE_SAMPLE_SLIDES[pePreviewSlideIdx % PE_SAMPLE_SLIDES.length];
  el.pePreviewLines.replaceChildren();
  lines.forEach((txt, idx) => {
    const span = document.createElement('span');
    span.className = `pe-line${idx === lines.length - 1 ? ' is-accent' : ''}`;
    span.textContent = txt;
    el.pePreviewLines.appendChild(span);
  });

  // Replay transition animation when requested
  if (overrides.replayTransition) {
    el.pePreviewLines.className = 'pe-preview-lines';
    void el.pePreviewLines.offsetWidth;
    el.pePreviewLines.className = `pe-preview-lines pe-anim-${activeTransition}`;
  }

  // Preview title & slide counter
  if (el.pePreviewTitle) {
    const nm = el.peName?.value.trim();
    el.pePreviewTitle.textContent = nm ? `Prévia: ${nm}` : 'Prévia em Tempo Real';
  }
  if (el.pePreviewCounter) {
    el.pePreviewCounter.textContent = `Slide ${(pePreviewSlideIdx % PE_SAMPLE_SLIDES.length) + 1}/${PE_SAMPLE_SLIDES.length}`;
  }

  // HUD chips showing exact active previewed properties
  if (el.pePreviewHud) {
    const presetMeta = PRESETS.find((p) => p.id === activePreset);
    const letterMeta = LETTER_STYLES.find((l) => l.id === activeLetter);
    const trMeta = TRANSITIONS.find((t) => t.id === activeTransition);
    const hudItems = [
      ['Fundo', bgMeta.label],
      ['Layout', presetMeta ? presetMeta.label : activePreset],
      ['Letra', letterMeta ? letterMeta.label : activeLetter],
      ['Transição', trMeta ? trMeta.label : activeTransition]
    ];

    el.pePreviewHud.replaceChildren();
    hudItems.forEach(([k, v]) => {
      const chip = document.createElement('span');
      chip.className = 'pe-hud-chip';
      const strong = document.createElement('strong');
      strong.textContent = `${k}: `;
      chip.appendChild(strong);
      chip.appendChild(document.createTextNode(v));
      el.pePreviewHud.appendChild(chip);
    });
  }

  // Live combinations summary
  if (el.peComboSummary) {
    el.peComboSummary.textContent =
      `Ativos nesta predefinição: ${bgs.length} fundo(s) • ${presets.length} layout(s) • ${letters.length} letra(s) • ${transitions.length} transição(ões). Clique em "Simular Próximo Slide" para ver a rotação ao vivo.`;
  }
}

function buildVisualCards(container, options, selectedValues, { kind, onHover, onSelect }) {
  container.replaceChildren();
  const sel = new Set(selectedValues || []);
  options.forEach((opt) => {
    const isChecked = sel.has(opt.value);
    const label = document.createElement('label');
    label.className = `pe-visual-card${isChecked ? ' is-checked' : ''}`;

    const input = document.createElement('input');
    input.type = 'checkbox';
    input.value = opt.value;
    input.checked = isChecked;

    const check = document.createElement('span');
    check.className = 'pe-card-check';
    check.textContent = '✓';

    label.appendChild(input);
    label.appendChild(check);

    if (kind === 'media') {
      const thumb = document.createElement('div');
      thumb.className = `pe-card-thumb ${opt.cssClass || ''}`.trim();
      if (opt.thumbUrl) {
        const img = document.createElement('img');
        img.src = opt.thumbUrl;
        img.alt = opt.label;
        img.loading = 'lazy';
        thumb.appendChild(img);
      } else {
        const lbl = document.createElement('span');
        lbl.className = 'bg-thumb-label';
        lbl.textContent = opt.previewText || opt.label;
        thumb.appendChild(lbl);
      }
      label.appendChild(thumb);
    } else if (kind === 'preset') {
      const box = document.createElement('div');
      box.className = 'pe-card-preview-box';
      const mini = document.createElement('span');
      mini.className = `pe-preset-mini ${opt.miniClass || ''}`.trim();
      mini.textContent = opt.sample || 'LYRIC';
      box.appendChild(mini);
      label.appendChild(box);
    } else if (kind === 'letter') {
      const box = document.createElement('div');
      box.className = 'pe-card-preview-box';
      const sample = document.createElement('span');
      sample.className = `letter-sample ${opt.sampleClass || ''}`.trim();
      sample.textContent = opt.sample || 'Aa';
      box.appendChild(sample);
      label.appendChild(box);
    } else if (kind === 'transition') {
      const box = document.createElement('div');
      box.className = 'pe-card-preview-box';
      const badge = document.createElement('span');
      badge.className = 'pe-tr-badge';
      badge.textContent = opt.icon || '✦';
      box.appendChild(badge);
      label.appendChild(box);
    }

    const meta = document.createElement('div');
    meta.className = 'pe-card-meta';
    const title = document.createElement('div');
    title.className = 'pe-card-label';
    title.textContent = opt.label;
    meta.appendChild(title);
    if (opt.sub) {
      const sub = document.createElement('div');
      sub.className = 'pe-card-sub';
      sub.textContent = opt.sub;
      meta.appendChild(sub);
    }
    label.appendChild(meta);

    input.addEventListener('change', () => {
      label.classList.toggle('is-checked', input.checked);
      if (onSelect) onSelect(opt.value, input.checked);
    });

    label.addEventListener('mouseenter', () => {
      if (onHover) onHover(opt.value);
    });
    label.addEventListener('mouseleave', () => {
      updateProfileEditorPreview();
    });

    container.appendChild(label);
  });
}

function openProfileEditor(profile) {
  if (!el.profileEditor) return;
  const isEdit = Boolean(profile);
  const canDelete = isEdit && Boolean(profile.id);
  pePreviewSlideIdx = 0;

  el.profileEditorTitle.textContent = isEdit ? `Editar Tema: ${profile.name}` : 'Criar Novo Tema';
  if (el.btnDeleteProfileEditor) {
    el.btnDeleteProfileEditor.hidden = !canDelete;
  }
  el.peId.value = isEdit ? profile.id : '';
  el.peName.value = isEdit ? profile.name : '';
  el.peDesc.value = isEdit ? (profile.description || '') : '';
  const color = isEdit ? (profile.accentColor || '#E5192D') : '#E5192D';
  el.peColor.value = color;
  syncProfileColorSwatches(color);

  el.peSpeed.value = isEdit ? (profile.animationSpeed || 'normal') : 'normal';
  el.peCase.value = isEdit ? (profile.textCase || 'uppercase') : 'uppercase';
  el.peEffect.value = isEdit ? (profile.textEffect || 'shadow') : 'shadow';
  el.peBgEvery.value = String(isEdit ? (profile.varyBgEveryNSlides ?? 0) : 3);

  const fontScale = isEdit ? (profile.fontScale || 100) : 100;
  el.peFontScale.value = String(fontScale);
  if (el.peFontScaleVal) el.peFontScaleVal.textContent = `${fontScale}%`;

  const scrimPct = Math.round((isEdit && profile.scrimOpacity !== undefined ? profile.scrimOpacity : 0.35) * 100);
  if (el.peScrim) el.peScrim.value = String(scrimPct);
  if (el.peScrimVal) el.peScrimVal.textContent = `${scrimPct}%`;

  el.peVarySlide.checked = isEdit ? profile.varyOnSlide !== false : true;
  el.peVarySong.checked = isEdit ? profile.varyBgOnSong !== false : true;

  const mediaOpts = (currentState?.backgroundItems || []).map((item) => ({
    value: `custom-media:${item.file}`,
    label: item.label,
    sub: item.kind === 'video' ? 'Vídeo Loop' : 'Imagem',
    thumbUrl: item.thumbUrl
  }));
  const staticBgOpts = [
    { value: 'eclipse-dark', label: 'Eclipse CSS', sub: 'Animado 60fps', cssClass: 'bg-preview-eclipse-dark', previewText: 'ECLIPSE' },
    { value: 'paper-light', label: 'Papel Claro', sub: 'Editorial claro', cssClass: 'bg-preview-paper-light', previewText: 'CLARO' },
    { value: 'transparent', label: 'Transparente', sub: 'Alpha OBS', cssClass: 'bg-preview-transparent', previewText: 'OBS' }
  ];

  buildVisualCards(
    el.peBackgrounds,
    [...mediaOpts, ...staticBgOpts],
    isEdit ? profile.backgrounds : ['custom-media:aurora-adoracao.mp4', 'custom-media:particulas-ouro.mp4'],
    {
      kind: 'media',
      onHover: (val) => updateProfileEditorPreview({ bg: val }),
      onSelect: (val, checked) => updateProfileEditorPreview(checked ? { bg: val } : {})
    }
  );

  buildVisualCards(
    el.pePresets,
    PRESETS.filter((p) => p.id !== 'auto').map((p) => ({
      value: p.id,
      label: p.label,
      sample: PE_PRESET_SAMPLES[p.id]?.sample || 'LYRIC',
      miniClass: PE_PRESET_SAMPLES[p.id]?.cls || ''
    })),
    isEdit ? profile.presets : ['wide-minimal', 'mixed-editorial', 'brush-impact'],
    {
      kind: 'preset',
      onHover: (val) => updateProfileEditorPreview({ preset: val }),
      onSelect: (val, checked) => updateProfileEditorPreview(checked ? { preset: val, replayTransition: true } : {})
    }
  );

  buildVisualCards(
    el.peLetters,
    LETTER_STYLES.map((l) => ({
      value: l.id,
      label: l.label,
      sample: l.sample,
      sampleClass: l.sampleClass
    })),
    isEdit ? profile.letterStyles : ['editorial-serif', 'clean-modern'],
    {
      kind: 'letter',
      onHover: (val) => updateProfileEditorPreview({ letter: val }),
      onSelect: (val, checked) => updateProfileEditorPreview(checked ? { letter: val } : {})
    }
  );

  buildVisualCards(
    el.peTransitions,
    TRANSITIONS.map((t) => ({
      value: t.id,
      label: t.label,
      sub: t.desc,
      icon: PE_TRANSITION_ICONS[t.id] || '✦'
    })),
    isEdit ? profile.transitions : ['fade-blur', 'slide-up'],
    {
      kind: 'transition',
      onHover: (val) => updateProfileEditorPreview({ transition: val, replayTransition: true }),
      onSelect: (val, checked) => updateProfileEditorPreview(checked ? { transition: val, replayTransition: true } : {})
    }
  );

  el.profileEditor.hidden = false;
  updateProfileEditorPreview({ replayTransition: true });
  el.profileEditor.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}

function buildProfileStagePreview(prof, isActive, mediaItems) {
  const stage = document.createElement('div');
  const firstBg = prof ? prof.backgrounds?.[0] : null;
  const bgMeta = prof ? resolveBgTokenMeta(firstBg, mediaItems) : null;

  stage.className = [
    'profile-visual-stage',
    !prof ? 'is-manual' : '',
    bgMeta?.cssClass || '',
    bgMeta?.isLight ? 'is-light' : ''
  ].filter(Boolean).join(' ');

  if (bgMeta?.thumbUrl) {
    const img = document.createElement('img');
    img.src = bgMeta.thumbUrl;
    img.alt = prof.name;
    img.loading = 'lazy';
    stage.appendChild(img);
  }

  const scrim = document.createElement('div');
  scrim.className = 'pvs-scrim';
  stage.appendChild(scrim);

  // Floating top badges
  const topBadges = document.createElement('div');
  topBadges.className = 'pvs-top-badges';
  const dot = document.createElement('span');
  dot.className = 'pvs-accent-dot';
  const tag = document.createElement('span');
  tag.className = 'profile-status-tag';
  tag.textContent = isActive ? 'ATIVO' : (!prof ? 'LIVRE' : (prof.builtin ? 'PADRÃO' : 'CUSTOM'));
  topBadges.appendChild(dot);
  topBadges.appendChild(tag);
  stage.appendChild(topBadges);

  // Miniature styled lyric sample
  const sample = document.createElement('div');
  const firstLetter = prof?.letterStyles?.[0] || 'clean-modern';
  const firstPreset = prof?.presets?.[0] || 'wide-minimal';
  const letterMeta = LETTER_STYLES.find((l) => l.id === firstLetter);
  const isRibbon = firstPreset === 'ribbon-red' || firstPreset === 'ribbon-contrast';
  sample.className = `pvs-sample ${letterMeta?.sampleClass || 'sample-clean-modern'}${isRibbon ? ' is-ribbon' : ''}`;

  if (!prof) {
    sample.textContent = 'CONTROLE MANUAL';
  } else {
    const line1 = document.createElement('div');
    line1.textContent = prof.id === 'animada' ? 'COM A CHAMA' : (prof.id === 'calma' ? 'TUA GRAÇA' : 'PODEROSO');
    const line2 = document.createElement('div');
    line2.className = isRibbon ? '' : 'pvs-accent';
    line2.textContent = prof.id === 'animada' ? 'ACESA!' : (prof.id === 'calma' ? 'ME BASTA' : 'DEUS');
    sample.appendChild(line1);
    sample.appendChild(line2);
  }
  stage.appendChild(sample);

  // Floating bottom mini chips
  const bottomStrip = document.createElement('div');
  bottomStrip.className = 'pvs-bottom-strip';
  const leftChip = document.createElement('span');
  leftChip.className = 'pvs-mini-chip';
  leftChip.textContent = prof
    ? `${prof.backgrounds.length} fundo(s) • ${prof.presets.length} layout(s)`
    : 'Abas individuais';
  const rightChip = document.createElement('span');
  rightChip.className = 'pvs-mini-chip';
  rightChip.textContent = prof ? (SPEED_LABELS[prof.animationSpeed] || 'Normal') : 'Livre';
  bottomStrip.appendChild(leftChip);
  bottomStrip.appendChild(rightChip);
  stage.appendChild(bottomStrip);

  return stage;
}

async function confirmAndDeleteProfile(prof) {
  if (!prof?.id) return false;
  const ok = await openConfirmDialog({
    title: 'Excluir Tema',
    message: `Deseja excluir o Tema "${prof.name}"? Os vínculos de músicas para ele também serão removidos.`,
    confirmLabel: 'Excluir',
    danger: true
  });
  if (!ok) return false;
  try {
    const res = await postJson('/api/profiles/delete', { profileId: prof.id });
    if (res?.deleted === false) {
      showToast(`Não foi possível excluir o Tema "${prof.name}".`, 'error');
      return false;
    }
    if (el.profileEditor && !el.profileEditor.hidden && el.peId?.value === prof.id) {
      el.profileEditor.hidden = true;
    }
    if (res?.state) renderState(res.state);
    showToast(`Tema "${prof.name}" excluído.`);
    return true;
  } catch (err) {
    showToast(err?.message || 'Erro ao excluir Tema', 'error');
    return false;
  }
}

function renderProfilesSection(profiles, activeProfileId, songProfiles, liveSlide, mediaItems, deletedBuiltinProfiles = []) {
  if (!el.profilesGrid) return;
  if (el.btnRestoreBuiltinProfiles) {
    const deletedCount = Array.isArray(deletedBuiltinProfiles) ? deletedBuiltinProfiles.length : 0;
    el.btnRestoreBuiltinProfiles.hidden = deletedCount === 0;
    if (deletedCount > 0) {
      el.btnRestoreBuiltinProfiles.textContent = `Restaurar Padrões (${deletedCount})`;
    }
  }
  const liveTitle = liveSlide?.title && !liveSlide.title.startsWith('Simulador') ? liveSlide.title : '';
  if (el.btnFillCurrentSong) {
    el.btnFillCurrentSong.hidden = !liveTitle;
    if (liveTitle) {
      el.btnFillCurrentSong.textContent = `Usar música atual: "${liveTitle}"`;
    }
  }

  const nextSig = JSON.stringify({
    activeProfileId,
    profiles: profiles.map(p => `${p.id}:${p.name}:${p.accentColor}:${(p.backgrounds || []).join(',')}:${p.letterStyles.length}:${p.transitions.length}`),
    songProfiles,
    thumbs: (mediaItems || []).map(m => `${m.file}:${m.thumbUrl || ''}`)
  });
  if (nextSig === lastProfilesSig) return;
  lastProfilesSig = nextSig;

  const savedScrollLeft = el.profilesGrid.scrollLeft;
  el.profilesGrid.replaceChildren();

  // 1. Manual Mode Card
  const manualCard = document.createElement('div');
  manualCard.className = `profile-card${!activeProfileId ? ' is-active' : ''}`;
  manualCard.style.setProperty('--profile-accent', '#64748b');

  const activateManual = async () => {
    const res = await postJson('/api/profiles/activate', { profileId: '' });
    if (res?.state) renderState(res.state);
    showToast('Modo Manual ativado (usando controles individuais).');
  };

  const mStage = buildProfileStagePreview(null, !activeProfileId, mediaItems);
  mStage.addEventListener('click', activateManual);

  const mBody = document.createElement('div');
  mBody.className = 'profile-card-body';
  mBody.addEventListener('click', activateManual);

  const mName = document.createElement('div');
  mName.className = 'profile-card-name';
  mName.textContent = 'Modo Manual';
  const mDesc = document.createElement('div');
  mDesc.className = 'profile-card-desc';
  mDesc.textContent = 'Usa diretamente as escolhas individuais das abas Fundos, Letras e Transições (vínculos por música continuam ativos).';
  mBody.appendChild(mName);
  mBody.appendChild(mDesc);

  const mActions = document.createElement('div');
  mActions.className = 'profile-card-actions is-single';
  const mBtn = document.createElement('button');
  mBtn.type = 'button';
  mBtn.className = !activeProfileId ? 'btn btn-xs btn-secondary' : 'btn btn-xs btn-primary';
  mBtn.textContent = !activeProfileId ? 'Ativo' : 'Usar Manual';
  mBtn.addEventListener('click', activateManual);
  mActions.appendChild(mBtn);

  manualCard.appendChild(mStage);
  manualCard.appendChild(mBody);
  manualCard.appendChild(mActions);
  el.profilesGrid.appendChild(manualCard);

  // 2. Profile Cards
  profiles.forEach((prof) => {
    const isActive = activeProfileId === prof.id;
    const card = document.createElement('div');
    card.className = `profile-card${isActive ? ' is-active' : ''}`;
    card.style.setProperty('--profile-accent', prof.accentColor || '#E5192D');

    const activateProfile = async () => {
      try {
        const res = await postJson('/api/profiles/activate', { profileId: prof.id });
        if (res?.state) renderState(res.state);
        showToast(`Tema "${prof.name}" ativado!`);
      } catch (err) {
        showToast(err?.message || 'Erro ao ativar Tema', 'error');
      }
    };

    const stage = buildProfileStagePreview(prof, isActive, mediaItems);
    stage.addEventListener('click', activateProfile);

    const body = document.createElement('div');
    body.className = 'profile-card-body';
    body.addEventListener('click', activateProfile);

    const nameEl = document.createElement('div');
    nameEl.className = 'profile-card-name';
    nameEl.textContent = prof.name;

    const desc = document.createElement('div');
    desc.className = 'profile-card-desc';
    desc.textContent = prof.description || 'Variação automática de vídeos, layouts, letras e transições.';

    const pools = document.createElement('div');
    pools.className = 'profile-pools';
    const pills = [
      `${prof.letterStyles.length} letra(s)`,
      `${prof.transitions.length} trans.`
    ];
    if (prof.varyBgEveryNSlides > 0) {
      pills.push(`troca vídeo: ${prof.varyBgEveryNSlides} slides`);
    }
    pills.forEach((txt) => {
      const sp = document.createElement('span');
      sp.className = 'pool-pill';
      sp.textContent = txt;
      pools.appendChild(sp);
    });

    body.appendChild(nameEl);
    body.appendChild(desc);
    body.appendChild(pools);

    const actions = document.createElement('div');
    actions.className = 'profile-card-actions';

    const btnActivate = document.createElement('button');
    btnActivate.type = 'button';
    btnActivate.className = isActive ? 'btn btn-xs btn-secondary' : 'btn btn-xs btn-primary';
    btnActivate.textContent = isActive ? 'Ativo' : 'Ativar';
    btnActivate.addEventListener('click', activateProfile);

    const btnEdit = document.createElement('button');
    btnEdit.type = 'button';
    btnEdit.className = 'btn btn-xs btn-secondary';
    btnEdit.textContent = 'Personalizar';
    btnEdit.addEventListener('click', () => openProfileEditor(prof));

    const btnDup = document.createElement('button');
    btnDup.type = 'button';
    btnDup.className = 'btn btn-xs btn-ghost';
    btnDup.textContent = 'Duplicar';
    btnDup.addEventListener('click', () => {
      openProfileEditor({ ...prof, id: '', name: `${prof.name} (Cópia)`, builtin: false });
    });

    actions.appendChild(btnActivate);
    actions.appendChild(btnEdit);
    actions.appendChild(btnDup);

    const btnDel = document.createElement('button');
    btnDel.type = 'button';
    btnDel.className = 'btn btn-xs btn-danger-ghost';
    btnDel.textContent = 'Excluir';
    btnDel.title = `Excluir Tema "${prof.name}"`;
    btnDel.setAttribute('aria-label', `Excluir Tema ${prof.name}`);
    btnDel.addEventListener('click', () => confirmAndDeleteProfile(prof));
    actions.appendChild(btnDel);

    card.appendChild(stage);
    card.appendChild(body);
    card.appendChild(actions);
    el.profilesGrid.appendChild(card);
  });

  el.profilesGrid.scrollLeft = savedScrollLeft;

  // 3. Song link dropdown & current song helper
  if (el.selectSongProfile) {
    const prevVal = el.selectSongProfile.value;
    el.selectSongProfile.replaceChildren();
    profiles.forEach((p) => {
      const opt = document.createElement('option');
      opt.value = p.id;
      opt.textContent = p.name;
      el.selectSongProfile.appendChild(opt);
    });
    if (profiles.some((p) => p.id === prevVal)) {
      el.selectSongProfile.value = prevVal;
    }
  }

  if (el.btnFillCurrentSong) {
    const liveTitle = liveSlide?.title && !liveSlide.title.startsWith('Simulador') ? liveSlide.title : '';
    el.btnFillCurrentSong.hidden = !liveTitle;
    if (liveTitle) {
      el.btnFillCurrentSong.textContent = `Usar música atual: "${liveTitle}"`;
    }
  }

  // 4. Saved song links list
  if (el.songLinksList) {
    el.songLinksList.replaceChildren();
    const entries = Object.values(songProfiles || {});
    if (entries.length === 0) {
      const empty = document.createElement('span');
      empty.className = 'muted';
      empty.textContent = 'Nenhuma música vinculada ainda. Digite o nome exato da música (ex.: Poderoso Deus) acima para vincular.';
      el.songLinksList.appendChild(empty);
    } else {
      entries.forEach((entry) => {
        const prof = profiles.find((p) => p.id === entry.profileId);
        const chip = document.createElement('div');
        chip.className = 'song-link-chip';
        chip.style.setProperty('--chip-accent', prof?.accentColor || '#E5192D');

        const dot = document.createElement('span');
        dot.className = 'song-dot';
        const sTitle = document.createElement('span');
        sTitle.textContent = entry.title;
        const arrow = document.createElement('span');
        arrow.className = 'arrow';
        arrow.textContent = '→';
        const pLabel = document.createElement('span');
        pLabel.className = 'prof-label';
        pLabel.textContent = prof ? prof.name : entry.profileId;

        const rmBtn = document.createElement('button');
        rmBtn.type = 'button';
        rmBtn.className = 'song-link-remove';
        rmBtn.title = 'Remover vínculo';
        rmBtn.textContent = '×';
        rmBtn.addEventListener('click', async () => {
          const ok = await openConfirmDialog({
            title: 'Remover Vínculo de Música',
            message: `Remover vínculo automático da música "${entry.title}"?`,
            confirmLabel: 'Remover',
            danger: true
          });
          if (!ok) return;
          try {
            const res = await postJson('/api/profiles/song-link', { title: entry.title, profileId: '' });
            if (res?.state) renderState(res.state);
            showToast(`Vínculo de "${entry.title}" removido.`);
          } catch (err) {
            showToast(err?.message || 'Erro ao remover vínculo', 'error');
          }
        });

        chip.appendChild(dot);
        chip.appendChild(sTitle);
        chip.appendChild(arrow);
        chip.appendChild(pLabel);
        chip.appendChild(rmBtn);
        el.songLinksList.appendChild(chip);
      });
    }
  }
}

renderStaticGrids();
bindEvents();
setupPreviewScaler();
initLiveExtras({
  applyConfigPatch,
  onStateUpdate: (st) => renderState(st),
  setActiveTab
});
initDisplaysModule({
  applyConfigPatch,
  onStateUpdate: (st) => renderState(st)
});

// Check LAN PIN status on initial load
fetch('/api/auth/status').then(r => r.json()).then((auth) => {
  if (auth && auth.lanPinEnabled && !auth.authorized) {
    showPinUnlockModal();
  }
}).catch(() => { });

// Restore last active studio tab if available
try {
  const savedTab = sessionStorage.getItem('hkl-active-tab');
  if (savedTab && TAB_KEYS.includes(savedTab)) {
    setActiveTab(savedTab);
  }
} catch {
  // ignore
}

connectSse();
measureInitialLatency();
startFpsMonitor();
setInterval(updateElapsedDisplay, 1000);
