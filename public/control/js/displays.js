// =========================================================================
// Holyrics Kinetic Studio — Fontes de Vídeo & Monitores (Estilo Holyrics)
// Detecta monitores/saídas de vídeo do computador e abre /stage e /retorno
// na fonte de vídeo escolhida em tela cheia ou janela sem bordas.
// =========================================================================

import { postJson } from './api.js';
import { showToast } from './confirm-modal.js';

let applyPatchFn = null;
let onStateUpdateFn = null;
let latestStateRef = null;
let displayInfo = {
  supported: true,
  platform: 'win32',
  browserAvailable: true,
  browserName: '',
  displays: [],
  openWindows: {
    stage: { open: false },
    retorno: { open: false }
  },
  detectedAt: 0
};
let loadingDisplays = false;
let lastRenderSig = '';

export function initDisplaysModule({ applyConfigPatch, onStateUpdate } = {}) {
  applyPatchFn = applyConfigPatch;
  onStateUpdateFn = onStateUpdate;

  bindDisplayControls();
  refreshDisplays({ silent: true });
}

export async function refreshDisplays({ force = false, silent = false } = {}) {
  if (loadingDisplays) return displayInfo;
  loadingDisplays = true;
  const btnRefresh = document.getElementById('btn-refresh-displays');
  if (btnRefresh) btnRefresh.disabled = true;

  try {
    const res = await fetch(`/api/displays${force ? '?refresh=1' : ''}`, { cache: 'no-store' });
    const data = await res.json();
    if (res.ok && data?.ok) {
      displayInfo = {
        supported: Boolean(data.supported),
        platform: data.platform || '',
        browserAvailable: Boolean(data.browserAvailable),
        browserName: data.browserName || '',
        displays: Array.isArray(data.displays) ? data.displays : [],
        openWindows: data.openWindows || displayInfo.openWindows,
        detectedAt: data.detectedAt || Date.now()
      };
      lastRenderSig = '';
      renderDisplaysUi(latestStateRef);
      if (!silent) {
        const count = displayInfo.displays.length;
        showToast(
          count === 1
            ? '1 fonte de vídeo detectada.'
            : `${count} fontes de vídeo detectadas!`
        );
      }
    } else if (!silent) {
      showToast(data?.error || 'Não foi possível detectar as fontes de vídeo.', 'error');
    }
  } catch (err) {
    if (!silent) {
      showToast(err?.message || 'Erro ao consultar fontes de vídeo.', 'error');
    }
  } finally {
    loadingDisplays = false;
    if (btnRefresh) btnRefresh.disabled = false;
  }
  return displayInfo;
}

export async function identifyDisplaysNow() {
  const btn = document.getElementById('btn-identify-displays');
  if (btn) btn.disabled = true;
  try {
    const res = await postJson('/api/displays/identify', {});
    if (Array.isArray(res.displays)) {
      displayInfo.displays = res.displays;
      lastRenderSig = '';
      renderDisplaysUi(latestStateRef);
    }
    if (res.state) onStateUpdateFn?.(res.state);
    const n = res.identifiedCount || displayInfo.displays.length;
    showToast(
      n === 1
        ? 'Identificação exibida na tela conectada (4s).'
        : `Números 1 a ${n} exibidos nas fontes de vídeo conectadas (4s).`
    );
  } catch (err) {
    showToast(err?.message || 'Não foi possível identificar as telas.', 'error');
  } finally {
    if (btn) btn.disabled = false;
  }
}

export async function openConfiguredScreen(role) {
  if (role !== 'stage' && role !== 'retorno') return;
  const route = role === 'retorno' ? '/retorno' : '/stage';
  const label = role === 'retorno' ? 'Retorno (/retorno)' : 'Projeção (/stage)';
  const cfgRole = latestStateRef?.config?.screens?.[role] || {};

  // Quando nenhuma fonte física foi escolhida, abre direto em nova aba do navegador
  if (!cfgRole.displayId) {
    window.open(route, '_blank', 'noopener');
    return;
  }

  try {
    const res = await postJson('/api/screens/open', { role });
    if (res.openWindows) {
      displayInfo.openWindows = res.openWindows;
    }
    if (res.state) {
      onStateUpdateFn?.(res.state);
    }
    if (res.launchMode === 'browser-tab') {
      window.open(route, '_blank', 'noopener');
      return;
    }
    const targetName = res.window?.displayName || cfgRole.displayName || 'monitor selecionado';
    showToast(`${label} aberta em ${targetName}!`);
  } catch (err) {
    showToast(err?.message || `Não foi possível abrir ${label}.`, 'error');
  }
}

export async function closeConfiguredScreen(role) {
  if (role !== 'stage' && role !== 'retorno' && role !== 'both') return;
  try {
    const res = await postJson('/api/screens/close', { role });
    if (res.openWindows) {
      displayInfo.openWindows = res.openWindows;
    }
    if (res.state) onStateUpdateFn?.(res.state);
    if (role === 'both') {
      showToast('Telas de Projeção e Retorno fechadas.');
    } else {
      const label = role === 'retorno' ? 'Tela de Retorno' : 'Tela de Projeção';
      showToast(`${label} fechada.`);
    }
  } catch (err) {
    showToast(err?.message || 'Erro ao fechar tela.', 'error');
  }
}

async function openBothConfiguredScreens() {
  const screens = latestStateRef?.config?.screens || {};
  const hasStageDisplay = Boolean(screens.stage?.displayId);
  const hasRetornoDisplay = Boolean(screens.retorno?.displayId);

  if (!hasStageDisplay && !hasRetornoDisplay) {
    window.open('/stage', '_blank', 'noopener');
    window.open('/retorno', '_blank', 'noopener');
    showToast('Telas abertas em abas do navegador (nenhum monitor fixo definido).');
    return;
  }

  try {
    const res = await postJson('/api/screens/open', { role: 'both' });
    if (res.openWindows) displayInfo.openWindows = res.openWindows;
    if (res.state) onStateUpdateFn?.(res.state);

    const stageRes = res.results?.stage;
    const retornoRes = res.results?.retorno;
    if (stageRes?.launchMode === 'browser-tab') {
      window.open('/stage', '_blank', 'noopener');
    }
    if (retornoRes?.launchMode === 'browser-tab') {
      window.open('/retorno', '_blank', 'noopener');
    }

    const errors = [];
    if (stageRes && !stageRes.ok && stageRes.error) errors.push(`Projeção: ${stageRes.error}`);
    if (retornoRes && !retornoRes.ok && retornoRes.error) errors.push(`Retorno: ${retornoRes.error}`);

    if (errors.length) {
      showToast(errors.join(' | '), 'error');
    } else {
      showToast('Telas de Projeção e Retorno abertas nas fontes configuradas!');
    }
  } catch (err) {
    showToast(err?.message || 'Erro ao abrir telas.', 'error');
  }
}

async function assignDisplayToRole(role, displayId) {
  const cleanId = String(displayId || '').trim();
  const matched = displayInfo.displays.find(d => d.id === cleanId);
  const displayName = matched ? matched.label : '';

  try {
    await applyPatchFn?.({
      screens: {
        [role]: {
          displayId: cleanId,
          displayName
        }
      }
    }, { skipUndo: true });

    const roleName = role === 'retorno' ? 'Retorno (/retorno)' : 'Projeção (/stage)';
    if (matched) {
      showToast(`${roleName} definida para ${matched.label}`);
    } else {
      showToast(`${roleName} definida para Aba do Navegador`);
    }
  } catch (err) {
    showToast(err?.message || 'Erro ao salvar fonte de vídeo.', 'error');
  }
}

function bindDisplayControls() {
  document.getElementById('btn-identify-displays')?.addEventListener('click', identifyDisplaysNow);
  document.getElementById('btn-refresh-displays')?.addEventListener('click', () => refreshDisplays({ force: true, silent: false }));
  document.getElementById('btn-open-all-screens')?.addEventListener('click', openBothConfiguredScreens);
  document.getElementById('btn-close-all-screens')?.addEventListener('click', () => closeConfiguredScreen('both'));

  document.getElementById('btn-open-stage-screen')?.addEventListener('click', () => openConfiguredScreen('stage'));
  document.getElementById('btn-close-stage-screen')?.addEventListener('click', () => closeConfiguredScreen('stage'));
  document.getElementById('btn-open-retorno-screen')?.addEventListener('click', () => openConfiguredScreen('retorno'));
  document.getElementById('btn-close-retorno-screen')?.addEventListener('click', () => closeConfiguredScreen('retorno'));

  // Topbar menu & Retorno subtab launch buttons
  document.getElementById('btn-topbar-open-stage')?.addEventListener('click', () => openConfiguredScreen('stage'));
  document.getElementById('btn-topbar-open-retorno')?.addEventListener('click', () => openConfiguredScreen('retorno'));
  document.getElementById('btn-retorno-open-configured')?.addEventListener('click', () => openConfiguredScreen('retorno'));

  // Selects & switches
  const selectStage = document.getElementById('select-display-stage');
  const selectRetorno = document.getElementById('select-display-retorno');
  const modeStage = document.getElementById('select-mode-stage');
  const modeRetorno = document.getElementById('select-mode-retorno');
  const autoStage = document.getElementById('check-autoopen-stage');
  const autoRetorno = document.getElementById('check-autoopen-retorno');

  selectStage?.addEventListener('change', () => assignDisplayToRole('stage', selectStage.value));
  selectRetorno?.addEventListener('change', () => assignDisplayToRole('retorno', selectRetorno.value));

  modeStage?.addEventListener('change', () => {
    applyPatchFn?.({ screens: { stage: { mode: modeStage.value } } }, { skipUndo: true });
  });
  modeRetorno?.addEventListener('change', () => {
    applyPatchFn?.({ screens: { retorno: { mode: modeRetorno.value } } }, { skipUndo: true });
  });
  autoStage?.addEventListener('change', () => {
    applyPatchFn?.({ screens: { stage: { autoOpen: Boolean(autoStage.checked) } } }, { skipUndo: true });
  });
  autoRetorno?.addEventListener('change', () => {
    applyPatchFn?.({ screens: { retorno: { autoOpen: Boolean(autoRetorno.checked) } } }, { skipUndo: true });
  });
}

function populateDisplaySelect(selectEl, displays, savedConfig) {
  if (!selectEl) return;
  const savedId = savedConfig?.displayId || '';
  const savedName = savedConfig?.displayName || '';

  selectEl.replaceChildren();

  const optBrowser = document.createElement('option');
  optBrowser.value = '';
  optBrowser.textContent = 'Aba do Navegador (padrão)';
  selectEl.appendChild(optBrowser);

  let foundSaved = savedId === '';
  for (const d of displays) {
    const opt = document.createElement('option');
    opt.value = d.id;
    const suffix = d.isPrimary ? ' [Principal]' : '';
    opt.textContent = `${d.label}${suffix}`;
    if (d.id === savedId) foundSaved = true;
    selectEl.appendChild(opt);
  }

  if (savedId && !foundSaved) {
    const optMissing = document.createElement('option');
    optMissing.value = savedId;
    optMissing.textContent = `⚠ Desconectada — ${savedName || savedId}`;
    selectEl.appendChild(optMissing);
  }

  selectEl.value = savedId;
}

function renderMonitorMap(displays, screensCfg, openWindows) {
  const container = document.getElementById('displays-map-stage');
  if (!container) return;
  container.replaceChildren();

  if (!displays.length) {
    const empty = document.createElement('div');
    empty.className = 'displays-empty';
    empty.textContent = 'Nenhuma fonte de vídeo do sistema operacional detectada. Clique em "Atualizar Fontes" ou use o modo Aba do Navegador.';
    container.appendChild(empty);
    return;
  }

  const stageId = screensCfg?.stage?.displayId || '';
  const retornoId = screensCfg?.retorno?.displayId || '';

  // Calcula caixa delimitadora para posicionar proporcionalmente como no Holyrics / Windows
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const d of displays) {
    if (d.x < minX) minX = d.x;
    if (d.y < minY) minY = d.y;
    if (d.x + d.width > maxX) maxX = d.x + d.width;
    if (d.y + d.height > maxY) maxY = d.y + d.height;
  }
  const totalW = Math.max(1, maxX - minX);
  const totalH = Math.max(1, maxY - minY);
  const useSpatialLayout = displays.length > 1 && totalW / totalH <= 5.5 && totalH / totalW <= 3.5;

  const canvas = document.createElement('div');
  canvas.className = useSpatialLayout ? 'displays-spatial-canvas' : 'displays-grid-canvas';
  if (useSpatialLayout) {
    const aspect = Math.max(1.8, Math.min(4.2, totalW / totalH));
    canvas.style.aspectRatio = String(aspect.toFixed(2));
  }

  for (const d of displays) {
    const isStage = Boolean(stageId && stageId === d.id);
    const isRetorno = Boolean(retornoId && retornoId === d.id);
    const isStageOpen = Boolean(openWindows?.stage?.open && openWindows.stage.displayId === d.id);
    const isRetornoOpen = Boolean(openWindows?.retorno?.open && openWindows.retorno.displayId === d.id);

    const tile = document.createElement('div');
    tile.className = 'display-monitor-tile';
    if (isStage) tile.classList.add('is-assigned-stage');
    if (isRetorno) tile.classList.add('is-assigned-retorno');
    if (d.isPrimary) tile.classList.add('is-primary');

    if (useSpatialLayout) {
      const leftPct = ((d.x - minX) / totalW) * 100;
      const topPct = ((d.y - minY) / totalH) * 100;
      const widthPct = (d.width / totalW) * 100;
      const heightPct = (d.height / totalH) * 100;
      tile.style.left = `calc(${leftPct.toFixed(2)}% + 4px)`;
      tile.style.top = `calc(${topPct.toFixed(2)}% + 4px)`;
      tile.style.width = `calc(${widthPct.toFixed(2)}% - 8px)`;
      tile.style.height = `calc(${heightPct.toFixed(2)}% - 8px)`;
    }

    const topRow = document.createElement('div');
    topRow.className = 'monitor-tile-top';

    const numBadge = document.createElement('span');
    numBadge.className = 'monitor-num-badge';
    numBadge.textContent = String(d.number);

    const tags = document.createElement('div');
    tags.className = 'monitor-role-tags';
    if (d.isPrimary) {
      const tag = document.createElement('span');
      tag.className = 'monitor-tag is-primary';
      tag.textContent = 'PRINCIPAL';
      tags.appendChild(tag);
    }
    if (isStage) {
      const tag = document.createElement('span');
      tag.className = `monitor-tag is-stage${isStageOpen ? ' is-live' : ''}`;
      tag.textContent = isStageOpen ? '● PROJEÇÃO' : 'PROJEÇÃO';
      tags.appendChild(tag);
    }
    if (isRetorno) {
      const tag = document.createElement('span');
      tag.className = `monitor-tag is-retorno${isRetornoOpen ? ' is-live' : ''}`;
      tag.textContent = isRetornoOpen ? '● RETORNO' : 'RETORNO';
      tags.appendChild(tag);
    }
    if (d.isDuplicate) {
      const tag = document.createElement('span');
      tag.className = 'monitor-tag is-warn';
      tag.textContent = 'DUPLICADA';
      tags.appendChild(tag);
    }

    topRow.append(numBadge, tags);

    const centerInfo = document.createElement('div');
    centerInfo.className = 'monitor-tile-info';
    const nameEl = document.createElement('strong');
    nameEl.className = 'monitor-tile-name';
    nameEl.textContent = d.shortName;

    const metaEl = document.createElement('span');
    metaEl.className = 'monitor-tile-meta';
    const connPart = d.connection && !d.shortName.includes(d.connection) ? `${d.connection} • ` : '';
    metaEl.textContent = `${connPart}${d.width}×${d.height} • ${d.refreshHz}Hz`;
    centerInfo.append(nameEl, metaEl);

    const quickRow = document.createElement('div');
    quickRow.className = 'monitor-tile-actions';

    const btnSetStage = document.createElement('button');
    btnSetStage.type = 'button';
    btnSetStage.className = `monitor-assign-btn${isStage ? ' is-active-stage' : ''}`;
    btnSetStage.textContent = isStage ? '✓ Projeção' : 'Usar p/ Projeção';
    btnSetStage.title = isStage ? 'Desvincular projeção desta tela' : `Abrir /stage na Tela ${d.number}`;
    btnSetStage.addEventListener('click', () => {
      assignDisplayToRole('stage', isStage ? '' : d.id);
    });

    const btnSetRetorno = document.createElement('button');
    btnSetRetorno.type = 'button';
    btnSetRetorno.className = `monitor-assign-btn${isRetorno ? ' is-active-retorno' : ''}`;
    btnSetRetorno.textContent = isRetorno ? '✓ Retorno' : 'Usar p/ Retorno';
    btnSetRetorno.title = isRetorno ? 'Desvincular retorno desta tela' : `Abrir /retorno na Tela ${d.number}`;
    btnSetRetorno.addEventListener('click', () => {
      assignDisplayToRole('retorno', isRetorno ? '' : d.id);
    });

    quickRow.append(btnSetStage, btnSetRetorno);
    tile.append(topRow, centerInfo, quickRow);
    canvas.appendChild(tile);
  }

  container.appendChild(canvas);
}

function renderContextualAlerts(displays, screensCfg) {
  const alertsEl = document.getElementById('displays-alerts');
  if (!alertsEl) return;
  const msgs = [];

  const stageId = screensCfg?.stage?.displayId || '';
  const retornoId = screensCfg?.retorno?.displayId || '';

  if (displays.some(d => d.isDuplicate)) {
    msgs.push({
      type: 'warn',
      text: 'Saída de vídeo duplicada detectada. Pressione Win + P no Windows e escolha "Estender" para projetar de forma independente.'
    });
  }
  if (stageId && retornoId && stageId === retornoId) {
    msgs.push({
      type: 'warn',
      text: 'Projeção (/stage) e Retorno (/retorno) estão atribuídas à mesma fonte de vídeo. Se houver outra saída HDMI/TV, selecione fontes diferentes.'
    });
  }
  if (stageId && !displays.some(d => d.id === stageId)) {
    msgs.push({
      type: 'warn',
      text: `A fonte salva para Projeção (${screensCfg.stage.displayName || stageId}) não está conectada no momento.`
    });
  }
  if (retornoId && !displays.some(d => d.id === retornoId)) {
    msgs.push({
      type: 'warn',
      text: `A fonte salva para Retorno (${screensCfg.retorno.displayName || retornoId}) não está conectada no momento.`
    });
  }
  if (displays.length === 1) {
    msgs.push({
      type: 'info',
      text: 'Apenas 1 fonte de vídeo detectada. Conecte o projetor ou TV de retorno, use Win + P → Estender e clique em "Atualizar Fontes".'
    });
  }
  if (!displayInfo.browserAvailable) {
    msgs.push({
      type: 'warn',
      text: 'Google Chrome ou Microsoft Edge não foi detectado neste computador. As telas serão abertas como abas do navegador.'
    });
  }

  alertsEl.replaceChildren();
  alertsEl.hidden = msgs.length === 0;
  for (const m of msgs) {
    const div = document.createElement('div');
    div.className = `display-alert-item is-${m.type}`;
    div.textContent = m.text;
    alertsEl.appendChild(div);
  }
}

export function renderDisplaysUi(state) {
  if (state) {
    latestStateRef = state;
    if (state.screensStatus) {
      displayInfo.openWindows = state.screensStatus;
    }
  }

  const screensCfg = latestStateRef?.config?.screens || {
    stage: { displayId: '', displayName: '', mode: 'fullscreen', autoOpen: false },
    retorno: { displayId: '', displayName: '', mode: 'fullscreen', autoOpen: false }
  };
  const openWindows = displayInfo.openWindows || {};
  const displays = displayInfo.displays || [];

  const sig = JSON.stringify({
    displays: displays.map(d => [d.id, d.number, d.width, d.height, d.isPrimary, d.isDuplicate, d.shortName, d.connection]),
    screensCfg,
    openWindows,
    browserName: displayInfo.browserName,
    browserAvailable: displayInfo.browserAvailable
  });
  if (sig === lastRenderSig) return;
  lastRenderSig = sig;

  // Badge na sidebar
  const navBadge = document.getElementById('nav-displays-badge');
  if (navBadge) {
    navBadge.textContent = String(displays.length || 0);
  }

  // Resumo no card do mapa
  const summaryEl = document.getElementById('displays-detected-summary');
  if (summaryEl) {
    const countTxt = displays.length === 1 ? '1 fonte de vídeo' : `${displays.length} fontes de vídeo`;
    const browserTxt = displayInfo.browserName ? ` • ${displayInfo.browserName}` : '';
    summaryEl.textContent = `${countTxt}${browserTxt}`;
  }

  // Mapa visual + alertas
  renderMonitorMap(displays, screensCfg, openWindows);
  renderContextualAlerts(displays, screensCfg);

  // Selects e controles de Projeção (/stage) e Retorno (/retorno)
  const selectStage = document.getElementById('select-display-stage');
  const selectRetorno = document.getElementById('select-display-retorno');
  if (document.activeElement !== selectStage) {
    populateDisplaySelect(selectStage, displays, screensCfg.stage);
  }
  if (document.activeElement !== selectRetorno) {
    populateDisplaySelect(selectRetorno, displays, screensCfg.retorno);
  }

  const modeStage = document.getElementById('select-mode-stage');
  if (modeStage && document.activeElement !== modeStage) {
    modeStage.value = screensCfg.stage?.mode || 'fullscreen';
  }
  const modeRetorno = document.getElementById('select-mode-retorno');
  if (modeRetorno && document.activeElement !== modeRetorno) {
    modeRetorno.value = screensCfg.retorno?.mode || 'fullscreen';
  }

  const autoStage = document.getElementById('check-autoopen-stage');
  if (autoStage && document.activeElement !== autoStage) {
    autoStage.checked = Boolean(screensCfg.stage?.autoOpen);
  }
  const autoRetorno = document.getElementById('check-autoopen-retorno');
  if (autoRetorno && document.activeElement !== autoRetorno) {
    autoRetorno.checked = Boolean(screensCfg.retorno?.autoOpen);
  }

  // Status pills & botões Abrir / Fechar
  const stageWin = openWindows.stage || {};
  const retornoWin = openWindows.retorno || {};

  const statusStageEl = document.getElementById('screen-status-stage');
  const btnOpenStage = document.getElementById('btn-open-stage-screen');
  const btnCloseStage = document.getElementById('btn-close-stage-screen');
  if (statusStageEl) {
    statusStageEl.textContent = stageWin.open
      ? `ABERTA • Tela ${stageWin.displayNumber || '?'}`
      : 'FECHADA';
    statusStageEl.classList.toggle('is-open', Boolean(stageWin.open));
  }
  if (btnOpenStage) {
    const needsMove = stageWin.open && screensCfg.stage?.displayId && stageWin.displayId !== screensCfg.stage.displayId;
    btnOpenStage.textContent = needsMove
      ? 'Mover para Tela Selecionada'
      : (stageWin.open ? 'Reabrir Projeção (/stage)' : 'Abrir Projeção (/stage)');
  }
  if (btnCloseStage) {
    btnCloseStage.hidden = !stageWin.open;
  }

  const statusRetornoEl = document.getElementById('screen-status-retorno');
  const btnOpenRetorno = document.getElementById('btn-open-retorno-screen');
  const btnCloseRetorno = document.getElementById('btn-close-retorno-screen');
  if (statusRetornoEl) {
    statusRetornoEl.textContent = retornoWin.open
      ? `ABERTA • Tela ${retornoWin.displayNumber || '?'}`
      : 'FECHADA';
    statusRetornoEl.classList.toggle('is-open', Boolean(retornoWin.open));
  }
  if (btnOpenRetorno) {
    const needsMove = retornoWin.open && screensCfg.retorno?.displayId && retornoWin.displayId !== screensCfg.retorno.displayId;
    btnOpenRetorno.textContent = needsMove
      ? 'Mover para Tela Selecionada'
      : (retornoWin.open ? 'Reabrir Retorno (/retorno)' : 'Abrir Retorno (/retorno)');
  }
  if (btnCloseRetorno) {
    btnCloseRetorno.hidden = !retornoWin.open;
  }

  const btnCloseAll = document.getElementById('btn-close-all-screens');
  if (btnCloseAll) {
    btnCloseAll.hidden = !stageWin.open && !retornoWin.open;
  }

  // Atualiza legendas dinâmicas na Topbar (Telas & OBS) e na subaba Retorno de Palco
  const stageDisplayObj = displays.find(d => d.id === screensCfg.stage?.displayId);
  const retornoDisplayObj = displays.find(d => d.id === screensCfg.retorno?.displayId);

  const topbarStageSub = document.getElementById('topbar-stage-sub');
  if (topbarStageSub) {
    topbarStageSub.textContent = stageDisplayObj
      ? `Abrir em ${stageDisplayObj.label} (/stage)`
      : (screensCfg.stage?.displayId
        ? `Fonte salva desconectada (${screensCfg.stage.displayName || screensCfg.stage.displayId})`
        : 'Projeção em tela cheia (/stage)');
  }

  const topbarRetornoSub = document.getElementById('topbar-retorno-sub');
  if (topbarRetornoSub) {
    topbarRetornoSub.textContent = retornoDisplayObj
      ? `Abrir em ${retornoDisplayObj.label} (/retorno)`
      : (screensCfg.retorno?.displayId
        ? `Fonte salva desconectada (${screensCfg.retorno.displayName || screensCfg.retorno.displayId})`
        : 'Tela preta com letra branca, avisos e cronômetro (/retorno)');
  }

  const retornoChip = document.getElementById('retorno-display-chip');
  if (retornoChip) {
    retornoChip.textContent = retornoDisplayObj
      ? `Fonte: Tela ${retornoDisplayObj.number} (${retornoDisplayObj.shortName})`
      : (screensCfg.retorno?.displayId
        ? 'Fonte: Tela desconectada'
        : 'Fonte: Aba do Navegador');
  }
}
