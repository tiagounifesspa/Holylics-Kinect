import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createServerApp } from '../server/index.js';
import { extractSlideFromPresentation } from '../server/holyrics-client.js';

const ROOT = process.cwd();

test('extractSlideFromPresentation extracts nextSlideText and nextSlideDescription for Confidence Monitor', () => {
  const slide = extractSlideFromPresentation({
    status: 'ok',
    data: {
      type: 'song',
      name: 'Poderoso Deus',
      slide_number: 1,
      total_slides: 2,
      slide_type: 'default',
      slides: [
        { number: 1, text: 'AO QUE ESTÁ\nASSENTADO', slide_description: 'Verso 1' },
        { number: 2, text: 'PODEROSO DEUS\nREI DOS REIS', slide_description: 'Refrão' }
      ]
    }
  });
  assert.equal(slide.text, 'AO QUE ESTÁ\nASSENTADO');
  assert.equal(slide.nextSlideText, 'PODEROSO DEUS\nREI DOS REIS');
  assert.equal(slide.nextSlideDescription, 'Refrão');
});

test('Retorno de Palco (/retorno), stage message, sermon timer, F8/F9/F10 projection modes, Standby countdown, QR overlay, Logo, Media rename/delete, and Backup export/import work end-to-end', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'hkl-bcast-'));
  const pubDir = path.join(tmpDir, 'public');
  fs.mkdirSync(path.join(pubDir, 'backgrounds'), { recursive: true });
  fs.mkdirSync(path.join(pubDir, 'retorno'), { recursive: true });
  fs.copyFileSync(path.join(ROOT, 'public', 'retorno', 'index.html'), path.join(pubDir, 'retorno', 'index.html'));

  const app = createServerApp({
    configPath: path.join(tmpDir, 'config.json'),
    publicDir: pubDir,
    startPoller: false
  });
  const { port } = await app.start(0);
  const base = `http://127.0.0.1:${port}`;

  try {
    // 1. /retorno serves minimalist pure black & white Confidence Monitor HTML
    const retRes = await fetch(`${base}/retorno`);
    assert.equal(retRes.status, 200);
    const retHtml = await retRes.text();
    assert.match(retHtml, /Retorno de Palco/i);
    assert.match(retHtml, /ret-current-text/);
    assert.match(retHtml, /ret-message-banner/);
    assert.match(retHtml, /ret-timer-box/);
    assert.doesNotMatch(retHtml, /ret-tally|ret-song-meta|ret-clock-value|ret-next-text|ret-footer/);

    // 1b. Retorno CSS uses pure black (#000000) background, pure white (#ffffff) text, and never splits words mid-word
    const retCss = fs.readFileSync(path.join(ROOT, 'public', 'retorno', 'retorno.css'), 'utf8');
    assert.match(retCss, /--ret-bg:\s*#000000/i);
    assert.match(retCss, /--ret-text:\s*#ffffff/i);
    assert.match(retCss, /word-break:\s*normal/i);
    assert.doesNotMatch(retCss, /word-break:\s*break-word/i);

    // 1c. Toggle options for Retorno alerts & timer persist in config.display
    let cfgRes = await fetch(`${base}/api/config`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ display: { retornoShowAlerts: false, retornoShowTimer: false } })
    });
    let cfgData = await cfgRes.json();
    assert.equal(cfgData.state.config.display.retornoShowAlerts, false);
    assert.equal(cfgData.state.config.display.retornoShowTimer, false);

    cfgRes = await fetch(`${base}/api/config`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ display: { retornoShowAlerts: true, retornoShowTimer: true } })
    });
    cfgData = await cfgRes.json();
    assert.equal(cfgData.state.config.display.retornoShowAlerts, true);
    assert.equal(cfgData.state.config.display.retornoShowTimer, true);

    // 2. Private stage message & sermon timer
    let r = await fetch(`${base}/api/stage/message`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: '5 minutos para encerrar', urgent: true })
    });
    let data = await r.json();
    assert.equal(data.state.stageMessage.text, '5 minutos para encerrar');
    assert.equal(data.state.stageMessage.urgent, true);

    r = await fetch(`${base}/api/stage/timer`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'start', mode: 'countdown', durationSec: 1200, label: 'Palavra' })
    });
    data = await r.json();
    assert.equal(data.state.stageTimer.running, true);
    assert.equal(data.state.stageTimer.durationSec, 1200);
    assert.equal(data.state.stageTimer.label, 'Palavra');
    assert.ok(data.state.stageTimer.endsAt > Date.now());

    // 3. F8 (blackout), F9 (standby-logo), F10 (clear-text) projection modes
    await fetch(`${base}/api/webhook/slide`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: 'SANTO', nextSlideText: 'DIGNO É O CORDEIRO', title: 'Santo', visible: true })
    });

    for (const mode of ['blackout', 'standby-logo', 'clear-text']) {
      r = await fetch(`${base}/api/projection-mode`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mode })
      });
      data = await r.json();
      assert.equal(data.state.projectionMode, mode);
      assert.equal(data.state.blackout, true);
      assert.equal(data.state.liveSlide.visible, false);
      assert.equal(data.state.pendingSlide.nextSlideText, 'DIGNO É O CORDEIRO');
    }

    r = await fetch(`${base}/api/projection-mode`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ mode: 'live' })
    });
    data = await r.json();
    assert.equal(data.state.projectionMode, 'live');
    assert.equal(data.state.blackout, false);
    assert.equal(data.state.liveSlide.visible, true);

    // 4. Standby countdown & QR overlay
    r = await fetch(`${base}/api/standby/countdown`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'start', durationSec: 300, label: 'Culto começa em' })
    });
    data = await r.json();
    assert.equal(data.state.standbyCountdown.running, true);

    r = await fetch(`${base}/api/stage/qr`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ visible: true, label: 'Ofertas', text: 'Escaneie para contribuir', url: 'https://igreja.local/pix' })
    });
    data = await r.json();
    assert.equal(data.state.activeQrOverlay.visible, true);
    assert.equal(data.state.activeQrOverlay.label, 'Ofertas');

    // 5. Church Logo upload & delete
    const validPng = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d]);
    r = await fetch(`${base}/api/logo/upload?filename=logo.png`, {
      method: 'POST',
      headers: { 'Content-Type': 'image/png' },
      body: validPng
    });
    data = await r.json();
    assert.equal(r.status, 200);
    assert.match(data.logoUrl, /^\/backgrounds\/brand\/church-logo-/);

    r = await fetch(`${base}/api/logo/delete`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
    data = await r.json();
    assert.equal(data.state.config.display.standbyLogoUrl, '');

    // 6. Media upload -> rename -> delete
    const fakeMp4 = Buffer.from([0x00, 0x00, 0x00, 0x18, 0x66, 0x74, 0x79, 0x70, 0x6d, 0x70, 0x34, 0x32]);
    r = await fetch(`${base}/api/backgrounds/upload?filename=clip-teste.mp4`, {
      method: 'POST',
      headers: { 'Content-Type': 'video/mp4' },
      body: fakeMp4
    });
    data = await r.json();
    assert.equal(data.file, 'clip-teste.mp4');

    r = await fetch(`${base}/api/backgrounds/rename`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ file: 'clip-teste.mp4', newName: 'Fundo Novo Culto' })
    });
    data = await r.json();
    assert.equal(r.status, 200);
    assert.equal(data.file, 'fundo-novo-culto.mp4');

    r = await fetch(`${base}/api/backgrounds/${encodeURIComponent('fundo-novo-culto.mp4')}`, { method: 'DELETE' });
    data = await r.json();
    assert.equal(r.status, 200);
    assert.equal(data.deleted, 'fundo-novo-culto.mp4');
    assert.equal(data.state.backgrounds.includes('fundo-novo-culto.mp4'), false);

    // 7. Backup export & import
    const exportRes = await fetch(`${base}/api/config/export`);
    assert.equal(exportRes.status, 200);
    const exported = await exportRes.json();
    assert.equal(exported.version, 2);
    assert.equal(exported.holyrics, undefined);

    exported.display.verticalAlign = 'top';
    exported.display.performanceMode = true;
    const importRes = await fetch(`${base}/api/config/import`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ backup: exported })
    });
    const imported = await importRes.json();
    assert.equal(imported.ok, true);
    assert.equal(imported.state.config.display.verticalAlign, 'top');
    assert.equal(imported.state.config.display.performanceMode, true);
  } finally {
    await app.stop();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
