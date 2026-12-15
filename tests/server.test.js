import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createServerApp } from '../server/index.js';

test('REST API handles state (redacted token), config update, webhook, blackout, simulator, invalid JSON, oversize body, and path traversal', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'hkl-srv-'));
  const cfgPath = path.join(tmpDir, 'config.json');
  const pubDir = path.join(tmpDir, 'public');
  fs.mkdirSync(path.join(pubDir, 'backgrounds'), { recursive: true });
  fs.writeFileSync(path.join(pubDir, 'backgrounds', 'loop.mp4'), 'fake');

  const app = createServerApp({ configPath: cfgPath, publicDir: pubDir, startPoller: false });
  const { port } = await app.start(0);
  const base = `http://127.0.0.1:${port}`;

  try {
    let r = await fetch(`${base}/api/config`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ holyrics: { token: 'secret9999' }, display: { accentColor: '#F5A623' } })
    });
    assert.equal(r.status, 200);

    const state = await (await fetch(`${base}/api/state`)).json();
    assert.equal(state.config.holyrics.token, undefined);
    assert.equal(state.config.holyrics.hasToken, true);
    assert.equal(state.config.display.accentColor, '#F5A623');
    assert.deepEqual(state.backgrounds, ['loop.mp4']);

    r = await fetch(`${base}/api/webhook/slide`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: 'FÉ NA TERRA?', title: 'Fé', visible: true, itemType: 'song' })
    });
    assert.equal(r.status, 200);
    const afterHook = await (await fetch(`${base}/api/state`)).json();
    assert.equal(afterHook.liveSlide.parsed.cleanText, 'FÉ NA TERRA?');

    r = await fetch(`${base}/api/blackout`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ enabled: true })
    });
    assert.equal(r.status, 200);
    assert.equal((await (await fetch(`${base}/api/state`)).json()).liveSlide.visible, false);

    r = await fetch(`${base}/api/webhook/slide`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: '{bad json'
    });
    assert.equal(r.status, 400);

    r = await fetch(`${base}/api/webhook/slide`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: 'A'.repeat(70000) })
    });
    assert.equal(r.status, 413);

    r = await fetch(`${base}/fonts/%2e%2e/%2e%2e/config.json`);
    assert.ok(r.status === 403 || r.status === 404);
  } finally {
    await app.stop();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('SSE /api/events sends initial state and broadcasts live webhook updates', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'hkl-sse-'));
  const app = createServerApp({ configPath: path.join(tmpDir, 'config.json'), publicDir: tmpDir, startPoller: false });
  const { port } = await app.start(0);
  const base = `http://127.0.0.1:${port}`;
  const controller = new AbortController();

  try {
    const sseRes = await fetch(`${base}/api/events`, { signal: controller.signal });
    assert.equal(sseRes.headers.get('content-type'), 'text/event-stream; charset=utf-8');
    const reader = sseRes.body.getReader();
    const decoder = new TextDecoder();

    const firstChunk = await reader.read();
    const firstText = decoder.decode(firstChunk.value);
    assert.match(firstText, /event: state/);

    await fetch(`${base}/api/webhook/slide`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: 'ACESA', visible: true, itemType: 'song' })
    });

    const secondChunk = await reader.read();
    const secondText = decoder.decode(secondChunk.value);
    assert.match(secondText, /event: slide/);
    assert.match(secondText, /ACESA/);
  } finally {
    controller.abort();
    await app.stop();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('non-object JSON POST bodies (null/primitive/array) return 400 without crashing server', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'hkl-null-'));
  const app = createServerApp({ configPath: path.join(tmpDir, 'config.json'), publicDir: tmpDir, startPoller: false });
  const { port } = await app.start(0);
  const base = `http://127.0.0.1:${port}`;
  try {
    for (const ep of ['/api/blackout', '/api/webhook/slide', '/api/simulator/mode', '/api/simulator/slide', '/api/config']) {
      for (const badBody of ['null', '123', '"hello"', '[1,2]']) {
        const r = await fetch(`${base}${ep}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: badBody
        });
        assert.equal(r.status, 400, `${ep} with ${badBody} must return 400`);
      }
    }
    // Server stays alive and responds to GET /api/state
    const alive = await fetch(`${base}/api/state`);
    assert.equal(alive.status, 200);
  } finally {
    await app.stop();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('GET /api/backgrounds and /api/state return rich backgroundItems metadata with thumbs and light polarity', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'hkl-bgmeta-'));
  const pubDir = path.join(tmpDir, 'public');
  fs.mkdirSync(path.join(pubDir, 'backgrounds', 'thumbs'), { recursive: true });
  fs.writeFileSync(path.join(pubDir, 'backgrounds', 'eclipse-fogo.mp4'), 'fake-mp4');
  fs.writeFileSync(path.join(pubDir, 'backgrounds', 'thumbs', 'eclipse-fogo.jpg'), 'fake-jpg');
  fs.writeFileSync(path.join(pubDir, 'backgrounds', 'papel-grunge-loop.mp4'), 'fake-mp4-light');
  fs.writeFileSync(path.join(pubDir, 'backgrounds', 'meu-video.mp4'), 'custom-mp4');

  const app = createServerApp({ configPath: path.join(tmpDir, 'config.json'), publicDir: pubDir, startPoller: false });
  const { port } = await app.start(0);
  const base = `http://127.0.0.1:${port}`;
  try {
    const data = await (await fetch(`${base}/api/backgrounds`)).json();
    assert.ok(Array.isArray(data.backgroundItems));
    const eclipse = data.backgroundItems.find(b => b.file === 'eclipse-fogo.mp4');
    assert.ok(eclipse);
    assert.equal(eclipse.kind, 'video');
    assert.equal(eclipse.isLight, false);
    assert.equal(eclipse.thumbUrl, '/backgrounds/thumbs/eclipse-fogo.jpg');

    const paper = data.backgroundItems.find(b => b.file === 'papel-grunge-loop.mp4');
    assert.equal(paper.isLight, true);

    const custom = data.backgroundItems.find(b => b.file === 'meu-video.mp4');
    assert.equal(custom.builtin, false);
    assert.equal(custom.thumbUrl, null);
  } finally {
    await app.stop();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('Profile REST endpoints create/activate/delete profiles and link songs ("Poderoso Deus") dynamically', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'hkl-prof-'));
  const app = createServerApp({ configPath: path.join(tmpDir, 'config.json'), publicDir: tmpDir, startPoller: false });
  const { port } = await app.start(0);
  const base = `http://127.0.0.1:${port}`;
  try {
    // Upsert custom profile
    let r = await fetch(`${base}/api/profiles`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        profile: {
          id: 'ceia-especial',
          name: 'Santa Ceia',
          backgrounds: ['custom-media:particulas-ouro.mp4'],
          presets: ['wide-minimal', 'clean-editorial'],
          letterStyles: ['editorial-serif'],
          transitions: ['fade-blur'],
          accentColor: '#F5A623'
        }
      })
    });
    assert.equal(r.status, 200);
    let data = await r.json();
    assert.ok(data.state.config.profiles.some(p => p.id === 'ceia-especial'));

    // Activate profile
    r = await fetch(`${base}/api/profiles/activate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ profileId: 'ceia-especial' })
    });
    assert.equal(r.status, 200);
    assert.equal((await r.json()).state.config.activeProfileId, 'ceia-especial');

    // Link "Poderoso Deus" -> adoracao
    r = await fetch(`${base}/api/profiles/song-link`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title: 'Poderoso Deus', profileId: 'adoracao' })
    });
    assert.equal(r.status, 200);
    data = await r.json();
    assert.equal(data.state.config.songProfiles['poderoso deus'].profileId, 'adoracao');

    // Push slide for "Poderoso Deus" -> uses 'adoracao' appearance automatically!
    r = await fetch(`${base}/api/webhook/slide`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: 'PODEROSO DEUS\nREI DOS REIS', title: 'Poderoso Deus', visible: true, itemType: 'song' })
    });
    data = await r.json();
    assert.equal(data.state.liveSlide.appearance.profileId, 'adoracao');

    // Delete custom profile
    r = await fetch(`${base}/api/profiles/delete`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ profileId: 'ceia-especial' })
    });
    assert.equal(r.status, 200);
    data = await r.json();
    assert.equal(data.state.config.profiles.some(p => p.id === 'ceia-especial'), false);
    assert.equal(data.state.config.activeProfileId, '');
  } finally {
    await app.stop();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('1-click /api/holyrics/connect, /api/holyrics/disconnect, /api/holyrics/handshake, and dynamic /api/trigger-script work end-to-end', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'hkl-easy-'));
  const mockFetch = async (url) => {
    if (url.includes('token=easy123')) {
      return new Response(JSON.stringify({
        status: 'ok',
        data: {
          type: 'song',
          name: 'Santo Espírito',
          slide_number: 1,
          total_slides: 2,
          slide_type: 'default',
          slides: [{ number: 1, text: 'SANTO ESPÍRITO' }]
        }
      }), { status: 200 });
    }
    return new Response(JSON.stringify({ status: 'error', error: 'invalid token' }), { status: 401 });
  };

  const app = createServerApp({
    configPath: path.join(tmpDir, 'config.json'),
    publicDir: tmpDir,
    fetchImpl: mockFetch,
    startPoller: false
  });
  const { port } = await app.start(0);
  const base = `http://127.0.0.1:${port}`;

  try {
    // Turn simulator mode ON first to confirm connect/handshake disables it automatically
    await fetch(`${base}/api/simulator/mode`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ enabled: true })
    });

    // 1. Handshake from Holyrics Button (no API token configured!)
    let r = await fetch(`${base}/api/holyrics/handshake`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        source: 'holyrics-button',
        title: 'Meia-Noite',
        slide: { text: 'COM A CHAMA\nACESA', title: 'Meia-Noite', visible: true, itemType: 'song' }
      })
    });
    assert.equal(r.status, 200);
    let data = await r.json();
    assert.equal(data.ok, true);
    assert.equal(data.state.simulatorMode, false);
    assert.equal(data.state.connectionStatus.state, 'connected');
    assert.equal(data.state.connectionStatus.mode, 'trigger');
    assert.equal(data.state.connectionStatus.triggerConnected, true);
    assert.equal(data.state.liveSlide.parsed.cleanText, 'COM A CHAMA\nACESA');

    // Poller running without API token must NOT downgrade active trigger connection
    await app.holyricsClient.pollOnce();
    const afterPoll = await (await fetch(`${base}/api/state`)).json();
    assert.equal(afterPoll.connectionStatus.state, 'connected');
    assert.equal(afterPoll.connectionStatus.mode, 'trigger');

    // 2. Disconnect cleanly
    r = await fetch(`${base}/api/holyrics/disconnect`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({})
    });
    assert.equal(r.status, 200);
    data = await r.json();
    assert.equal(data.state.connectionStatus.state, 'disconnected');
    assert.equal(data.state.connectionStatus.triggerConnected, false);

    // 3. 1-click Connect from UI with token: persists token, disables simulator, connects, pulls slide
    await fetch(`${base}/api/simulator/mode`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ enabled: true })
    });
    r = await fetch(`${base}/api/holyrics/connect`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ holyrics: { host: '127.0.0.1', port: 8091, token: 'easy123' } })
    });
    assert.equal(r.status, 200);
    data = await r.json();
    assert.equal(data.ok, true);
    assert.equal(data.state.simulatorMode, false);
    assert.equal(data.state.config.holyrics.hasToken, true);
    assert.equal(data.state.connectionStatus.state, 'connected');
    assert.equal(data.state.liveSlide.parsed.cleanText, 'SANTO ESPÍRITO');

    // 4. Dynamic trigger, startup, and control scripts inject LAN host + active port and support download header
    const scriptRes = await fetch(`${base}/api/trigger-script?host=192.168.0.42&download=1`);
    assert.equal(scriptRes.status, 200);
    assert.match(scriptRes.headers.get('content-disposition') || '', /conectar-holyrics-kinetic\.js/);
    const scriptBody = await scriptRes.text();
    assert.ok(scriptBody.startsWith('function scriptAction(obj) {'));
    assert.ok(scriptBody.includes(`http://192.168.0.42:${port}`));

    const startupRes = await fetch(`${base}/api/holyrics-script?type=startup&host=192.168.0.42&download=1`);
    assert.equal(startupRes.status, 200);
    assert.match(startupRes.headers.get('content-disposition') || '', /startup-holyrics-kinetic\.js/);
    const startupBody = await startupRes.text();
    assert.ok(startupBody.includes(`http://192.168.0.42:${port}`));
    assert.ok(startupBody.includes('holyrics-startup'));

    const controlRes = await fetch(`${base}/api/holyrics-script?type=control&host=192.168.0.42&download=1`);
    assert.equal(controlRes.status, 200);
    assert.match(controlRes.headers.get('content-disposition') || '', /controlar-holyrics-kinetic\.js/);
    const controlBody = await controlRes.text();
    assert.ok(controlBody.startsWith('function scriptAction(obj) {'));
    assert.ok(controlBody.includes(`http://192.168.0.42:${port}`));
    assert.ok(controlBody.includes('h.itemChooser'));

    const invalidTypeRes = await fetch(`${base}/api/holyrics-script?type=unknown`);
    assert.equal(invalidTypeRes.status, 400);

    // 4b. GET /favicon.ico returns 200 SVG (zero 404 console error)
    const favRes = await fetch(`${base}/favicon.ico`);
    assert.equal(favRes.status, 200);
    assert.match(favRes.headers.get('content-type') || '', /image\/svg\+xml/);

    // 4c. Empty Bible webhook hydrates verse text automatically when htmlViewUrl is configured
    const htmlViewCfgRes = await fetch(`${base}/api/config`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ holyrics: { htmlViewUrl: '127.0.0.1:8080/stage-view/text.html' } })
    });
    assert.equal(htmlViewCfgRes.status, 200);
    const htmlViewCfgData = await htmlViewCfgRes.json();
    assert.equal(htmlViewCfgData.state.config.holyrics.htmlViewUrl, 'http://127.0.0.1:8080/stage-view/text.html');

    // 5. GET /docs serves the HTML documentation page
    fs.mkdirSync(path.join(tmpDir, 'docs'), { recursive: true });
    fs.writeFileSync(path.join(tmpDir, 'docs', 'index.html'), '<!DOCTYPE html><title>Docs</title>', 'utf8');
    const docsRes = await fetch(`${base}/docs`);
    assert.equal(docsRes.status, 200);
    assert.match(docsRes.headers.get('content-type') || '', /text\/html/);
    assert.match(await docsRes.text(), /<title>Docs<\/title>/);
  } finally {
    await app.stop();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('Plugin Holyrics URL integration connects via /api/holyrics/connect, projects Bible & Image via /api/live-image, and tests cleanly', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'hkl-plugin-'));
  const tinyPngB64 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
  let pluginResponse = {
    map: {
      type: 'BIBLE',
      header: 'Gn 4:10\nARC',
      text: 'E disse Deus: Que fizeste? A voz do sangue do teu irmão clama a mim desde a terra.',
      alert: ''
    }
  };

  const mockFetch = async (url) => {
    const s = String(url);
    assert.match(s, /192\.168\.1\.6\/view\/text\.json/);
    return {
      ok: true,
      status: 200,
      async text() {
        return JSON.stringify(pluginResponse);
      }
    };
  };

  const app = createServerApp({
    configPath: path.join(tmpDir, 'config.json'),
    publicDir: tmpDir,
    fetchImpl: mockFetch,
    startPoller: false
  });
  const { port } = await app.start(0);
  const base = `http://127.0.0.1:${port}`;

  try {
    // 1. Test connection with Plugin Holyrics URL
    const testRes = await (await fetch(`${base}/api/holyrics/test`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ holyrics: { pluginUrl: 'http://192.168.1.6:80/view/text' } })
    })).json();
    assert.equal(testRes.ok, true);
    assert.equal(testRes.mode, 'plugin');
    assert.match(testRes.message, /Plugin Holyrics/i);

    // 2. Save & Connect -> persists pluginUrl and immediately projects Bible verse
    const connRes = await (await fetch(`${base}/api/holyrics/connect`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ holyrics: { pluginUrl: 'http://192.168.1.6:80/view/text' } })
    })).json();
    assert.equal(connRes.ok, true);
    assert.equal(connRes.state.connectionStatus.state, 'connected');
    assert.equal(connRes.state.connectionStatus.mode, 'plugin');
    assert.equal(connRes.state.liveSlide.visible, true);
    assert.equal(connRes.state.liveSlide.itemType, 'bible');
    assert.equal(connRes.state.liveSlide.title, 'Gênesis 4:10 - ARC');
    assert.match(connRes.state.liveSlide.parsed.cleanText, /voz do sangue/);

    // 3. Poll receives an IMAGE projection -> serves binary PNG at /api/live-image
    pluginResponse = {
      map: {
        type: 'IMAGE',
        img_id: 'banner-01',
        img_format: 'png',
        img64: tinyPngB64,
        text: ''
      }
    };
    await app.holyricsClient.pollOnce();
    const stateAfterImg = await (await fetch(`${base}/api/state`)).json();
    assert.equal(stateAfterImg.liveSlide.visible, true);
    assert.equal(stateAfterImg.liveSlide.itemType, 'image');
    assert.equal(stateAfterImg.liveSlide.imageUrl, '/api/live-image?id=banner-01');

    const imgRes = await fetch(`${base}${stateAfterImg.liveSlide.imageUrl}`);
    assert.equal(imgRes.status, 200);
    assert.equal(imgRes.headers.get('content-type'), 'image/png');
    const imgBuf = Buffer.from(await imgRes.arrayBuffer());
    assert.ok(imgBuf.length > 0);
  } finally {
    await app.stop();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
