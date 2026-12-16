// =========================================================================
// Recursos Profissionais do Painel: Mesa Ao Vivo, Retorno de Palco,
// Standby F9, Repertório (Setlist), Avisos Rápidos + QR, Backup, Undo/Redo,
// Command Palette (Ctrl+K) e Segurança PIN LAN
// =========================================================================

import { postJson, uploadBinaryWithProgress } from './api.js';
import { showToast, openConfirmDialog } from './confirm-modal.js';
import { createQrSvgElement } from '/shared/qr-svg.js';
import { openConfiguredScreen, identifyDisplaysNow } from './displays.js';

let liveRenderSig = '';
let setlistSig = '';
let alertsSig = '';
let mobileQrUrlRendered = '';
let undoStack = [];
let redoStack = [];
let latestStateRef = null;
let applyPatchFn = null;
let onStateUpdateFn = null;
let setTabFn = null;

export function initLiveExtras({ applyConfigPatch, onStateUpdate, setActiveTab }) {
  applyPatchFn = applyConfigPatch;
  onStateUpdateFn = onStateUpdate;
  setTabFn = setActiveTab;

  bindLiveSubtabs();
  bindProjectionModeBar();
  bindRetornoControls();
  bindStandbyAndLogoControls();
  bindSetlistControls();
  bindQuickAlertsControls();
  bindBackupControls();
  bindPinSecurityControls();
  bindUndoRedoControls();
  bindCommandPalette();
}

export function pushUndoSnapshot(prevDisplay) {
  if (!prevDisplay || typeof prevDisplay !== 'object') return;
  undoStack.push(structuredClone(prevDisplay));
  if (undoStack.length > 25) undoStack.shift();
  redoStack = [];
  updateUndoButtons();
}

function updateUndoButtons() {
  const btnUndo = document.getElementById('btn-undo-display');
  const btnRedo = document.getElementById('btn-redo-display');
  if (btnUndo) btnUndo.disabled = undoStack.length === 0;
  if (btnRedo) btnRedo.disabled = redoStack.length === 0;
}

export async function performUndo() {
  if (undoStack.length === 0 || !applyPatchFn) return;
  const currentDisp = latestStateRef?.config?.display;
  if (currentDisp) redoStack.push(structuredClone(currentDisp));
  const prev = undoStack.pop();
  updateUndoButtons();
  try {
    await applyPatchFn({ display: prev }, { skipUndo: true });
    showToast('Ajuste visual desfeito');
  } catch (err) {
    showToast(err.message || 'Erro ao desfazer', 'error');
  }
}

export async function performRedo() {
  if (redoStack.length === 0 || !applyPatchFn) return;
  const currentDisp = latestStateRef?.config?.display;
  if (currentDisp) undoStack.push(structuredClone(currentDisp));
  const next = redoStack.pop();
  updateUndoButtons();
  try {
    await applyPatchFn({ display: next }, { skipUndo: true });
    showToast('Ajuste visual refeito');
  } catch (err) {
    showToast(err.message || 'Erro ao refazer', 'error');
  }
}

function bindUndoRedoControls() {
  document.getElementById('btn-undo-display')?.addEventListener('click', performUndo);
  document.getElementById('btn-redo-display')?.addEventListener('click', performRedo);
  updateUndoButtons();
}

function bindLiveSubtabs() {
  const buttons = document.querySelectorAll('[data-live-view]');
  const views = {
    desk: document.getElementById('live-desk-view'),
    retorno: document.getElementById('live-retorno-view'),
    setlist: document.getElementById('live-setlist-view'),
    simulator: document.getElementById('live-sim-view')
  };
  if (!buttons.length) return;

  const setView = (view) => {
    buttons.forEach((btn) => {
      const active = btn.dataset.liveView === view;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-selected', active ? 'true' : 'false');
    });
    Object.entries(views).forEach(([key, node]) => {
      if (node) node.hidden = key !== view;
    });
  };

  buttons.forEach((btn) => {
    btn.addEventListener('click', () => setView(btn.dataset.liveView));
  });

  // Jump-tab helpers (e.g. "Gerenciar Temas ->")
  document.querySelectorAll('[data-jump-tab]').forEach((btn) => {
    btn.addEventListener('click', () => setTabFn?.(btn.dataset.jumpTab));
  });

  // Clean "Telas & OBS" popover close-on-outside-click & Lower-Third copy button
  const screensMenu = document.getElementById('screens-menu');
  if (screensMenu) {
    document.addEventListener('click', (ev) => {
      if (screensMenu.open && !screensMenu.contains(ev.target)) {
        screensMenu.open = false;
      }
    });
    screensMenu.querySelectorAll('.popover-item').forEach((item) => {
      item.addEventListener('click', () => { screensMenu.open = false; });
    });
  }

  document.getElementById('btn-copy-lower-third')?.addEventListener('click', async () => {
    const base = latestStateRef?.urls?.local || window.location.origin;
    const url = `${base}/stage?bg=transparent&layout=lower-third`;
    try {
      await navigator.clipboard.writeText(url);
      showToast('URL OBS Lower-Third copiada!');
    } catch {
      showToast(url);
    }
  });
}

function bindProjectionModeBar() {
  document.querySelectorAll('[data-proj-mode]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const targetMode = btn.dataset.projMode;
      const curMode = latestStateRef?.projectionMode || 'live';
      const nextMode = curMode === targetMode ? 'live' : targetMode;
      try {
        const res = await postJson('/api/projection-mode', { mode: nextMode });
        if (res.state) onStateUpdateFn?.(res.state);
        const labels = {
          live: 'Projeção Ao Vivo liberada',
          blackout: 'Blackout Real (F8) ativado — tela apagada',
          'standby-logo': 'Standby / Logo (F9) exibido no telão',
          'clear-text': 'Letras ocultadas (F10) — fundo mantido'
        };
        showToast(labels[nextMode] || 'Modo atualizado');
      } catch (err) {
        showToast(err.message || 'Erro ao alterar modo de projeção', 'error');
      }
    });
  });
}

function bindRetornoControls() {
  const checkShowAlerts = document.getElementById('check-retorno-show-alerts');
  const checkShowTimer = document.getElementById('check-retorno-show-timer');

  checkShowAlerts?.addEventListener('change', async () => {
    const enabled = Boolean(checkShowAlerts.checked);
    try {
      await applyPatchFn?.({ display: { retornoShowAlerts: enabled } }, { skipUndo: true });
      showToast(enabled ? 'Avisos habilitados na tela de retorno' : 'Avisos ocultados na tela de retorno');
    } catch (err) {
      showToast(err.message || 'Erro ao atualizar opção de avisos', 'error');
    }
  });

  checkShowTimer?.addEventListener('change', async () => {
    const enabled = Boolean(checkShowTimer.checked);
    try {
      await applyPatchFn?.({ display: { retornoShowTimer: enabled } }, { skipUndo: true });
      showToast(enabled ? 'Cronômetro habilitado na tela de retorno' : 'Cronômetro ocultado na tela de retorno');
    } catch (err) {
      showToast(err.message || 'Erro ao atualizar opção de cronômetro', 'error');
    }
  });

  const msgForm = document.getElementById('stage-msg-form');
  const msgInput = document.getElementById('input-stage-msg');
  const msgUrgent = document.getElementById('check-stage-msg-urgent');
  const btnClearMsg = document.getElementById('btn-clear-stage-msg');

  msgForm?.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const text = msgInput?.value.trim() || '';
    if (!text) return;
    try {
      const res = await postJson('/api/stage/message', { text, urgent: Boolean(msgUrgent?.checked) });
      if (res.state) onStateUpdateFn?.(res.state);
      showToast('Recado enviado para o Retorno de Palco!');
    } catch (err) {
      showToast(err.message || 'Erro ao enviar recado', 'error');
    }
  });

  btnClearMsg?.addEventListener('click', async () => {
    try {
      const res = await postJson('/api/stage/message', { text: '', urgent: false });
      if (msgInput) msgInput.value = '';
      if (res.state) onStateUpdateFn?.(res.state);
      showToast('Recado removido do Retorno');
    } catch (err) {
      showToast(err.message || 'Erro ao limpar recado', 'error');
    }
  });

  const minsInput = document.getElementById('input-timer-minutes');
  const labelInput = document.getElementById('input-timer-label');

  document.querySelectorAll('[data-timer-preset]').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (minsInput) minsInput.value = btn.dataset.timerPreset;
    });
  });

  const sendTimer = async (action) => {
    const mins = Math.max(1, Math.min(360, Number(minsInput?.value) || 30));
    const label = labelInput?.value.trim() || 'Sermão';
    try {
      const res = await postJson('/api/stage/timer', {
        action,
        mode: 'countdown',
        durationSec: action === 'start' || action === 'reset' ? mins * 60 : undefined,
        label
      });
      if (res.state) onStateUpdateFn?.(res.state);
      showToast(action === 'start' ? `Cronômetro iniciado (${mins} min)` : (action === 'pause' ? 'Cronômetro pausado' : 'Cronômetro reiniciado'));
    } catch (err) {
      showToast(err.message || 'Erro no cronômetro', 'error');
    }
  };

  document.getElementById('btn-timer-start')?.addEventListener('click', () => sendTimer('start'));
  document.getElementById('btn-timer-pause')?.addEventListener('click', () => sendTimer('pause'));
  document.getElementById('btn-timer-reset')?.addEventListener('click', () => sendTimer('reset'));
}

function bindStandbyAndLogoControls() {
  const btnUploadLogo = document.getElementById('btn-upload-logo');
  const inputLogo = document.getElementById('input-upload-logo');
  const btnDelLogo = document.getElementById('btn-delete-logo');
  const checkBug = document.getElementById('check-brand-bug');
  const standbyMsgInput = document.getElementById('input-standby-msg');
  const standbyMinsInput = document.getElementById('input-standby-mins');

  btnUploadLogo?.addEventListener('click', () => inputLogo?.click());
  inputLogo?.addEventListener('change', async () => {
    const file = inputLogo.files?.[0];
    inputLogo.value = '';
    if (!file) return;
    try {
      const res = await uploadBinaryWithProgress(
        `/api/logo/upload?filename=${encodeURIComponent(file.name)}`,
        file,
        file.type || 'image/png'
      );
      if (res.state) onStateUpdateFn?.(res.state);
      showToast('Logo da igreja salvo com sucesso!');
    } catch (err) {
      showToast(err.message || 'Erro ao enviar logo', 'error');
    }
  });

  btnDelLogo?.addEventListener('click', async () => {
    try {
      const res = await postJson('/api/logo/delete', {});
      if (res.state) onStateUpdateFn?.(res.state);
      showToast('Logo removido');
    } catch (err) {
      showToast(err.message || 'Erro ao remover logo', 'error');
    }
  });

  checkBug?.addEventListener('change', () => {
    applyPatchFn?.({ display: { showBrandBug: Boolean(checkBug.checked) } });
  });

  standbyMsgInput?.addEventListener('change', () => {
    applyPatchFn?.({ display: { standbyMessage: standbyMsgInput.value.trim() } });
  });

  document.getElementById('btn-standby-start')?.addEventListener('click', async () => {
    const mins = Math.max(1, Math.min(180, Number(standbyMinsInput?.value) || 5));
    try {
      await postJson('/api/standby/countdown', {
        action: 'start',
        durationSec: mins * 60,
        label: standbyMsgInput?.value.trim() || 'O culto começa em'
      });
      const res = await postJson('/api/projection-mode', { mode: 'standby-logo' });
      if (res.state) onStateUpdateFn?.(res.state);
      showToast(`Contagem pré-culto de ${mins} min no telão (F9)!`);
    } catch (err) {
      showToast(err.message || 'Erro ao iniciar contagem pré-culto', 'error');
    }
  });

  document.getElementById('btn-standby-stop')?.addEventListener('click', async () => {
    try {
      await postJson('/api/standby/countdown', { action: 'stop' });
      const res = await postJson('/api/projection-mode', { mode: 'live' });
      if (res.state) onStateUpdateFn?.(res.state);
      showToast('Standby encerrado — voltando ao modo Ao Vivo');
    } catch (err) {
      showToast(err.message || 'Erro ao encerrar standby', 'error');
    }
  });
}

function bindSetlistControls() {
  const form = document.getElementById('setlist-form');
  const titleInput = document.getElementById('input-setlist-title');
  const profSelect = document.getElementById('select-setlist-profile');
  if (!form || !titleInput) return;

  form.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const title = titleInput.value.trim();
    if (!title) return;
    const profileId = profSelect?.value || '';
    const current = Array.isArray(latestStateRef?.config?.setlist) ? [...latestStateRef.config.setlist] : [];
    current.push({ id: `set-${Date.now()}`, title, profileId, notes: '' });
    try {
      const res = await postJson('/api/setlist', { setlist: current });
      if (profileId) {
        await postJson('/api/profiles/song-link', { title, profileId });
      }
      titleInput.value = '';
      if (res.state) onStateUpdateFn?.(res.state);
      showToast(`"${title}" adicionada ao repertório!`);
    } catch (err) {
      showToast(err.message || 'Erro ao salvar repertório', 'error');
    }
  });
}

function bindQuickAlertsControls() {
  const form = document.getElementById('quick-alert-form');
  const labelInput = document.getElementById('input-qalert-label');
  const textInput = document.getElementById('input-qalert-text');
  const qrInput = document.getElementById('input-qalert-qr');
  const btnClearQr = document.getElementById('btn-clear-qr-overlay');

  form?.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const label = labelInput?.value.trim() || '';
    const text = textInput?.value.trim() || '';
    const qrUrl = qrInput?.value.trim() || '';
    if (!text && !qrUrl) return;
    const current = Array.isArray(latestStateRef?.config?.quickAlerts) ? [...latestStateRef.config.quickAlerts] : [];
    current.push({ id: `qa-${Date.now()}`, label: label || text.slice(0, 26) || 'Aviso', text, qrUrl });
    try {
      const res = await postJson('/api/quick-alerts', { quickAlerts: current });
      if (labelInput) labelInput.value = '';
      if (textInput) textInput.value = '';
      if (qrInput) qrInput.value = '';
      if (res.state) onStateUpdateFn?.(res.state);
      showToast('Aviso rápido salvo!');
    } catch (err) {
      showToast(err.message || 'Erro ao salvar aviso rápido', 'error');
    }
  });

  btnClearQr?.addEventListener('click', async () => {
    try {
      const res = await postJson('/api/stage/qr', { visible: false });
      if (res.state) onStateUpdateFn?.(res.state);
      showToast('QR Code removido do telão');
    } catch (err) {
      showToast(err.message || 'Erro ao ocultar QR', 'error');
    }
  });
}

function bindBackupControls() {
  const btnExport = document.getElementById('btn-export-backup');
  const btnImport = document.getElementById('btn-import-backup');
  const inputImport = document.getElementById('input-import-backup');

  btnExport?.addEventListener('click', () => {
    window.location.href = '/api/config/export';
    showToast('Baixando backup JSON dos Temas e configurações...');
  });

  btnImport?.addEventListener('click', () => inputImport?.click());
  inputImport?.addEventListener('change', async () => {
    const file = inputImport.files?.[0];
    inputImport.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      const ok = await openConfirmDialog({
        title: 'Importar Backup de Temas',
        message: 'Isso irá mesclar/restaurar os Temas, vínculos de músicas, repertório e ajustes visuais deste arquivo. Deseja continuar?',
        confirmLabel: 'Importar Backup'
      });
      if (!ok) return;
      const res = await postJson('/api/config/import', { backup: parsed });
      if (res.state) onStateUpdateFn?.(res.state);
      showToast('Backup restaurado com sucesso!');
    } catch (err) {
      showToast(err.message || 'Arquivo de backup inválido', 'error');
    }
  });
}

function bindPinSecurityControls() {
  const form = document.getElementById('lan-pin-form');
  const toggle = document.getElementById('check-lan-pin');
  const input = document.getElementById('input-lan-pin');
  if (!form || !toggle || !input) return;

  form.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const enabled = Boolean(toggle.checked);
    const pin = input.value.trim();
    try {
      const res = await postJson('/api/security/pin', { enabled, pin });
      input.value = '';
      if (res.state) onStateUpdateFn?.(res.state);
      showToast(enabled ? 'Proteção por PIN na rede LAN ativada!' : 'Proteção por PIN na rede LAN desativada.');
    } catch (err) {
      showToast(err.message || 'Erro ao configurar PIN', 'error');
    }
  });
}

export function openCommandPalette() {
  const backdrop = document.getElementById('cmd-palette-backdrop');
  const input = document.getElementById('cmd-palette-input');
  const list = document.getElementById('cmd-palette-list');
  if (!backdrop || !input || !list) return;

  const profiles = latestStateRef?.config?.profiles || [];
  const items = [
    { label: 'Ativar / Liberar Blackout Real (F8)', hint: 'Ação', run: () => postJson('/api/quick/blackout', {}).then(r => r.state && onStateUpdateFn?.(r.state)) },
    { label: 'Ativar / Sair de Standby Logo (F9)', hint: 'Ação', run: () => postJson('/api/quick/standby', {}).then(r => r.state && onStateUpdateFn?.(r.state)) },
    { label: 'Limpar Apenas Letras (F10)', hint: 'Ação', run: () => postJson('/api/quick/clear-text', {}).then(r => r.state && onStateUpdateFn?.(r.state)) },
    { label: 'Reproduzir Transição do Slide Atual', hint: 'Ação', run: () => postJson('/api/stage/replay', {}).then(r => r.state && onStateUpdateFn?.(r.state)) },
    { label: 'Abrir Tela de Projeção (/stage)', hint: 'Tela', run: () => openConfiguredScreen('stage') },
    { label: 'Abrir Retorno de Palco (/retorno)', hint: 'Tela', run: () => openConfiguredScreen('retorno') },
    { label: 'Identificar Telas (1, 2, 3)', hint: 'Vídeo', run: () => identifyDisplaysNow() },
    { label: 'Ir para Telas & Fontes de Vídeo', hint: 'Aba', run: () => setTabFn?.('displays') },
    { label: 'Ir para Temas', hint: 'Aba', run: () => setTabFn?.('profiles') },
    { label: 'Ir para Fundos e Vídeos', hint: 'Aba', run: () => setTabFn?.('backgrounds') },
    { label: 'Ir para Integração Holyrics', hint: 'Aba', run: () => setTabFn?.('integration') },
    ...profiles.map((p) => ({
      label: `Ativar Tema: ${p.name}`,
      hint: 'Tema',
      run: () => postJson('/api/profiles/activate', { profileId: p.id }).then(r => {
        if (r.state) onStateUpdateFn?.(r.state);
        showToast(`Tema "${p.name}" ativado!`);
      })
    }))
  ];

  const render = (q) => {
    const norm = (q || '').trim().toLowerCase();
    const filtered = norm ? items.filter(i => i.label.toLowerCase().includes(norm)) : items;
    list.replaceChildren();
    filtered.slice(0, 12).forEach((item) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'cmd-item';
      const lbl = document.createElement('span');
      lbl.textContent = item.label;
      const hint = document.createElement('span');
      hint.className = 'cmd-hint';
      hint.textContent = item.hint;
      btn.append(lbl, hint);
      btn.addEventListener('click', () => {
        backdrop.hidden = true;
        item.run();
      });
      list.appendChild(btn);
    });
  };

  backdrop.hidden = false;
  input.value = '';
  render('');
  input.focus();
  input.oninput = () => render(input.value);
  backdrop.onclick = (ev) => { if (ev.target === backdrop) backdrop.hidden = true; };
}

function bindCommandPalette() {
  document.getElementById('btn-open-cmd')?.addEventListener('click', openCommandPalette);
}

export function renderLiveExtras(state) {
  latestStateRef = state;
  if (!state) return;
  const cfg = state.config || {};
  const display = cfg.display || {};
  const profiles = cfg.profiles || [];
  const activeProfileId = cfg.activeProfileId || '';
  const projMode = state.projectionMode || (state.blackout ? 'blackout' : 'live');

  // 1. Projection Mode Bar (F8 / F9 / F10)
  document.querySelectorAll('[data-proj-mode]').forEach((btn) => {
    const active = btn.dataset.projMode === projMode;
    btn.classList.toggle('is-active', active);
    btn.setAttribute('aria-pressed', active ? 'true' : 'false');
  });

  // 2. Live Desk (Current Slide, Quick Themes, Recent History)
  const slide = state.liveSlide;
  const deskTitle = document.getElementById('desk-live-title');
  const deskText = document.getElementById('desk-live-text');
  const deskNext = document.getElementById('desk-next-text');
  const btnQuickLink = document.getElementById('btn-desk-link-song');
  if (deskTitle) {
    deskTitle.textContent = slide?.visible
      ? (slide.title || (slide.itemType === 'bible' ? 'Versículo Bíblico' : 'Slide Ao Vivo'))
      : (state.connectionStatus?.state === 'connected' ? 'Holyrics conectado • Aguardando slide' : 'Nenhum slide ao vivo');
  }
  if (deskText) {
    deskText.textContent = slide?.visible
      ? (slide.parsed?.cleanText || slide.alert || (slide.imageUrl ? '[Imagem projetada]' : '—'))
      : 'Os slides enviados pelo Holyrics aparecerão aqui em tempo real.';
  }
  if (deskNext) {
    deskNext.textContent = slide?.nextSlideText
      ? slide.nextSlideText.replace(/\n/g, ' / ').slice(0, 110)
      : 'Aguardando próximo slide...';
  }
  if (btnQuickLink) {
    const hasSong = Boolean(slide?.visible && slide.itemType === 'song' && slide.title);
    btnQuickLink.hidden = !hasSong;
    btnQuickLink.onclick = () => {
      if (!hasSong) return;
      const titleField = document.getElementById('input-song-title');
      if (titleField) titleField.value = slide.title;
      setTabFn?.('profiles');
      titleField?.focus();
    };
  }

  // Quick Themes Bar + Recent Slides (diffed)
  const nextLiveSig = JSON.stringify({
    activeProfileId,
    p: profiles.map(p => `${p.id}:${p.name}:${p.accentColor}`),
    r: (state.recentSlides || []).slice(0, 6).map(x => `${x.title}|${x.snippet}`)
  });
  if (nextLiveSig !== liveRenderSig) {
    liveRenderSig = nextLiveSig;
    const quickThemes = document.getElementById('desk-quick-themes');
    if (quickThemes) {
      quickThemes.replaceChildren();
      profiles.forEach((prof) => {
        const isActive = prof.id === activeProfileId;
        const b = document.createElement('button');
        b.type = 'button';
        b.className = `quick-theme-pill ${isActive ? 'is-active' : ''}`;
        b.style.setProperty('--qt-accent', prof.accentColor || '#E5192D');
        const dot = document.createElement('span');
        dot.className = 'quick-theme-dot';
        dot.style.background = prof.accentColor || '#E5192D';
        const info = document.createElement('span');
        info.className = 'quick-theme-info';
        const txt = document.createElement('span');
        txt.className = 'quick-theme-name';
        txt.textContent = prof.name;
        const st = document.createElement('span');
        st.className = 'quick-theme-state';
        st.textContent = isActive ? 'Tema ativo' : 'Clique para ativar';
        info.append(txt, st);
        b.append(dot, info);
        b.addEventListener('click', async () => {
          try {
            const res = await postJson('/api/profiles/activate', { profileId: prof.id });
            if (res.state) onStateUpdateFn?.(res.state);
            showToast(`Tema "${prof.name}" ativado!`);
          } catch (err) {
            showToast(err.message || 'Erro ao ativar tema', 'error');
          }
        });
        quickThemes.appendChild(b);
      });
    }

    const recentList = document.getElementById('desk-recent-list');
    if (recentList) {
      recentList.replaceChildren();
      const recent = state.recentSlides || [];
      if (!recent.length) {
        const empty = document.createElement('div');
        empty.className = 'muted small-text';
        empty.textContent = 'Histórico vazio. Os slides projetados durante o culto aparecerão aqui.';
        recentList.appendChild(empty);
      } else {
        recent.slice(0, 6).forEach((item) => {
          const row = document.createElement('div');
          row.className = 'recent-slide-row';
          const tag = document.createElement('span');
          tag.className = 'recent-slide-tag';
          tag.textContent = item.title || item.itemType;
          const snip = document.createElement('span');
          snip.className = 'recent-slide-snip';
          snip.textContent = item.snippet.replace(/\n/g, ' / ');
          row.append(tag, snip);
          recentList.appendChild(row);
        });
      }
    }
  }

  // 3. Stage Message, Timer Status & Retorno Display Options
  const checkRetAlerts = document.getElementById('check-retorno-show-alerts');
  const checkRetTimer = document.getElementById('check-retorno-show-timer');
  if (checkRetAlerts && document.activeElement !== checkRetAlerts) {
    checkRetAlerts.checked = display.retornoShowAlerts !== false;
  }
  if (checkRetTimer && document.activeElement !== checkRetTimer) {
    checkRetTimer.checked = display.retornoShowTimer !== false;
  }

  const msgStatus = document.getElementById('stage-msg-status');
  if (msgStatus) {
    msgStatus.textContent = state.stageMessage?.text
      ? `Ativo no Retorno: "${state.stageMessage.text}"`
      : 'Nenhum recado ativo no Retorno de Palco.';
  }

  // 4. Standby Logo Preview
  const logoPrev = document.getElementById('standby-logo-preview');
  const btnDelLogo = document.getElementById('btn-delete-logo');
  const checkBug = document.getElementById('check-brand-bug');
  const standbyMsgInput = document.getElementById('input-standby-msg');
  if (logoPrev) {
    if (display.standbyLogoUrl) {
      logoPrev.src = display.standbyLogoUrl;
      logoPrev.hidden = false;
    } else {
      logoPrev.hidden = true;
    }
  }
  if (btnDelLogo) btnDelLogo.hidden = !display.standbyLogoUrl;
  if (checkBug) checkBug.checked = Boolean(display.showBrandBug);
  if (standbyMsgInput && document.activeElement !== standbyMsgInput) {
    standbyMsgInput.value = display.standbyMessage || '';
  }

  // 5. Setlist
  const setlist = cfg.setlist || [];
  const nextSetSig = JSON.stringify({ setlist, p: profiles.map(p => `${p.id}:${p.name}`) });
  if (nextSetSig !== setlistSig) {
    setlistSig = nextSetSig;
    const sel = document.getElementById('select-setlist-profile');
    if (sel) {
      const prevVal = sel.value;
      sel.replaceChildren();
      const noneOpt = document.createElement('option');
      noneOpt.value = '';
      noneOpt.textContent = 'Tema padrão';
      sel.appendChild(noneOpt);
      profiles.forEach((p) => {
        const o = document.createElement('option');
        o.value = p.id;
        o.textContent = p.name;
        sel.appendChild(o);
      });
      if (prevVal) sel.value = prevVal;
    }

    const listEl = document.getElementById('setlist-items');
    if (listEl) {
      listEl.replaceChildren();
      if (!setlist.length) {
        const empty = document.createElement('div');
        empty.className = 'muted small-text';
        empty.textContent = 'Monte a ordem das músicas do culto para vincular cada Tema antecipadamente.';
        listEl.appendChild(empty);
      } else {
        setlist.forEach((item, idx) => {
          const row = document.createElement('div');
          row.className = 'setlist-row';
          const num = document.createElement('span');
          num.className = 'setlist-num';
          num.textContent = String(idx + 1);
          const info = document.createElement('div');
          info.className = 'setlist-info';
          const title = document.createElement('strong');
          title.textContent = item.title;
          const prof = profiles.find(p => p.id === item.profileId);
          const sub = document.createElement('span');
          sub.className = 'muted small-text';
          sub.textContent = prof ? `Tema: ${prof.name}` : 'Tema atual';
          info.append(title, sub);

          const actions = document.createElement('div');
          actions.className = 'setlist-actions';
          if (prof) {
            const btnGo = document.createElement('button');
            btnGo.type = 'button';
            btnGo.className = 'btn btn-xs btn-secondary';
            btnGo.textContent = 'Ativar Tema';
            btnGo.addEventListener('click', async () => {
              const r = await postJson('/api/profiles/activate', { profileId: prof.id });
              if (r.state) onStateUpdateFn?.(r.state);
              showToast(`Tema "${prof.name}" pronto para ${item.title}`);
            });
            actions.appendChild(btnGo);
          }
          const btnRm = document.createElement('button');
          btnRm.type = 'button';
          btnRm.className = 'btn btn-xs btn-ghost';
          btnRm.textContent = '✕';
          btnRm.setAttribute('aria-label', `Remover ${item.title} do repertório`);
          btnRm.addEventListener('click', async () => {
            const next = setlist.filter((_, i) => i !== idx);
            const r = await postJson('/api/setlist', { setlist: next });
            if (r.state) onStateUpdateFn?.(r.state);
          });
          actions.appendChild(btnRm);
          row.append(num, info, actions);
          listEl.appendChild(row);
        });
      }
    }
  }

  // 6. Quick Alerts & QR Overlay
  const quickAlerts = cfg.quickAlerts || [];
  const nextAlertsSig = JSON.stringify({ quickAlerts, qr: state.activeQrOverlay });
  if (nextAlertsSig !== alertsSig) {
    alertsSig = nextAlertsSig;
    const qaList = document.getElementById('quick-alerts-list');
    const btnClearQr = document.getElementById('btn-clear-qr-overlay');
    if (btnClearQr) btnClearQr.hidden = !state.activeQrOverlay?.visible;
    if (qaList) {
      qaList.replaceChildren();
      quickAlerts.forEach((qa, idx) => {
        const chip = document.createElement('div');
        chip.className = 'qalert-chip';
        const btnFire = document.createElement('button');
        btnFire.type = 'button';
        btnFire.className = 'btn btn-xs btn-secondary';
        btnFire.textContent = qa.qrUrl ? `QR • ${qa.label}` : qa.label;
        btnFire.title = qa.text || qa.qrUrl;
        btnFire.addEventListener('click', async () => {
          try {
            if (qa.qrUrl) {
              const r = await postJson('/api/stage/qr', { visible: true, label: qa.label, text: qa.text, url: qa.qrUrl });
              if (r.state) onStateUpdateFn?.(r.state);
              showToast(`QR Code "${qa.label}" exibido no telão!`);
            } else {
              const r = await postJson('/api/simulator/slide', {
                text: qa.text,
                title: qa.label,
                itemType: 'announcement',
                preset: 'clean-editorial',
                visible: true
              });
              if (r.state) onStateUpdateFn?.(r.state);
              showToast(`Aviso "${qa.label}" projetado!`);
            }
          } catch (err) {
            showToast(err.message || 'Erro ao disparar aviso', 'error');
          }
        });
        const btnDel = document.createElement('button');
        btnDel.type = 'button';
        btnDel.className = 'qalert-del';
        btnDel.textContent = '×';
        btnDel.setAttribute('aria-label', `Excluir aviso ${qa.label}`);
        btnDel.addEventListener('click', async () => {
          const next = quickAlerts.filter((_, i) => i !== idx);
          const r = await postJson('/api/quick-alerts', { quickAlerts: next });
          if (r.state) onStateUpdateFn?.(r.state);
        });
        chip.append(btnFire, btnDel);
        qaList.appendChild(chip);
      });
    }
  }

  // 7. Mobile Remote QR Code & LAN PIN status
  const lanBase = state.urls?.lan?.[0]?.baseUrl || state.urls?.local || window.location.origin;
  const mobileUrl = `${lanBase}/control`;
  const mobileQrBox = document.getElementById('mobile-remote-qr');
  const mobileQrLabel = document.getElementById('mobile-remote-url');
  if (mobileQrBox && mobileUrl !== mobileQrUrlRendered) {
    mobileQrUrlRendered = mobileUrl;
    mobileQrBox.replaceChildren(createQrSvgElement(mobileUrl));
    if (mobileQrLabel) mobileQrLabel.textContent = mobileUrl;
  }

  const checkPin = document.getElementById('check-lan-pin');
  const pinStatusEl = document.getElementById('lan-pin-status');
  if (checkPin && document.activeElement !== checkPin) {
    checkPin.checked = Boolean(cfg.security?.lanPinEnabled);
  }
  if (pinStatusEl) {
    pinStatusEl.textContent = cfg.security?.lanPinEnabled
      ? 'PIN ativo: dispositivos na rede precisam autenticar (este PC local segue livre).'
      : 'PIN desativado (acesso livre na rede local).';
  }

  // 8. Real SSE Connected Clients Telemetry in Status Bar
  const cs = state.clientsSummary;
  const sbObsLocal = document.getElementById('sb-obs-local');
  const sbObsLan = document.getElementById('sb-obs-lan');
  if (cs && sbObsLocal && sbObsLan) {
    sbObsLocal.textContent = `${cs.stage || 0} TELÃO • ${cs.obs || 0} OBS`;
    sbObsLocal.className = (cs.stage > 0 || cs.obs > 0) ? 'sb-ok' : 'sb-val';
    sbObsLan.textContent = `${cs.confidence || 0} RETORNO • ${cs.control || 0} PAINEL`;
    sbObsLan.className = cs.confidence > 0 ? 'sb-ok' : 'sb-val';
  }
}
