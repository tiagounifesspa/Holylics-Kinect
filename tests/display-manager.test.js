import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { EventEmitter } from 'node:events';
import {
  mapOutputTechnology,
  normalizeDisplays,
  resetChromiumWindowPlacement,
  buildChromiumLaunchArgs,
  createDisplayManager
} from '../server/display-manager.js';
import { createConfigStore } from '../server/config-store.js';
import { createServerApp } from '../server/index.js';

const ROOT = process.cwd();

function createMockChild(pid) {
  const emitter = new EventEmitter();
  emitter.pid = pid;
  emitter.killed = false;
  emitter.kill = () => {
    emitter.killed = true;
    emitter.emit('exit', 0);
  };
  return emitter;
}

test('mapOutputTechnology and normalizeDisplays sort displays deterministically and build readable labels', () => {
  assert.equal(mapOutputTechnology(5), 'HDMI');
  assert.equal(mapOutputTechnology(10), 'DisplayPort');
  assert.equal(mapOutputTechnology(2147483648), 'Tela Interna');
  assert.equal(mapOutputTechnology(0), 'VGA');
  assert.equal(mapOutputTechnology(-1), 'Saída de Vídeo');

  const normalized = normalizeDisplays([
    {
      DeviceName: '\\\\.\\DISPLAY3',
      Primary: false,
      X: 3840,
      Y: 0,
      Width: 1280,
      Height: 720,
      FriendlyName: 'TV PALCO',
      OutputTechnology: 5,
      RefreshHz: 60
    },
    {
      DeviceName: '\\\\.\\DISPLAY1',
      Primary: true,
      X: 0,
      Y: 0,
      Width: 1920,
      Height: 1080,
      FriendlyName: '',
      OutputTechnology: 2147483648,
      RefreshHz: 60
    },
    {
      DeviceName: '\\\\.\\DISPLAY2',
      Primary: false,
      X: 1920,
      Y: 0,
      Width: 1920,
      Height: 1080,
      FriendlyName: 'EPSON PROJETOR',
      OutputTechnology: 5,
      RefreshHz: 60,
      IsDuplicate: true
    }
  ]);

  assert.equal(normalized.length, 3);
  assert.equal(normalized[0].number, 1);
  assert.equal(normalized[0].id, '\\\\.\\DISPLAY1');
  assert.equal(normalized[0].isPrimary, true);
  assert.equal(normalized[0].shortName, 'Tela Interna');
  assert.match(normalized[0].label, /Tela 1 — Tela Interna \(1920×1080\)/);

  assert.equal(normalized[1].number, 2);
  assert.equal(normalized[1].id, '\\\\.\\DISPLAY2');
  assert.equal(normalized[1].connection, 'HDMI');
  assert.equal(normalized[1].isDuplicate, true);
  assert.match(normalized[1].label, /Tela 2 — EPSON PROJETOR \(HDMI • 1920×1080\)/);

  assert.equal(normalized[2].number, 3);
  assert.equal(normalized[2].id, '\\\\.\\DISPLAY3');
  assert.match(normalized[2].label, /Tela 3 — TV PALCO \(HDMI • 1280×720\)/);
});

test('resetChromiumWindowPlacement removes stale window_placement and buildChromiumLaunchArgs targets exact display bounds', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'hkl-disp-prof-'));
  try {
    const defDir = path.join(tmpDir, 'Default');
    fs.mkdirSync(defDir, { recursive: true });
    const prefsPath = path.join(defDir, 'Preferences');
    fs.writeFileSync(prefsPath, JSON.stringify({
      browser: {
        window_placement: { left: 0, top: 0, right: 1920, bottom: 1080 },
        window_placement_popup: { left: 10, top: 10 },
        otherFlag: true
      }
    }), 'utf8');

    const cleaned = resetChromiumWindowPlacement(tmpDir);
    assert.equal(cleaned, true);
    const updated = JSON.parse(fs.readFileSync(prefsPath, 'utf8'));
    assert.equal(updated.browser.window_placement, undefined);
    assert.equal(updated.browser.window_placement_popup, undefined);
    assert.equal(updated.browser.otherFlag, true);

    const argsFs = buildChromiumLaunchArgs({
      url: 'http://127.0.0.1:3456/stage',
      display: { x: -1920, y: 0, width: 1920, height: 1080, workX: -1920, workY: 0, workWidth: 1920, workHeight: 1040 },
      mode: 'fullscreen',
      profileDir: tmpDir
    });
    assert.ok(argsFs.includes(`--user-data-dir=${tmpDir}`));
    assert.ok(argsFs.includes('--app=http://127.0.0.1:3456/stage'));
    assert.ok(argsFs.includes('--window-position=-1920,0'));
    assert.ok(argsFs.includes('--window-size=1920,1080'));
    assert.ok(argsFs.includes('--start-fullscreen'));
    assert.ok(argsFs.includes('--autoplay-policy=no-user-gesture-required'));

    const argsWin = buildChromiumLaunchArgs({
      url: 'http://127.0.0.1:3456/retorno',
      display: { x: 1920, y: 0, width: 1280, height: 720, workX: 1920, workY: 0, workWidth: 1280, workHeight: 680 },
      mode: 'windowed',
      profileDir: tmpDir
    });
    assert.ok(argsWin.includes('--app=http://127.0.0.1:3456/retorno'));
    assert.ok(!argsWin.includes('--start-fullscreen'));
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('config-store persists and sanitizes screens.stage and screens.retorno video source assignments', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'hkl-cfg-scr-'));
  try {
    const cfgPath = path.join(tmpDir, 'config.json');
    const store = createConfigStore(cfgPath);
    const initial = store.load();
    assert.equal(initial.screens.stage.displayId, '');
    assert.equal(initial.screens.stage.mode, 'fullscreen');
    assert.equal(initial.screens.retorno.displayId, '');
    assert.equal(initial.screens.retorno.autoOpen, false);

    store.update({
      screens: {
        stage: { displayId: '\\\\.\\DISPLAY2', displayName: 'Tela 2 — Projetor', mode: 'fullscreen', autoOpen: true },
        retorno: { displayId: '\\\\.\\DISPLAY3', displayName: 'Tela 3 — TV Palco', mode: 'windowed', autoOpen: false }
      }
    });

    const reloaded = createConfigStore(cfgPath).load();
    assert.equal(reloaded.screens.stage.displayId, '\\\\.\\DISPLAY2');
    assert.equal(reloaded.screens.stage.displayName, 'Tela 2 — Projetor');
    assert.equal(reloaded.screens.stage.mode, 'fullscreen');
    assert.equal(reloaded.screens.stage.autoOpen, true);
    assert.equal(reloaded.screens.retorno.displayId, '\\\\.\\DISPLAY3');
    assert.equal(reloaded.screens.retorno.mode, 'windowed');

    // Invalid mode falls back cleanly
    store.update({ screens: { stage: { mode: 'invalid-mode' } } });
    assert.equal(store.get().screens.stage.mode, 'fullscreen');
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('display-manager & HTTP API detect video sources, assign and open /stage and /retorno on chosen monitors, identify, and close cleanly', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'hkl-disp-api-'));
  const pubDir = path.join(tmpDir, 'public');
  fs.mkdirSync(path.join(pubDir, 'backgrounds'), { recursive: true });

  const mockDisplays = [
    { DeviceName: '\\\\.\\DISPLAY1', Primary: true, X: 0, Y: 0, Width: 1920, Height: 1080, FriendlyName: '', OutputTechnology: 2147483648, RefreshHz: 60 },
    { DeviceName: '\\\\.\\DISPLAY2', Primary: false, X: 1920, Y: 0, Width: 1920, Height: 1080, FriendlyName: 'EPSON PROJETOR', OutputTechnology: 5, RefreshHz: 60 },
    { DeviceName: '\\\\.\\DISPLAY3', Primary: false, X: 3840, Y: 0, Width: 1280, Height: 720, FriendlyName: 'TV RETORNO', OutputTechnology: 5, RefreshHz: 60 }
  ];

  const spawnedCalls = [];
  let nextPid = 41000;

  const app = createServerApp({
    configPath: path.join(tmpDir, 'config.json'),
    publicDir: pubDir,
    startPoller: false,
    displayManagerOptions: {
      platform: 'win32',
      probeImpl: async () => mockDisplays,
      findBrowserImpl: () => ({ executablePath: 'C:\\Fake\\chrome.exe', name: 'Google Chrome' }),
      spawnImpl: (exe, args) => {
        const child = createMockChild(nextPid++);
        spawnedCalls.push({ exe, args, child });
        return child;
      }
    }
  });

  const { port } = await app.start(0);
  const base = `http://127.0.0.1:${port}`;

  try {
    // 1. GET /api/displays lists all 3 video sources
    let res = await fetch(`${base}/api/displays?refresh=1`);
    assert.equal(res.status, 200);
    let data = await res.json();
    assert.equal(data.ok, true);
    assert.equal(data.displays.length, 3);
    assert.equal(data.browserAvailable, true);
    assert.equal(data.browserName, 'Google Chrome');
    assert.equal(data.displays[1].id, '\\\\.\\DISPLAY2');
    assert.equal(data.displays[2].id, '\\\\.\\DISPLAY3');

    // 2. Without assigned displayId, opening returns browser-tab fallback
    res = await fetch(`${base}/api/screens/open`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ role: 'stage' })
    });
    data = await res.json();
    assert.equal(res.status, 200);
    assert.equal(data.launchMode, 'browser-tab');
    assert.equal(spawnedCalls.length, 0);

    // 3. Save video source assignments for /stage (Monitor 2) and /retorno (Monitor 3)
    res = await fetch(`${base}/api/config`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        screens: {
          stage: { displayId: '\\\\.\\DISPLAY2', displayName: 'Tela 2 — EPSON PROJETOR (HDMI • 1920×1080)', mode: 'fullscreen' },
          retorno: { displayId: '\\\\.\\DISPLAY3', displayName: 'Tela 3 — TV RETORNO (HDMI • 1280×720)', mode: 'fullscreen' }
        }
      })
    });
    data = await res.json();
    assert.equal(res.status, 200);
    assert.equal(data.state.config.screens.stage.displayId, '\\\\.\\DISPLAY2');
    assert.equal(data.state.config.screens.retorno.displayId, '\\\\.\\DISPLAY3');

    // 4. Open both screens on their respective video sources
    res = await fetch(`${base}/api/screens/open`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ role: 'both' })
    });
    data = await res.json();
    assert.equal(res.status, 200);
    assert.equal(data.ok, true);
    assert.equal(spawnedCalls.length, 2);

    // Stage launched on DISPLAY2 (1920,0) with /stage URL
    assert.ok(spawnedCalls[0].args.includes(`--app=http://127.0.0.1:${port}/stage`));
    assert.ok(spawnedCalls[0].args.includes('--window-position=1920,0'));
    assert.ok(spawnedCalls[0].args.includes('--window-size=1920,1080'));
    assert.ok(spawnedCalls[0].args.includes('--start-fullscreen'));

    // Retorno launched on DISPLAY3 (3840,0) with /retorno URL
    assert.ok(spawnedCalls[1].args.includes(`--app=http://127.0.0.1:${port}/retorno`));
    assert.ok(spawnedCalls[1].args.includes('--window-position=3840,0'));
    assert.ok(spawnedCalls[1].args.includes('--window-size=1280,720'));
    assert.ok(spawnedCalls[1].args.includes('--start-fullscreen'));

    assert.equal(data.state.screensStatus.stage.open, true);
    assert.equal(data.state.screensStatus.stage.displayNumber, 2);
    assert.equal(data.state.screensStatus.retorno.open, true);
    assert.equal(data.state.screensStatus.retorno.displayNumber, 3);

    // 5. Identify displays endpoint succeeds and returns all 3 monitors
    res = await fetch(`${base}/api/displays/identify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{}'
    });
    data = await res.json();
    assert.equal(res.status, 200);
    assert.equal(data.ok, true);
    assert.equal(data.identifiedCount, 3);

    // 6. Close retorno only -> stage remains open
    res = await fetch(`${base}/api/screens/close`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ role: 'retorno' })
    });
    data = await res.json();
    assert.equal(res.status, 200);
    assert.equal(spawnedCalls[1].child.killed, true);
    assert.equal(data.state.screensStatus.retorno.open, false);
    assert.equal(data.state.screensStatus.stage.open, true);

    // 7. Requesting a disconnected display returns clear 400 DISPLAY_NOT_FOUND
    res = await fetch(`${base}/api/screens/open`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ role: 'retorno', displayId: '\\\\.\\DISPLAY99' })
    });
    data = await res.json();
    assert.equal(res.status, 400);
    assert.equal(data.code, 'DISPLAY_NOT_FOUND');

    // 8. Close both cleans up stage too
    res = await fetch(`${base}/api/screens/close`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ role: 'both' })
    });
    data = await res.json();
    assert.equal(res.status, 200);
    assert.equal(spawnedCalls[0].child.killed, true);
    assert.equal(data.state.screensStatus.stage.open, false);
  } finally {
    await app.stop();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('real Windows display probe runs cleanly and returns at least 1 display on Windows hosts', async (t) => {
  if (process.platform !== 'win32') {
    t.skip('Windows-only hardware display probe test');
    return;
  }
  const dm = createDisplayManager();
  const info = await dm.listDisplays({ refresh: true });
  assert.equal(info.supported, true);
  assert.ok(Array.isArray(info.displays));
  assert.ok(info.displays.length >= 1, 'should detect at least 1 active video output on Windows');
  assert.ok(info.displays[0].width >= 320);
  assert.ok(info.displays[0].height >= 240);
  assert.equal(info.displays[0].number, 1);
});

test('control panel exposes Holyrics-style Video Sources UI for choosing /stage and /retorno monitors', () => {
  const html = fs.readFileSync(path.join(ROOT, 'public', 'control', 'index.html'), 'utf8');
  const css = fs.readFileSync(path.join(ROOT, 'public', 'control', 'control.css'), 'utf8');
  const displaysJs = fs.readFileSync(path.join(ROOT, 'public', 'control', 'js', 'displays.js'), 'utf8');
  const controlJs = fs.readFileSync(path.join(ROOT, 'public', 'control', 'control.js'), 'utf8');

  assert.ok(html.includes('data-tab="displays"'), 'sidebar must include displays tab');
  assert.ok(html.includes('data-panel="displays"'), 'studio must include displays panel');
  assert.match(html, /id="displays-map-stage"/);
  assert.match(html, /id="btn-identify-displays"/);
  assert.match(html, /id="btn-refresh-displays"/);
  assert.match(html, /id="select-display-stage"/);
  assert.match(html, /id="select-display-retorno"/);
  assert.match(html, /id="btn-open-stage-screen"/);
  assert.match(html, /id="btn-open-retorno-screen"/);
  assert.match(html, /id="btn-topbar-open-stage"/);
  assert.match(html, /id="btn-topbar-open-retorno"/);
  assert.match(html, /id="btn-retorno-open-configured"/);
  assert.doesNotMatch(html, /https?:\/\//i, 'control HTML must not contain external HTTP URLs');

  assert.match(css, /\.display-monitor-tile/);
  assert.match(css, /\.displays-spatial-canvas/);
  assert.match(displaysJs, /\/api\/displays/);
  assert.match(displaysJs, /\/api\/displays\/identify/);
  assert.match(displaysJs, /\/api\/screens\/open/);
  assert.match(displaysJs, /\/api\/screens\/close/);
  assert.match(controlJs, /initDisplaysModule/);
  assert.match(controlJs, /renderDisplaysUi/);
});
