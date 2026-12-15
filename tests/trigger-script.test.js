import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';

test('holyrics-kinetic-trigger.js starts with function scriptAction(obj) { for Holyrics Save validator and registers JSLib listeners cleanly', () => {
  const code = fs.readFileSync(path.join(process.cwd(), 'holyrics-scripts', 'holyrics-kinetic-trigger.js'), 'utf8');
  assert.ok(code.startsWith('function scriptAction(obj) {'), 'Holyrics Save button requires script to start with function scriptAction(obj) {');
  const listeners = [];
  const requests = [];

  const mockH = {
    log: () => {},
    removeTriggerListener: () => {},
    addTriggerListener: (def) => { listeners.push(def); return def.id; },
    hly: (action, input) => {
      assert.equal(action, 'GetCurrentPresentation');
      assert.equal(input.include_slides, true);
      return {
        status: 'ok',
        data: {
          type: 'song', name: 'Meia-Noite', slide_number: 1, total_slides: 2, slide_type: 'default',
          slides: [{ number: 1, text: 'COM A CHAMA\nACESA', slide_description: 'Refrão' }]
        }
      };
    },
    apiRequestAsync: (target, req) => { requests.push({ target, req }); }
  };

  const sandbox = { h: mockH };
  vm.runInNewContext(code, sandbox);
  assert.equal(typeof sandbox.scriptAction, 'function', 'Holyrics requires global function scriptAction(obj)');

  // Invoking scriptAction(obj) registers all listeners without ReferenceError
  sandbox.scriptAction({});
  assert.ok(listeners.some(l => l.when === 'displaying' && l.item === 'any_song_slide'));
  assert.ok(listeners.some(l => l.when === 'closing' && l.item === 'any_song'));
  assert.ok(listeners.some(l => l.when === 'displaying' && l.item === 'f10'));

  const initialRequests = requests.length;
  const songListener = listeners.find(l => l.when === 'displaying' && l.item === 'any_song_slide');
  songListener.action({});
  assert.equal(requests.length, initialRequests + 1);
  assert.equal(requests.at(-1).req.type, 'POST');
  assert.equal(requests.at(-1).req.data.text, 'COM A CHAMA\nACESA');
  assert.equal(requests.at(-1).req.data.visible, true);

  const closeListener = listeners.find(l => l.when === 'closing' && l.item === 'any_song');
  closeListener.action({});
  assert.equal(requests.at(-1).req.data.visible, false);

  // Bible verse listeners are registered cleanly (without invalid any_verse_slide)
  assert.ok(listeners.some(l => l.when === 'displaying' && l.item === 'any_verse'));
  assert.ok(listeners.some(l => l.when === 'closing' && l.item === 'any_verse'));
  assert.equal(listeners.some(l => l.item === 'any_verse_slide'), false);
});

test('holyrics-kinetic-trigger.js captures Bible verses via GetCPInfo fallback when GetCurrentPresentation is empty', () => {
  const code = fs.readFileSync(path.join(process.cwd(), 'holyrics-scripts', 'holyrics-kinetic-trigger.js'), 'utf8');
  const listeners = [];
  const requests = [];

  const mockH = {
    log: () => {},
    removeTriggerListener: () => {},
    addTriggerListener: (def) => { listeners.push(def); return def.id; },
    hly: (action) => {
      if (action === 'GetCurrentPresentation') {
        return { status: 'ok', data: null };
      }
      if (action === 'GetCPInfo') {
        return {
          status: 'ok',
          data: { show: true, text: 'João 3:16 - Porque Deus tanto amou o mundo.' }
        };
      }
      return { status: 'ok', data: null };
    },
    apiRequestAsync: (target, req) => { requests.push({ target, req }); }
  };

  const sandbox = { h: mockH };
  vm.runInNewContext(code, sandbox);
  sandbox.scriptAction({});

  const verseListener = listeners.find(l => l.when === 'displaying' && l.item === 'any_verse');
  verseListener.action({});
  assert.equal(requests.at(-1).req.data.visible, true);
  assert.equal(requests.at(-1).req.data.itemType, 'bible');
  assert.match(requests.at(-1).req.data.text, /Jo[ãa]o 3:16/);
});

test('holyrics-kinetic-trigger.js performs full 1-click handshake when invoked from Holyrics button', () => {
  const code = fs.readFileSync(path.join(process.cwd(), 'holyrics-scripts', 'holyrics-kinetic-trigger.js'), 'utf8');
  const requests = [];
  const logs = [];

  const mockH = {
    log: (msg) => logs.push(msg),
    removeTriggerListener: () => {},
    addTriggerListener: () => {},
    hly: () => ({ status: 'ok', data: null }),
    apiRequestAsync: (target, req, cb) => {
      requests.push({ target, req });
      if (typeof cb === 'function') cb({ ok: true }, null);
    }
  };

  const sandbox = { h: mockH };
  vm.runInNewContext(code, sandbox);
  const result = sandbox.scriptAction({});

  assert.match(String(result), /Conectado/i);
  const handshakeReq = requests.find(r => r.target.endsWith('/api/holyrics/handshake'));
  assert.ok(handshakeReq, 'must send handshake to /api/holyrics/handshake on button click');
  assert.equal(handshakeReq.req.type, 'POST');
  assert.equal(handshakeReq.req.data.source, 'holyrics-button');
  assert.ok(logs.some(l => /Conectado ao Holyrics Kinetic Studio/i.test(l)));
});

test('iniciar.bat has no unescaped parentheses inside echo lines within for-blocks', () => {
  const bat = fs.readFileSync(path.join(process.cwd(), 'iniciar.bat'), 'utf8');
  const forBlockMatch = bat.match(/for\s+\/f[\s\S]*?\(\r?\n([\s\S]*?)\r?\n\)/i);
  assert.ok(forBlockMatch, 'expected for /f port-cleanup block in iniciar.bat');
  for (const line of forBlockMatch[1].split(/\r?\n/)) {
    if (/^\s*echo\b/i.test(line)) {
      assert.doesNotMatch(line, /[()]/, `unescaped parenthesis in batch echo breaks cmd.exe: ${line}`);
    }
  }
});

function assertPureEs5(code, label) {
  const withoutComments = code
    .replace(/\/\/[^\n]*/g, '')
    .replace(/\/\*[\s\S]*?\*\//g, '');
  assert.doesNotMatch(withoutComments, /\b(const|let)\s+[a-zA-Z_$]/, `${label} must be ECMA 5.1 (no const/let)`);
  assert.doesNotMatch(withoutComments, /=>/, `${label} must be ECMA 5.1 (no arrow functions)`);
  assert.doesNotMatch(withoutComments, /`/, `${label} must be ECMA 5.1 (no template literals)`);
}

test('holyrics-kinetic-startup.js starts with function onstart() { for Holyrics Startup runner, registers JSLib triggers, retries handshake, and is pure ECMA 5.1', () => {
  const code = fs.readFileSync(path.join(process.cwd(), 'holyrics-scripts', 'holyrics-kinetic-startup.js'), 'utf8');
  assert.ok(code.startsWith('function onstart() {'), 'Holyrics Startup requires script to define function onstart() {');
  assertPureEs5(code, 'holyrics-kinetic-startup.js');

  const listeners = [];
  const requests = [];
  const timers = [];
  let handshakeAttempts = 0;

  const mockH = {
    log: () => {},
    removeTriggerListener: () => {},
    addTriggerListener: (def) => { listeners.push(def); return def.id; },
    setTimeout: (fn, ms) => { timers.push({ fn, ms }); },
    hly: (action) => {
      if (action === 'GetCurrentPresentation') {
        return {
          status: 'ok',
          data: {
            type: 'song', name: 'Poderoso Deus', slide_number: 1, total_slides: 1, slide_type: 'default',
            slides: [{ number: 1, text: 'PODEROSO DEUS', slide_description: 'Refrão' }]
          }
        };
      }
      return { status: 'ok', data: null };
    },
    apiRequestAsync: (target, req, cb) => {
      requests.push({ target, req });
      if (target.endsWith('/api/holyrics/handshake')) {
        handshakeAttempts += 1;
        if (handshakeAttempts === 1) {
          cb(null, 'Connection refused');
          return;
        }
        cb({ ok: true }, null);
      }
    }
  };

  // Simulates Holyrics Startup runner invoking onstart() after evaluating the file
  const result = vm.runInNewContext(`${code}\nonstart();`, { h: mockH });
  assert.match(String(result), /Startup/i);

  // Listeners registered immediately on startup without requiring scriptAction() call
  assert.ok(listeners.some(l => l.id === 'hkl_song_slide' && l.when === 'displaying' && l.item === 'any_song_slide'));
  assert.ok(listeners.some(l => l.id === 'hkl_verse_display' && l.when === 'displaying' && l.item === 'any_verse'));
  assert.ok(listeners.some(l => l.id === 'hkl_f10' && l.when === 'displaying' && l.item === 'f10'));

  // First handshake failed -> scheduled retry via h.setTimeout
  assert.equal(handshakeAttempts, 1);
  assert.equal(timers.length, 1);
  assert.equal(requests[0].req.data.source, 'holyrics-startup');

  // Execute scheduled retry -> succeeds and pushes current slide
  timers[0].fn();
  assert.equal(handshakeAttempts, 2);
  const slidePush = requests.find(r => r.target.endsWith('/api/webhook/slide'));
  assert.ok(slidePush, 'startup must sync active slide once handshake succeeds');
  assert.equal(slidePush.req.data.text, 'PODEROSO DEUS');
});

test('holyrics-kinetic-control.js starts with function scriptAction(obj) {, uses h.itemChooser for Blackout/Scenes/Background, and is pure ECMA 5.1', () => {
  const code = fs.readFileSync(path.join(process.cwd(), 'holyrics-scripts', 'holyrics-kinetic-control.js'), 'utf8');
  assert.ok(code.startsWith('function scriptAction(obj) {'), 'Holyrics button validator requires function scriptAction(obj) {');
  assertPureEs5(code, 'holyrics-kinetic-control.js');

  const sampleState = {
    blackout: false,
    hasLiveOverrides: true,
    config: {
      activeProfileId: 'adoracao',
      display: { background: 'custom-media' },
      profiles: [
        { id: 'adoracao', name: 'Adoração Profunda' },
        { id: 'animada', name: 'Louvor Animado' }
      ]
    }
  };

  function runWithChoice(chooseFn) {
    const calls = [];
    let capturedOptions = null;
    const mockH = {
      log: () => {},
      apiRequest: (target, req) => {
        calls.push({ target, req, sync: true });
        if (target.endsWith('/api/state')) {
          return JSON.stringify(sampleState);
        }
        return { ok: true };
      },
      apiRequestAsync: (target, req, cb) => {
        calls.push({ target, req, sync: false });
        if (typeof cb === 'function') cb({ ok: true }, null);
      },
      itemChooser: (title, opts) => {
        capturedOptions = opts;
        return chooseFn(opts, title);
      }
    };
    const sandbox = { h: mockH };
    vm.runInNewContext(code, sandbox);
    const result = sandbox.scriptAction({});
    return { calls, capturedOptions, result };
  }

  // 1. Toggle Blackout ON
  const r1 = runWithChoice((opts) => opts.find(o => o.action === 'blackout'));
  assert.ok(r1.capturedOptions.some(o => o.action === 'profile' && o.profileId === 'animada'));
  const blackoutCall = r1.calls.find(c => c.target.endsWith('/api/blackout'));
  assert.ok(blackoutCall);
  assert.equal(blackoutCall.req.data.enabled, true);

  // 2. Activate a Scene/Profile
  const r2 = runWithChoice((opts) => opts.find(o => o.action === 'profile' && o.profileId === 'animada'));
  const profCall = r2.calls.find(c => c.target.endsWith('/api/profiles/activate'));
  assert.ok(profCall);
  assert.equal(profCall.req.data.profileId, 'animada');

  // 3. Cancel dialog (returns null) -> sends no mutation POST
  const r3 = runWithChoice(() => null);
  assert.equal(r3.result, 'Cancelado');
  assert.equal(r3.calls.filter(c => c.req.type === 'POST').length, 0);
});

test('Windows silent unified launcher files exist and reference launcher script cleanly', () => {
  const root = process.cwd();
  const openBat = fs.readFileSync(path.join(root, 'Abrir Holyrics + Kinetic.bat'), 'utf8');
  const stopBat = fs.readFileSync(path.join(root, 'Encerrar Kinetic (Segundo Plano).bat'), 'utf8');
  const ps1 = fs.readFileSync(path.join(root, 'launcher', 'start-holyrics-kinetic.ps1'), 'utf8');

  assert.match(openBat, /start-holyrics-kinetic\.ps1/);
  assert.match(stopBat, /-StopOnly/);
  assert.match(ps1, /-WindowStyle Hidden/);
  assert.match(ps1, /Holyrics\.exe/);
  assert.match(ps1, /\/api\/state/);
});

test('startup and trigger scripts handle empty Nashorn Java List with slide_number > 0 without IndexOutOfBoundsException when projecting Bible verses', () => {
  // Simulates Java ArrayList in Nashorn: throws IndexOutOfBoundsException on out-of-bounds bracket or .get() access
  function makeJavaList(items) {
    const target = {
      size: () => items.length,
      get: (idx) => {
        if (idx < 0 || idx >= items.length) {
          throw new Error(`java.lang.IndexOutOfBoundsException: Index: ${idx}, Size: ${items.length}`);
        }
        return items[idx];
      },
      length: items.length
    };
    return new Proxy(target, {
      get(obj, prop) {
        if (typeof prop === 'string' && /^\d+(\.\d+)?$/.test(prop)) {
          const idx = Number(prop);
          if (idx < 0 || idx >= items.length) {
            throw new Error(`java.lang.IndexOutOfBoundsException: Index: ${prop}, Size: ${items.length}`);
          }
          return items[idx];
        }
        return obj[prop];
      }
    });
  }

  for (const scriptFile of ['holyrics-kinetic-startup.js', 'holyrics-kinetic-trigger.js']) {
    const code = fs.readFileSync(path.join(process.cwd(), 'holyrics-scripts', scriptFile), 'utf8');
    const listeners = [];
    const requests = [];
    const logs = [];

    const mockH = {
      log: (msg) => logs.push(String(msg)),
      removeTriggerListener: () => {},
      addTriggerListener: (def) => { listeners.push(def); return def.id; },
      hly: (action) => {
        if (action === 'GetCurrentPresentation') {
          return {
            status: 'ok',
            data: {
              type: 'verse',
              name: 'Salmos 23:4',
              slide_number: 4.0,
              total_slides: 6,
              slide_type: 'default',
              slides: makeJavaList([])
            }
          };
        }
        if (action === 'GetCPInfo') {
          return {
            status: 'ok',
            data: {
              show: true,
              text: 'Ainda que eu ande pelo vale da sombra da morte, não temerei mal algum.'
            }
          };
        }
        return { status: 'ok', data: null };
      },
      apiRequestAsync: (target, req, cb) => {
        requests.push({ target, req });
        if (typeof cb === 'function') cb({ ok: true }, null);
      }
    };

    const runner = scriptFile.includes('startup') ? `${code}\nonstart();` : `${code}\nscriptAction({});`;
    vm.runInNewContext(runner, { h: mockH });

    const verseListener = listeners.find(l => l.when === 'displaying' && l.item === 'any_verse');
    assert.ok(verseListener, `${scriptFile} must register any_verse listener`);
    verseListener.action({});

    assert.equal(
      logs.some(l => /IndexOutOfBoundsException|Erro ao ler/i.test(l)),
      false,
      `${scriptFile} must not throw IndexOutOfBoundsException: ${logs.join(' | ')}`
    );
    const slidePush = requests.filter(r => r.target.endsWith('/api/webhook/slide')).at(-1);
    assert.ok(slidePush, `${scriptFile} must push Bible slide via GetCPInfo fallback`);
    assert.equal(slidePush.req.data.visible, true);
    assert.equal(slidePush.req.data.itemType, 'bible');
    assert.equal(slidePush.req.data.title, 'Salmos 23:4');
    assert.match(slidePush.req.data.text, /vale da sombra da morte/);
  }
});
