// =========================================================================
// Modais Acessíveis (Confirmação, Renomear, PIN LAN) & Toast
// =========================================================================

import { postJson } from './api.js';

let toastTimer = null;

export function showToast(msg, tone = 'info') {
  const toastEl = document.getElementById('toast');
  if (!toastEl) return;
  toastEl.textContent = String(msg || '');
  toastEl.dataset.tone = tone;
  toastEl.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    toastEl.hidden = true;
  }, tone === 'error' ? 3800 : 2400);
}

export function openConfirmDialog({ title, message, confirmLabel = 'Confirmar', danger = false }) {
  return new Promise((resolve) => {
    const backdrop = document.getElementById('studio-modal-backdrop');
    const titleEl = document.getElementById('studio-modal-title');
    const bodyEl = document.getElementById('studio-modal-body');
    const inputEl = document.getElementById('studio-modal-input');
    const okBtn = document.getElementById('studio-modal-ok');
    const cancelBtn = document.getElementById('studio-modal-cancel');
    if (!backdrop || !titleEl || !bodyEl || !okBtn || !cancelBtn) {
      resolve(true);
      return;
    }

    titleEl.textContent = title || 'Confirmar ação';
    bodyEl.textContent = message || '';
    if (inputEl) {
      inputEl.hidden = true;
      inputEl.value = '';
    }
    okBtn.textContent = confirmLabel;
    okBtn.classList.toggle('btn-danger', Boolean(danger));
    okBtn.classList.toggle('btn-primary', !danger);
    backdrop.hidden = false;
    okBtn.focus();

    const cleanup = (val) => {
      backdrop.hidden = true;
      okBtn.removeEventListener('click', onOk);
      cancelBtn.removeEventListener('click', onCancel);
      backdrop.removeEventListener('click', onBackdrop);
      document.removeEventListener('keydown', onKey);
      resolve(val);
    };
    const onOk = () => cleanup(true);
    const onCancel = () => cleanup(false);
    const onBackdrop = (ev) => { if (ev.target === backdrop) cleanup(false); };
    const onKey = (ev) => {
      if (ev.key === 'Escape') cleanup(false);
      if (ev.key === 'Enter') cleanup(true);
    };

    okBtn.addEventListener('click', onOk);
    cancelBtn.addEventListener('click', onCancel);
    backdrop.addEventListener('click', onBackdrop);
    document.addEventListener('keydown', onKey);
  });
}

export function openPromptDialog({ title, message, initialValue = '', placeholder = '', confirmLabel = 'Salvar' }) {
  return new Promise((resolve) => {
    const backdrop = document.getElementById('studio-modal-backdrop');
    const titleEl = document.getElementById('studio-modal-title');
    const bodyEl = document.getElementById('studio-modal-body');
    const inputEl = document.getElementById('studio-modal-input');
    const okBtn = document.getElementById('studio-modal-ok');
    const cancelBtn = document.getElementById('studio-modal-cancel');
    if (!backdrop || !titleEl || !bodyEl || !inputEl || !okBtn || !cancelBtn) {
      resolve(null);
      return;
    }

    titleEl.textContent = title || 'Informar valor';
    bodyEl.textContent = message || '';
    inputEl.hidden = false;
    inputEl.value = initialValue;
    inputEl.placeholder = placeholder;
    okBtn.textContent = confirmLabel;
    okBtn.classList.remove('btn-danger');
    okBtn.classList.add('btn-primary');
    backdrop.hidden = false;
    inputEl.focus();
    inputEl.select();

    const cleanup = (val) => {
      backdrop.hidden = true;
      inputEl.hidden = true;
      okBtn.removeEventListener('click', onOk);
      cancelBtn.removeEventListener('click', onCancel);
      backdrop.removeEventListener('click', onBackdrop);
      document.removeEventListener('keydown', onKey);
      resolve(val);
    };
    const onOk = () => cleanup(inputEl.value.trim());
    const onCancel = () => cleanup(null);
    const onBackdrop = (ev) => { if (ev.target === backdrop) cleanup(null); };
    const onKey = (ev) => {
      if (ev.key === 'Escape') cleanup(null);
      if (ev.key === 'Enter') cleanup(inputEl.value.trim());
    };

    okBtn.addEventListener('click', onOk);
    cancelBtn.addEventListener('click', onCancel);
    backdrop.addEventListener('click', onBackdrop);
    document.addEventListener('keydown', onKey);
  });
}

export function showPinUnlockModal() {
  const modal = document.getElementById('pin-unlock-modal');
  const form = document.getElementById('pin-unlock-form');
  const input = document.getElementById('pin-unlock-input');
  const errEl = document.getElementById('pin-unlock-error');
  if (!modal || !form || !input) return;

  modal.hidden = false;
  if (errEl) errEl.hidden = true;
  input.value = '';
  input.focus();

  if (form.dataset.bound === '1') return;
  form.dataset.bound = '1';
  form.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const pin = input.value.trim();
    if (!pin) return;
    try {
      const res = await postJson('/api/auth/pin', { pin });
      if (res.ok) {
        modal.hidden = true;
        showToast('Acesso liberado pela rede!');
      }
    } catch (err) {
      if (errEl) {
        errEl.textContent = err.message || 'PIN incorreto.';
        errEl.hidden = false;
      }
    }
  });
}
