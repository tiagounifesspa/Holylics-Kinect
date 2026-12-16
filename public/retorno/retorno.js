const tallyEl = document.getElementById('ret-tally');
const songMetaEl = document.getElementById('ret-song-meta');
const timerBox = document.getElementById('ret-timer-box');
const timerLabelEl = document.getElementById('ret-timer-label');
const timerValEl = document.getElementById('ret-timer-value');
const clockValEl = document.getElementById('ret-clock-value');
const msgBanner = document.getElementById('ret-message-banner');
const msgTextEl = document.getElementById('ret-message-text');
const sectionBadge = document.getElementById('ret-section-badge');
const currentTextEl = document.getElementById('ret-current-text');
const nextBadge = document.getElementById('ret-next-badge');
const nextTextEl = document.getElementById('ret-next-text');
const connIndicator = document.getElementById('ret-conn-indicator');

let latestTimer = null;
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

function updateClockAndTimer() {
  const now = new Date();
  if (clockValEl) {
    clockValEl.textContent = now.toLocaleTimeString('pt-BR', { hour12: false });
  }
  if (!latestTimer || !timerBox || !timerValEl) return;

  const shouldShow = latestTimer.running || latestTimer.elapsedSec > 0 || (latestTimer.remainingSec !== latestTimer.durationSec);
  timerBox.hidden = !shouldShow;
  if (!shouldShow) return;

  if (timerLabelEl) timerLabelEl.textContent = latestTimer.label || 'TEMPO';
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

function fitBlockFont(el, minPx, maxPx) {
  if (!el || el.classList.contains('is-empty')) return;
  let low = minPx;
  let high = maxPx;
  let best = minPx;
  while (low <= high) {
    const mid = Math.floor((low + high) / 2);
    el.style.fontSize = `${mid}px`;
    if (el.scrollHeight <= el.clientHeight + 2 && el.scrollWidth <= el.clientWidth + 2) {
      best = mid;
      low = mid + 1;
    } else {
      high = mid - 1;
    }
  }
  el.style.fontSize = `${best}px`;
}

function renderState(payload) {
  if (!payload) return;
  const mode = payload.projectionMode || (payload.blackout ? 'blackout' : 'live');
  const slide = mode === 'live' ? payload.liveSlide : payload.pendingSlide;

  if (tallyEl) {
    tallyEl.className = 'ret-tally';
    if (mode === 'blackout') {
      tallyEl.textContent = 'BLACKOUT (F8)';
      tallyEl.classList.add('is-blackout');
    } else if (mode === 'standby-logo') {
      tallyEl.textContent = 'STANDBY (F9)';
      tallyEl.classList.add('is-standby');
    } else if (mode === 'clear-text') {
      tallyEl.textContent = 'TELA LIMPA (F10)';
      tallyEl.classList.add('is-clear');
    } else if (slide?.visible) {
      tallyEl.textContent = 'NO AR';
      tallyEl.classList.add('is-live');
    } else {
      tallyEl.textContent = 'LIVRE';
    }
  }

  if (songMetaEl) {
    const parts = [];
    if (slide?.title) parts.push(slide.title);
    if (slide?.slideNumber > 0) {
      parts.push(slide.totalSlides > 0 ? `Slide ${slide.slideNumber}/${slide.totalSlides}` : `Slide ${slide.slideNumber}`);
    }
    songMetaEl.textContent = parts.length > 0 ? parts.join(' • ') : 'Nenhum slide em exibição';
  }

  // Private stage message
  const msg = payload.stageMessage;
  if (msgBanner && msgTextEl) {
    if (msg?.text) {
      msgTextEl.textContent = msg.text;
      msgBanner.classList.toggle('is-urgent', Boolean(msg.urgent));
      msgBanner.hidden = false;
    } else {
      msgBanner.hidden = true;
    }
  }

  // Current slide text
  const curText = slide?.visible ? (slide.parsed?.cleanText || '') : '';
  if (currentTextEl) {
    if (curText) {
      currentTextEl.textContent = curText;
      currentTextEl.classList.remove('is-empty');
      requestAnimationFrame(() => fitBlockFont(currentTextEl, 24, 92));
    } else {
      currentTextEl.style.fontSize = '';
      currentTextEl.textContent = mode === 'blackout'
        ? 'Projeção em Blackout (F8)'
        : (mode === 'standby-logo' ? 'Standby / Logo no telão (F9)' : 'Aguardando próximo slide...');
      currentTextEl.classList.add('is-empty');
    }
  }

  if (sectionBadge) {
    if (slide?.visible && slide.slideDescription) {
      sectionBadge.textContent = slide.slideDescription;
      sectionBadge.hidden = false;
    } else {
      sectionBadge.hidden = true;
    }
  }

  // Next slide text
  const nextText = slide?.nextSlideText || '';
  if (nextTextEl) {
    if (nextText) {
      nextTextEl.textContent = nextText;
      nextTextEl.classList.remove('is-empty');
      requestAnimationFrame(() => fitBlockFont(nextTextEl, 18, 56));
    } else {
      nextTextEl.style.fontSize = '';
      nextTextEl.textContent = curText ? 'Fim da sequência / aguardando próximo slide' : '—';
      nextTextEl.classList.add('is-empty');
    }
  }
  if (nextBadge) {
    if (slide?.nextSlideDescription) {
      nextBadge.textContent = slide.nextSlideDescription;
      nextBadge.hidden = false;
    } else {
      nextBadge.hidden = true;
    }
  }

  latestTimer = payload.stageTimer || null;
  updateClockAndTimer();

  if (connIndicator) {
    const conn = payload.connectionStatus;
    connIndicator.textContent = conn?.state === 'connected'
      ? `Retorno Conectado • ${conn.message || 'Holyrics ativo'}`
      : 'Retorno Conectado ao servidor Kinetic';
  }
}

function resetWatchdog() {
  clearTimeout(watchdog);
  watchdog = setTimeout(() => {
    if (connIndicator) connIndicator.textContent = 'Reconectando ao servidor...';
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
    if (connIndicator) connIndicator.textContent = 'Conexão instável — reconectando...';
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
window.addEventListener('resize', () => {
  requestAnimationFrame(() => {
    fitBlockFont(currentTextEl, 24, 92);
    fitBlockFont(nextTextEl, 18, 56);
  });
});
window.addEventListener('pagehide', () => {
  clearTimeout(watchdog);
  clearTimeout(reconnectTimer);
  if (sse) try { sse.close(); } catch { /* ignore */ }
});

setInterval(updateClockAndTimer, 500);
updateClockAndTimer();
connectSse();
