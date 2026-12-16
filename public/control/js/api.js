// =========================================================================
// Holyrics Kinetic Studio — Camada de Transporte HTTP & Throttle Seguro
// =========================================================================

let onPinRequiredHandler = null;
let onLatencyHandler = null;

export function setApiHooks({ onPinRequired, onLatency } = {}) {
  if (typeof onPinRequired === 'function') onPinRequiredHandler = onPinRequired;
  if (typeof onLatency === 'function') onLatencyHandler = onLatency;
}

async function parseResponseJson(res) {
  const text = await res.text();
  if (!text) return {};
  try {
    return JSON.parse(text);
  } catch {
    return { ok: false, error: `Resposta inválida do servidor (HTTP ${res.status})` };
  }
}

export async function postJson(url, body = {}) {
  const t0 = performance.now();
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  });
  const elapsed = Math.max(1, Math.round(performance.now() - t0));
  onLatencyHandler?.(elapsed);
  const data = await parseResponseJson(res);
  if (res.status === 401 && data?.code === 'PIN_REQUIRED') {
    onPinRequiredHandler?.();
    throw new Error(data.error || 'PIN de operador necessário');
  }
  if (!res.ok) {
    throw new Error(data?.error || `Erro HTTP ${res.status}`);
  }
  return data;
}

export async function deleteJson(url) {
  const res = await fetch(url, { method: 'DELETE' });
  const data = await parseResponseJson(res);
  if (res.status === 401 && data?.code === 'PIN_REQUIRED') {
    onPinRequiredHandler?.();
    throw new Error(data.error || 'PIN de operador necessário');
  }
  if (!res.ok) {
    throw new Error(data?.error || `Erro HTTP ${res.status}`);
  }
  return data;
}

export function uploadBinaryWithProgress(url, blob, contentType, onProgress) {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', url, true);
    if (contentType) {
      xhr.setRequestHeader('Content-Type', contentType);
    }
    xhr.upload.onprogress = (ev) => {
      if (ev.lengthComputable && typeof onProgress === 'function') {
        onProgress(Math.round((ev.loaded / ev.total) * 100));
      }
    };
    xhr.onload = () => {
      let data = {};
      try {
        data = xhr.responseText ? JSON.parse(xhr.responseText) : {};
      } catch {
        data = { ok: false, error: `Erro HTTP ${xhr.status}` };
      }
      if (xhr.status === 401 && data?.code === 'PIN_REQUIRED') {
        onPinRequiredHandler?.();
        reject(new Error(data.error || 'PIN de operador necessário'));
        return;
      }
      if (xhr.status >= 200 && xhr.status < 300) {
        resolve(data);
      } else {
        reject(new Error(data?.error || `Falha no envio (HTTP ${xhr.status})`));
      }
    };
    xhr.onerror = () => reject(new Error('Falha de rede durante o upload.'));
    xhr.send(blob);
  });
}

export function createLiveThrottle(fn, delayMs = 65) {
  let timer = null;
  let lastArgs = null;
  const wrapped = (...args) => {
    lastArgs = args;
    if (timer) return;
    timer = setTimeout(() => {
      timer = null;
      const callArgs = lastArgs;
      lastArgs = null;
      fn(...callArgs);
    }, delayMs);
  };
  wrapped.cancel = () => {
    if (timer) {
      clearTimeout(timer);
      timer = null;
    }
    lastArgs = null;
  };
  wrapped.flush = (...args) => {
    wrapped.cancel();
    return fn(...args);
  };
  return wrapped;
}
