const timerBox = document.getElementById('ret-timer-box');
const timerLabelEl = document.getElementById('ret-timer-label');
const timerValEl = document.getElementById('ret-timer-value');
const msgBanner = document.getElementById('ret-message-banner');
const msgTextEl = document.getElementById('ret-message-text');
const stageBoxEl = document.getElementById('ret-stage-box');
const currentTextEl = document.getElementById('ret-current-text');

const queryParams = new URLSearchParams(window.location.search);

function parseBoolParam(name) {
  const val = queryParams.get(name);
  if (val === '0' || val === 'false' || val === 'off') return false;
  if (val === '1' || val === 'true' || val === 'on') return true;
  return null;
}

const queryShowAlerts = parseBoolParam('alerts');
const queryShowTimer = parseBoolParam('timer');

let showAlerts = queryShowAlerts ?? true;
let showTimer = queryShowTimer ?? true;
let latestTimer = null;
let lastRenderedText = '';
let sse = null;
let watchdog = null;
let reconnectTimer = null;

function formatSignedMMSS(totalSec) {
  const neg = totalSec < 0;
  const abs = Math.abs(Math.floor(totalSec));
  const hrs = Math.floor(abs / 3600);
  const mins = Math.floor((abs % 3600) / 60);
  const secs = abs % 60;
  const body = hrs > 0
    ? `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`
    : `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  return neg ? `-${body}` : body;
}

function fitCurrentText() {
  if (!currentTextEl || !lastRenderedText) return;
  const container = stageBoxEl || currentTextEl.parentElement;
  if (!container) return;
  const maxW = container.clientWidth;
  const maxH = container.clientHeight;
  if (maxW <= 0 || maxH <= 0) return;

  currentTextEl.style.overflowWrap = 'normal';
  currentTextEl.style.wordBreak = 'normal';

  let low = 14;
  let high = 140;
  let best = low;
  while (low <= high) {
    const mid = Math.floor((low + high) / 2);
    currentTextEl.style.fontSize = `${mid}px`;
    if (currentTextEl.scrollWidth <= maxW && currentTextEl.scrollHeight <= maxH) {
      best = mid;
      low = mid + 1;
    } else {
      high = mid - 1;
    }
  }
  currentTextEl.style.fontSize = `${best}px`;

  // Fallback somente para tokens sem espaços maiores que a largura da tela mesmo na fonte mínima
  if (best === 14 && currentTextEl.scrollWidth > maxW) {
    currentTextEl.style.overflowWrap = 'break-word';
  }
}

function updateTimerDisplay() {
  if (!timerBox || !timerValEl) return;

  const timerActive = Boolean(
    latestTimer
    && (latestTimer.running || latestTimer.elapsedSec > 0 || latestTimer.remainingSec !== latestTimer.durationSec)
  );
  const shouldShow = showTimer && timerActive;
  const wasHidden = timerBox.hidden;
  timerBox.hidden = !shouldShow;

  if (wasHidden !== timerBox.hidden) {
    requestAnimationFrame(fitCurrentText);
  }
  if (!shouldShow) return;

  if (timerLabelEl) {
    const lbl = (latestTimer.label || '').trim();
    timerLabelEl.textContent = lbl;
    timerLabelEl.hidden = !lbl;
  }

  timerBox.classList.remove('is-warning', 'is-overtime');

  if (latestTimer.mode === 'countdown') {
    const rem = latestTimer.running && latestTimer.endsAt
      ? Math.ceil((latestTimer.endsAt - Date.now()) / 1000)
      : (latestTimer.remainingSec ?? 0);
    timerValEl.textContent = formatSignedMMSS(rem);
    if (rem <= 0) {
      timerBox.classList.add('is-overtime');
    } else if (rem <= 300) {
      timerBox.classList.add('is-warning');
    }
  } else {
    const elap = latestTimer.running && latestTimer.startedAt
      ? Math.max(0, Math.floor((Date.now() - latestTimer.startedAt) / 1000))
      : (latestTimer.elapsedSec || 0);
    timerValEl.textContent = formatSignedMMSS(elap);
  }
}

function renderState(payload) {
  if (!payload) return;

  const display = payload.config?.display || {};
  showAlerts = queryShowAlerts !== null ? queryShowAlerts : (display.retornoShowAlerts !== false);
  showTimer = queryShowTimer !== null ? queryShowTimer : (display.retornoShowTimer !== false);

  const mode = payload.projectionMode || (payload.blackout ? 'blackout' : 'live');
  const slide = mode === 'live' ? payload.liveSlide : null;

  // Avisos / Recados (exibidos somente se a opção estiver ativada)
  const stageMsg = payload.stageMessage;
  const slideAlert = slide?.visible && slide.alert ? slide.alert : '';
  const alertText = stageMsg?.text || slideAlert || '';
  const alertUrgent = Boolean(stageMsg?.text && stageMsg.urgent);

  if (msgBanner && msgTextEl) {
    const wasHidden = msgBanner.hidden;
    if (showAlerts && alertText) {
      msgTextEl.textContent = alertText;
      msgBanner.classList.toggle('is-urgent', alertUrgent);
      msgBanner.hidden = false;
    } else {
      msgTextEl.textContent = '';
      msgBanner.classList.remove('is-urgent');
      msgBanner.hidden = true;
    }
    if (wasHidden !== msgBanner.hidden) {
      requestAnimationFrame(fitCurrentText);
    }
  }

  // Letra atual (tela totalmente preta quando não há slide visível ou quando é aviso com avisos desativados)
  const isAnnouncementSlide = slide?.itemType === 'announcement' || slide?.itemType === 'cp_announcement';
  const curText = (slide?.visible && (!isAnnouncementSlide || showAlerts))
    ? (slide.parsed?.cleanText || '')
    : '';

  if (currentTextEl) {
    if (curText !== lastRenderedText) {
      lastRenderedText = curText;
      currentTextEl.textContent = curText;
      if (curText) {
        requestAnimationFrame(fitCurrentText);
      } else {
        currentTextEl.style.fontSize = '';
      }
    }
  }

  latestTimer = payload.stageTimer || null;
  updateTimerDisplay();
}

function resetWatchdog() {
  clearTimeout(watchdog);
  watchdog = setTimeout(() => {
    if (sse) {
      try { sse.close(); } catch { /* ignore */ }
    }
    clearTimeout(reconnectTimer);
    reconnectTimer = setTimeout(connectSse, 1500);
  }, 35000);
}

function connectSse() {
  clearTimeout(reconnectTimer);
  if (sse) {
    try { sse.close(); } catch { /* ignore */ }
  }
  const es = new EventSource('/api/events?role=confidence');
  sse = es;
  resetWatchdog();

  const onEvent = (ev) => {
    resetWatchdog();
    try {
      renderState(JSON.parse(ev.data));
    } catch {
      // ignore
    }
  };
  es.addEventListener('state', onEvent);
  es.addEventListener('slide', onEvent);
  es.addEventListener('config', onEvent);
  es.addEventListener('status', onEvent);
  es.addEventListener('ping', resetWatchdog);
  es.onerror = () => {
    if (es.readyState === EventSource.CLOSED) {
      reconnectTimer = setTimeout(connectSse, 2000);
    }
  };
}

function toggleFullscreen() {
  if (!document.fullscreenElement) {
    document.documentElement.requestFullscreen?.().catch(() => {});
  } else {
    document.exitFullscreen?.().catch(() => {});
  }
}

window.addEventListener('keydown', (e) => {
  if (e.key === 'f' || e.key === 'F') toggleFullscreen();
});
window.addEventListener('dblclick', toggleFullscreen);
window.addEventListener('resize', () => requestAnimationFrame(fitCurrentText));
window.addEventListener('orientationchange', () => setTimeout(() => requestAnimationFrame(fitCurrentText), 120));
if (typeof ResizeObserver !== 'undefined' && stageBoxEl) {
  const ro = new ResizeObserver(() => requestAnimationFrame(fitCurrentText));
  ro.observe(stageBoxEl);
}
if (document.fonts?.ready) {
  document.fonts.ready.then(() => requestAnimationFrame(fitCurrentText)).catch(() => {});
}
window.addEventListener('pagehide', () => {
  clearTimeout(watchdog);
  clearTimeout(reconnectTimer);
  if (sse) try { sse.close(); } catch { /* ignore */ }
});

setInterval(updateTimerDisplay, 500);
updateTimerDisplay();
connectSse();
