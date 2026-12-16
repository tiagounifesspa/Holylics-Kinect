import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createServerApp } from '../server/index.js';
import { renderQrSvgString } from '../public/shared/qr-svg.js';

test('Offline QR SVG generator produces crisp valid SVG for local URLs and links without dependencies', () => {
  const svg = renderQrSvgString('http://192.168.1.10:3456/control');
  assert.ok(svg.startsWith('<svg '));
  assert.ok(svg.includes('<path d="M'));
  assert.ok(svg.endsWith('</svg>'));
});

test('Ecosystem features: upload magic-bytes rejection, Setlist, Quick Alerts, Stream Deck /api/quick/*, SSE role telemetry, and LAN PIN config', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'hkl-eco-'));
  const pubDir = path.join(tmpDir, 'public');
  fs.mkdirSync(path.join(pubDir, 'backgrounds'), { recursive: true });

  const app = createServerApp({
    configPath: path.join(tmpDir, 'config.json'),
    publicDir: pubDir,
    startPoller: false
  });
  const { port } = await app.start(0);
  const base = `http://127.0.0.1:${port}`;
  const sseCtrl = new AbortController();

  try {
    // 1. Magic-bytes validation rejects fake .mp4 text file
    let r = await fetch(`${base}/api/backgrounds/upload?filename=spoofed.mp4`, {
      method: 'POST',
      headers: { 'Content-Type': 'video/mp4' },
      body: Buffer.from('THIS IS NOT AN MP4 FILE AT ALL')
    });
    assert.equal(r.status, 400);

    // 2. Setlist & Quick Alerts persistence
    r = await fetch(`${base}/api/setlist`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        setlist: [
          { title: 'Poderoso Deus', profileId: 'adoracao' },
          { title: 'Meia-Noite', profileId: 'animada' }
        ]
      })
    });
    let data = await r.json();
    assert.equal(data.state.config.setlist.length, 2);
    assert.equal(data.state.config.setlist[0].title, 'Poderoso Deus');

    r = await fetch(`${base}/api/quick-alerts`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        quickAlerts: [{ label: 'Estacionamento', text: 'Placa ABC-1234', qrUrl: '' }]
      })
    });
    data = await r.json();
    assert.equal(data.state.config.quickAlerts.length, 1);

    // 3. Stream Deck / Bitfocus Companion /api/quick/* routes
    r = await fetch(`${base}/api/quick/blackout`);
    data = await r.json();
    assert.equal(data.state.projectionMode, 'blackout');

    r = await fetch(`${base}/api/quick/live`);
    data = await r.json();
    assert.equal(data.state.projectionMode, 'live');

    r = await fetch(`${base}/api/quick/theme/esmeralda-editorial`);
    data = await r.json();
    assert.equal(data.state.config.activeProfileId, 'esmeralda-editorial');

    r = await fetch(`${base}/api/quick/timer/toggle`);
    data = await r.json();
    assert.equal(data.state.stageTimer.running, true);

    // 4. Real SSE client role telemetry (confidence monitor connection counted accurately)
    const sseRes = await fetch(`${base}/api/events?role=confidence`, { signal: sseCtrl.signal });
    const reader = sseRes.body.getReader();
    await reader.read();
    const stateWithClient = await (await fetch(`${base}/api/state`)).json();
    assert.equal(stateWithClient.clientsSummary.confidence, 1);
    assert.ok(stateWithClient.clientsSummary.total >= 1);

    // 5. Optional LAN PIN activation (redacted in public state; localhost remains authorized)
    r = await fetch(`${base}/api/security/pin`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ enabled: true, pin: '4321' })
    });
    data = await r.json();
    assert.equal(r.status, 200);
    assert.equal(data.state.config.security.lanPinEnabled, true);
    assert.equal(data.state.config.security.hasPin, true);
    assert.equal(data.state.config.security.lanPinHash, undefined);

    const authStatus = await (await fetch(`${base}/api/auth/status`)).json();
    assert.equal(authStatus.lanPinEnabled, true);
    assert.equal(authStatus.isLocal, true);
    assert.equal(authStatus.authorized, true);

    // Wrong PIN returns 401; right PIN returns 200 + Set-Cookie
    const wrongPin = await fetch(`${base}/api/auth/pin`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pin: '0000' })
    });
    assert.equal(wrongPin.status, 401);

    const rightPin = await fetch(`${base}/api/auth/pin`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pin: '4321' })
    });
    assert.equal(rightPin.status, 200);
    assert.match(rightPin.headers.get('set-cookie') || '', /hkl_pin=/);
  } finally {
    sseCtrl.abort();
    await app.stop();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
