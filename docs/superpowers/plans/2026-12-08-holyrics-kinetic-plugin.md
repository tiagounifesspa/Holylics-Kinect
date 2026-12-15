# Holyrics Kinetic Lyrics Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a zero-dependency local Node.js plugin/module integrated with Holyrics (API Server v2.21.0+ and JSLib Trigger) that renders live projected worship lyrics with 60fps kinetic typography inspired by `exemplo1.mp4`, controllable via a PT-BR web dashboard and compatible with both full-screen projectors and transparent OBS/vMix Browser Sources.

**Architecture:** A native `node:http` server (`0.0.0.0:3456`) orchestrates a Holyrics API Server poller (`GetCurrentPresentation` with `include_slides: true` + optional `GetCPInfo`), an instant Webhook endpoint (`POST /api/webhook/slide`) fed by a Holyrics `JSLib` trigger script, a slide parser/auto-reflow + kinetic style engine, and a state manager with latched blackout and polling/webhook reconciliation. Live state changes stream over Server-Sent Events (`GET /api/events`) to `/stage` (60fps renderer with bundled offline PT-BR `.woff2` fonts and 4 background modes) and `/control` (PT-BR operator panel with live preview and built-in simulator).

**Tech Stack:** Node.js v20+ (ES Modules, zero external npm dependencies, `node:test` + `node:assert/strict`), Vanilla HTML5 / CSS3 / ES Modules, bundled `.woff2` open-source Latin-Extended fonts, Holyrics API-Server (`v2.21.0+`) & JSLib (`h`).

**Spec:** `docs/superpowers/specs/2026-12-08-holyrics-kinetic-plugin-design.md`

## Global Constraints

- Runtime: Node.js v20+ (`v20.18.3` installed); zero external npm dependencies in server or client runtime.
- Offline operation: all fonts bundled locally in `public/fonts/` (`.woff2`) with verified PT-BR Latin-Extended diacritics (`Á À Â Ã É Ê Í Ó Ô Õ Ú Ç`); no runtime CDN calls.
- User-facing UI, diagnostics, and documentation (`README.md`, `/control`, test connection messages) must be in Brazilian Portuguese (`PT-BR`).
- Network binding: `0.0.0.0` (default port `3456`), supporting same-PC and church LAN access; raw Holyrics API token must never be returned by `GET /api/state`.
- Target Holyrics contract: `POST /api/GetCurrentPresentation?token=...` with `{"include_slides": true, "include_slide_comment": false}` (`v2.21.0+`); JSLib trigger uses `h.addTriggerListener`, `h.hly`, and `h.apiRequestAsync` (not browser `fetch`).
- Platform: Windows launcher `iniciar.bat`; safe-area minimum 6% margin on `/stage`; `exemplo1.mp4` stays untracked in `.gitignore`.

## Review Focus

- **Holyrics returns non-JSON HTML error page or hangs mid-service:** `HolyricsClient` catches timeout (`1500ms`), network, and JSON parse errors without crashing, updates status to `disconnected`/`error`, and backs off to `2000ms` (pinned in Task 5).
- **Malformed JSON or oversized body on `POST /api/webhook/slide` or `POST /api/config`:** HTTP server rejects invalid JSON with `400` and payloads > 64KB with `413` without dropping SSE clients (pinned in Task 6).
- **HTML/markup injection inside Holyrics slide text (`<color=#fff>`, `<b>`, `<script>`):** `slide-parser.js` strips tags safely and `/stage` builds DOM strictly with `textContent`, never raw `innerHTML` of slide text (pinned in Tasks 2 and 7).
- **Degenerate or dense slides (empty text, whitespace-only, single 120-char line, or 6+ lines):** `slide-parser.js` balances lines cleanly without infinite loops and `/stage` auto-fit shrinks font within the 6% safe margin (pinned in Tasks 2 and 7).
- **Path traversal on static asset routes (`/fonts/../../config.json`, `/backgrounds/../package.json`):** HTTP server resolves canonical paths under `public/` and rejects escapes with `403`/`404` (pinned in Task 6).

---

### Task 1: Project Scaffold, Config Store & Network Utility

**Files:**
- Create: `.gitignore`
- Create: `package.json`
- Create: `server/config-store.js`
- Test: `tests/config-store.test.js`

**Interfaces:**
- Consumes: none
- Produces (`server/config-store.js`):
  - `DEFAULT_CONFIG`: frozen default object `{ port: 3456, holyrics: { host: '127.0.0.1', port: 8091, token: '', pollIntervalMs: 250, enabled: true, useCpInfoFallback: false }, display: { preset: 'auto', background: 'eclipse-dark', customMedia: '', scrimOpacity: 0.45, accentColor: '#E5192D', animationSpeed: 'normal', fontScale: 100, contentFilter: 'songs-only' } }`
  - `createConfigStore(filePath)` -> `{ load(), get(), getPublic(), update(patch) }`
  - `getLanAddresses(port)` -> `Array<{ name: string, address: string, baseUrl: string }>`

- [ ] **Step 1: Initialize git repo, `.gitignore`, and `package.json`**

Create `.gitignore` ignoring `node_modules/`, `config.json`, `*.mp4`, `*.webm` (except `!public/backgrounds/.gitkeep`), and `package.json` with `"type": "module"`, `"scripts": { "start": "node server/index.js", "test": "node --test tests/*.test.js" }`. Run `git init`.

- [ ] **Step 2: Write failing tests in `tests/config-store.test.js`**

```js
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createConfigStore, DEFAULT_CONFIG, getLanAddresses } from '../server/config-store.js';

test('loads defaults when config file does not exist and redacts token in getPublic', () => {
  const tmpFile = path.join(os.tmpdir(), `hkl-cfg-${Date.now()}.json`);
  const store = createConfigStore(tmpFile);
  const cfg = store.load();
  assert.equal(cfg.port, DEFAULT_CONFIG.port);
  assert.equal(cfg.holyrics.port, 8091);
  assert.equal(cfg.display.preset, 'auto');
  assert.equal(cfg.display.accentColor, '#E5192D');
  assert.equal(cfg.display.contentFilter, 'songs-only');

  store.update({ holyrics: { token: 'supersecret1234' } });
  const pub = store.getPublic();
  assert.equal(pub.holyrics.token, undefined);
  assert.equal(pub.holyrics.hasToken, true);
  assert.equal(pub.holyrics.tokenHint, '••••1234');
  fs.rmSync(tmpFile, { force: true });
});

test('persists updates, preserves existing token on empty update, clears only on clearToken, and clamps values', () => {
  const tmpFile = path.join(os.tmpdir(), `hkl-cfg-clamp-${Date.now()}.json`);
  const store = createConfigStore(tmpFile);
  store.load();
  store.update({
    holyrics: { host: '192.168.0.10', token: 'abcd9876', pollIntervalMs: 20 },
    display: { fontScale: 220, scrimOpacity: 2, accentColor: '#2563EB' }
  });
  assert.equal(store.get().holyrics.pollIntervalMs, 100);
  assert.equal(store.get().display.fontScale, 140);
  assert.equal(store.get().display.scrimOpacity, 1);

  // Empty token in patch preserves saved token
  store.update({ holyrics: { host: '192.168.0.11', token: '' } });
  assert.equal(store.get().holyrics.token, 'abcd9876');

  // Reload from disk verifies persistence
  const store2 = createConfigStore(tmpFile);
  assert.equal(store2.load().holyrics.token, 'abcd9876');

  // Explicit clearToken clears it
  store2.update({ holyrics: { clearToken: true } });
  assert.equal(store2.get().holyrics.token, '');
  assert.equal(store2.getPublic().holyrics.hasToken, false);
  fs.rmSync(tmpFile, { force: true });
});

test('getLanAddresses returns array of formatted IPv4 base URLs', () => {
  const addrs = getLanAddresses(3456);
  assert.ok(Array.isArray(addrs));
  for (const item of addrs) {
    assert.ok(item.baseUrl.startsWith('http://'));
    assert.ok(item.baseUrl.endsWith(':3456'));
  }
});
```

- [ ] **Step 3: Run test to verify it fails**

Run: `node --test tests/config-store.test.js`
Expected: FAIL with module not found (`server/config-store.js`).

- [ ] **Step 4: Implement `server/config-store.js`**

Implement `DEFAULT_CONFIG`, `createConfigStore(filePath)` (deep-merging loaded JSON over defaults, atomic temp-file write + rename, clamping `pollIntervalMs` to `[100, 10000]`, `fontScale` to `[70, 140]`, `scrimOpacity` to `[0, 1]`, validating enums for `preset`, `background`, `animationSpeed`, `contentFilter`, and redacting token in `getPublic()`), and `getLanAddresses(port)` via `os.networkInterfaces()`.

- [ ] **Step 5: Run test to verify it passes**

Run: `node --test tests/config-store.test.js`
Expected: PASS (3/3 tests).

- [ ] **Step 6: Commit**

```bash
git add .gitignore package.json server/config-store.js tests/config-store.test.js
git commit -m "feat: add project scaffold, config store with token redaction, and LAN helper"
```

---

### Task 2: Slide Parser & Auto-Reflow Engine

**Files:**
- Create: `server/slide-parser.js`
- Test: `tests/slide-parser.test.js`

**Interfaces:**
- Consumes: none
- Produces (`server/slide-parser.js`):
  - `PRESET_TAGS`: `['brush', 'tech', 'minimal', 'ribbon', 'mixed', 'contrast', 'clean']`
  - `TAG_TO_PRESET`: map `{ brush: 'brush-impact', tech: 'tech-eclipse', minimal: 'wide-minimal', ribbon: 'ribbon-red', mixed: 'mixed-editorial', contrast: 'ribbon-contrast', clean: 'clean-editorial' }`
  - `normalizeForCompare(text)` -> `string`
  - `parseSlideText(rawText)` -> `{ rawText: string, cleanText: string, lines: Array<{ text: string, segments: Array<{ text: string, accent: boolean }> }>, presetOverride: string | null, isChorus: boolean, totalChars: number, wordCount: number, isEmpty: boolean }`

- [ ] **Step 1: Write failing tests in `tests/slide-parser.test.js`**

```js
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseSlideText, normalizeForCompare } from '../server/slide-parser.js';

test('preserves explicit multi-line breaks and parses **accent** highlights', () => {
  const res = parseSlideText('VAMOS\n**AO SEU**\nENCONTRO');
  assert.equal(res.isEmpty, false);
  assert.equal(res.lines.length, 3);
  assert.equal(res.lines[0].text, 'VAMOS');
  assert.deepEqual(res.lines[1].segments, [{ text: 'AO SEU', accent: true }]);
  assert.equal(res.lines[2].text, 'ENCONTRO');
});

test('extracts preset tag override and strips isolated structural labels while detecting chorus', () => {
  const res = parseSlideText('[ribbon]\n[Refrão]\nCOM A CHAMA\nACESA (2x)');
  assert.equal(res.presetOverride, 'ribbon-red');
  assert.equal(res.isChorus, true);
  assert.deepEqual(res.lines.map(l => l.text), ['COM A CHAMA', 'ACESA (2x)']);
});

test('auto-reflows single long line (>22 chars, >=4 words) into 2-3 balanced lines without orphan connectors', () => {
  const res = parseSlideText('Quando a meia-noite chegar é necessário estar pronto');
  assert.ok(res.lines.length >= 2 && res.lines.length <= 3);
  for (let i = 0; i < res.lines.length - 1; i++) {
    const lastWord = res.lines[i].text.split(/\s+/).pop().toLowerCase();
    assert.ok(!['e', 'a', 'o', 'de', 'do', 'da', 'em', 'no', 'na', 'com', 'que'].includes(lastWord));
  }
});

test('keeps short single line unbroken', () => {
  const res = parseSlideText('FÉ NA TERRA?');
  assert.equal(res.lines.length, 1);
  assert.equal(res.lines[0].text, 'FÉ NA TERRA?');
});

test('strips HTML/Holyrics tags safely and handles degenerate/empty/120-char inputs', () => {
  const html = parseSlideText('<b><color=#ff0000>Santo</color></b> <script>alert(1)</script>\nSenhor');
  assert.equal(html.cleanText.includes('<'), false);
  assert.equal(html.cleanText.includes('script'), false);
  assert.equal(html.lines[0].text, 'Santo');

  const empty = parseSlideText('   \r\n  ');
  assert.equal(empty.isEmpty, true);
  assert.deepEqual(empty.lines, []);

  const huge = parseSlideText('Palavra '.repeat(18).trim());
  assert.ok(huge.lines.length >= 2 && huge.lines.length <= 4);
});

test('normalizeForCompare ignores case, markup, and extra whitespace', () => {
  assert.equal(normalizeForCompare('<b>FÉ  NA\r\nTERRA?</b>'), normalizeForCompare('fé na terra?'));
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test tests/slide-parser.test.js`
Expected: FAIL with module not found (`server/slide-parser.js`).

- [ ] **Step 3: Implement `server/slide-parser.js`**

Implement `stripMarkup` (removing `<script>...</script>` / `<style>...</style>` blocks completely, then stripping remaining `<...>` tags and `\r`), preset tag extraction, isolated section label filtering (`Refrão`, `Coro`, `Chorus`, `Verso`, `Estrofe`, `Ponte`, `Bridge`, `Pré-Refrão`, `Pre-Refrão`, `Intro`, `Final` — case-insensitive), single-line balanced reflow into 2–3 lines (up to 4 if > 95 chars) with Portuguese connector-orphan avoidance (`['e','a','o','de','do','da','dos','das','em','no','na','com','que','por','ao','aos']`), `**segment**` parser, and `normalizeForCompare`.

- [ ] **Step 4: Run test to verify it passes**

Run: `node --test tests/slide-parser.test.js`
Expected: PASS (6/6 tests).

- [ ] **Step 5: Commit**

```bash
git add server/slide-parser.js tests/slide-parser.test.js
git commit -m "feat: add slide parser with HTML sanitization, tag overrides, and PT-BR auto-reflow"
```

---

### Task 3: Kinetic Style Selection Engine

**Files:**
- Create: `server/style-engine.js`
- Test: `tests/style-engine.test.js`

**Interfaces:**
- Consumes: `parsedSlide` shape from `server/slide-parser.js`
- Produces (`server/style-engine.js`):
  - `KINETIC_PRESETS`: `['brush-impact', 'tech-eclipse', 'wide-minimal', 'ribbon-red', 'mixed-editorial', 'ribbon-contrast']`
  - `ALL_PRESETS`: `[...KINETIC_PRESETS, 'clean-editorial']`
  - `isChorusDescription(slideDescription)` -> `boolean`
  - `shouldDisplayItemType(itemType, contentFilter)` -> `boolean`
  - `selectPreset({ parsedSlide, slideDescription, itemType, configPreset, explicitPreset, previousPreset, slideIndex })` -> `string`

- [ ] **Step 1: Write failing tests in `tests/style-engine.test.js`**

```js
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseSlideText } from '../server/slide-parser.js';
import { selectPreset, shouldDisplayItemType, isChorusDescription } from '../server/style-engine.js';

test('filters non-song item types based on contentFilter', () => {
  assert.equal(shouldDisplayItemType('song', 'songs-only'), true);
  assert.equal(shouldDisplayItemType('verse', 'songs-only'), false);
  assert.equal(shouldDisplayItemType('text', 'songs-only'), false);
  assert.equal(shouldDisplayItemType('image', 'songs-and-text'), false);
  assert.equal(shouldDisplayItemType('text', 'songs-and-text'), true);
  assert.equal(shouldDisplayItemType('announcement', 'songs-and-text'), true);
  assert.equal(shouldDisplayItemType('quick_presentation', 'songs-and-text'), true);
});

test('routes non-song text items to clean-editorial unless overridden', () => {
  const parsed = parseSlideText('Aviso da igreja\nCulto às 19h');
  assert.equal(
    selectPreset({ parsedSlide: parsed, itemType: 'announcement', configPreset: 'auto', previousPreset: null }),
    'clean-editorial'
  );
});

test('selects high-impact presets for short 1-line slides and chorus slides without repeating consecutive preset', () => {
  const short1 = parseSlideText('ACESA');
  const p1 = selectPreset({ parsedSlide: short1, itemType: 'song', configPreset: 'auto', previousPreset: null, slideIndex: 1 });
  assert.ok(['ribbon-red', 'ribbon-contrast'].includes(p1));
  const p2 = selectPreset({ parsedSlide: short1, itemType: 'song', configPreset: 'auto', previousPreset: p1, slideIndex: 2 });
  assert.notEqual(p2, p1);
  assert.ok(['ribbon-red', 'ribbon-contrast'].includes(p2));

  assert.equal(isChorusDescription('Refrão 2'), true);
  assert.equal(isChorusDescription('Chorus'), true);
  assert.equal(isChorusDescription('Verso 1'), false);
});

test('honors precedence: inline tag > explicit webhook preset > fixed config preset > auto', () => {
  const tagged = parseSlideText('[minimal]\nÉ NECESSÁRIO\nESTAR');
  assert.equal(
    selectPreset({ parsedSlide: tagged, itemType: 'song', configPreset: 'ribbon-red', explicitPreset: 'tech-eclipse', previousPreset: null }),
    'wide-minimal'
  );
  const plain = parseSlideText('QUANDO A\nMEIA-NOITE\nCHEGAR');
  assert.equal(
    selectPreset({ parsedSlide: plain, itemType: 'song', configPreset: 'ribbon-red', explicitPreset: 'tech-eclipse', previousPreset: null }),
    'tech-eclipse'
  );
  assert.equal(
    selectPreset({ parsedSlide: plain, itemType: 'song', configPreset: 'ribbon-red', explicitPreset: null, previousPreset: null }),
    'ribbon-red'
  );
});

test('selects readable presets for dense 4+ line slides and 3-line editorial slides', () => {
  const three = parseSlideText('O FILHO\nDO HOMEM\nVIRÁ');
  const p3 = selectPreset({ parsedSlide: three, itemType: 'song', configPreset: 'auto', previousPreset: 'brush-impact', slideIndex: 3 });
  assert.ok(['mixed-editorial', 'tech-eclipse'].includes(p3));

  const dense = parseSlideText('Linha um bem longa\nLinha dois bem longa\nLinha três bem longa\nLinha quatro bem longa');
  const pDense = selectPreset({ parsedSlide: dense, itemType: 'song', configPreset: 'auto', previousPreset: null, slideIndex: 4 });
  assert.ok(['wide-minimal', 'tech-eclipse', 'mixed-editorial'].includes(pDense));
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test tests/style-engine.test.js`
Expected: FAIL with module not found (`server/style-engine.js`).

- [ ] **Step 3: Implement `server/style-engine.js`**

Implement the exact bucket rules from Section 6.4 of the spec: chorus/refrain short slides -> `['ribbon-red', 'ribbon-contrast', 'brush-impact']`; 1 short line (≤ 22 chars) -> `['ribbon-red', 'ribbon-contrast']`; 3 lines -> `['mixed-editorial', 'brush-impact', 'tech-eclipse']`; 2 lines -> `['tech-eclipse', 'wide-minimal', 'brush-impact', 'ribbon-red']`; 4+ lines -> `['wide-minimal', 'tech-eclipse', 'mixed-editorial']`. Deterministic selection avoids `previousPreset` whenever pool size > 1.

- [ ] **Step 4: Run test to verify it passes**

Run: `node --test tests/style-engine.test.js`
Expected: PASS (5/5 tests).

- [ ] **Step 5: Commit**

```bash
git add server/style-engine.js tests/style-engine.test.js
git commit -m "feat: add kinetic style selection engine with chorus boost and content filter"
```

---

### Task 4: Live State Manager (Blackout & Webhook/Polling Reconciliation)

**Files:**
- Create: `server/state-manager.js`
- Test: `tests/state-manager.test.js`

**Interfaces:**
- Consumes: `parseSlideText`, `normalizeForCompare` (`server/slide-parser.js`); `selectPreset`, `shouldDisplayItemType` (`server/style-engine.js`)
- Produces (`server/state-manager.js`):
  - `createStateManager({ getConfig, now = () => Date.now() })` -> `{ getSnapshot(), applyIncomingSlide(payload, source), setBlackout(enabled), setSimulatorMode(enabled), setConnectionStatus(status), onConfigChanged(), subscribe(listener) }`
  - `source` is `'poll' | 'webhook' | 'simulator'`
  - `payload` shape: `{ text, title, slideNumber, totalSlides, slideDescription, itemType, visible, preset }`
  - `listener(eventType, payload)` receives `'slide' | 'config' | 'status'`

- [ ] **Step 1: Write failing tests in `tests/state-manager.test.js`**

```js
import test from 'node:test';
import assert from 'node:assert/strict';
import { createStateManager } from '../server/state-manager.js';
import { DEFAULT_CONFIG } from '../server/config-store.js';

function makeManager(nowRef) {
  let cfg = structuredClone(DEFAULT_CONFIG);
  const mgr = createStateManager({ getConfig: () => cfg, now: () => nowRef.t });
  return { mgr, setCfg: (next) => { cfg = next; mgr.onConfigChanged(); } };
}

test('deduplicates identical consecutive polls without emitting duplicate slide events', () => {
  const nowRef = { t: 1000 };
  const { mgr } = makeManager(nowRef);
  const events = [];
  mgr.subscribe((type, data) => events.push({ type, data }));

  const slide = { text: 'COM A CHAMA', title: 'Chama', slideNumber: 1, itemType: 'song', visible: true };
  mgr.applyIncomingSlide(slide, 'poll');
  mgr.applyIncomingSlide(slide, 'poll');
  assert.equal(events.filter(e => e.type === 'slide').length, 1);
  assert.equal(mgr.getSnapshot().liveSlide.visible, true);
});

test('latched blackout hides liveSlide, tracks pendingSlide, and restores when released', () => {
  const nowRef = { t: 1000 };
  const { mgr } = makeManager(nowRef);
  mgr.applyIncomingSlide({ text: 'VAMOS\nAO SEU\nENCONTRO', title: 'Encontro', slideNumber: 1, itemType: 'song', visible: true }, 'poll');

  mgr.setBlackout(true);
  assert.equal(mgr.getSnapshot().blackout, true);
  assert.equal(mgr.getSnapshot().liveSlide.visible, false);

  mgr.applyIncomingSlide({ text: 'ACESA', title: 'Chama', slideNumber: 2, itemType: 'song', visible: true }, 'poll');
  assert.equal(mgr.getSnapshot().liveSlide.visible, false);
  assert.equal(mgr.getSnapshot().pendingSlide.parsed.cleanText, 'ACESA');

  mgr.setBlackout(false);
  assert.equal(mgr.getSnapshot().liveSlide.visible, true);
  assert.equal(mgr.getSnapshot().liveSlide.parsed.cleanText, 'ACESA');
});

test('webhook suppresses stale polls for 1500ms, keeps explicit preset sticky, but poll visible:false clears immediately', () => {
  const nowRef = { t: 1000 };
  const { mgr } = makeManager(nowRef);
  mgr.applyIncomingSlide({ text: 'FÉ NA TERRA?', title: 'Fé', slideNumber: 4, itemType: 'song', visible: true, preset: 'ribbon-contrast' }, 'webhook');
  assert.equal(mgr.getSnapshot().liveSlide.preset, 'ribbon-contrast');

  // Stale poll 400ms later with old text is ignored
  nowRef.t = 1400;
  mgr.applyIncomingSlide({ text: 'SLIDE ANTERIOR', title: 'Fé', slideNumber: 3, itemType: 'song', visible: true }, 'poll');
  assert.equal(mgr.getSnapshot().liveSlide.parsed.cleanText, 'FÉ NA TERRA?');

  // Same normalized text via poll after 2000ms preserves sticky webhook preset
  nowRef.t = 3000;
  mgr.applyIncomingSlide({ text: 'fé na terra?', title: 'Fé', slideNumber: 4, itemType: 'song', visible: true }, 'poll');
  assert.equal(mgr.getSnapshot().liveSlide.preset, 'ribbon-contrast');

  // Poll visible:false clears immediately even inside 1500ms window
  nowRef.t = 3100;
  mgr.applyIncomingSlide({ text: 'ACESA', title: 'Fé', slideNumber: 5, itemType: 'song', visible: true }, 'webhook');
  nowRef.t = 3200;
  mgr.applyIncomingSlide({ text: '', visible: false, itemType: 'song' }, 'poll');
  assert.equal(mgr.getSnapshot().liveSlide.visible, false);
});

test('simulatorMode ignores poll updates until disabled', () => {
  const nowRef = { t: 1000 };
  const { mgr } = makeManager(nowRef);
  mgr.setSimulatorMode(true);
  mgr.applyIncomingSlide({ text: 'DO SIMULADOR', itemType: 'song', visible: true }, 'simulator');
  mgr.applyIncomingSlide({ text: 'DO HOLYRICS', itemType: 'song', visible: true }, 'poll');
  assert.equal(mgr.getSnapshot().liveSlide.parsed.cleanText, 'DO SIMULADOR');
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test tests/state-manager.test.js`
Expected: FAIL with module not found (`server/state-manager.js`).

- [ ] **Step 3: Implement `server/state-manager.js`**

Implement state machine per Section 5.4: track `liveSlide`, `pendingSlide`, `blackout`, `simulatorMode`, `connectionStatus`, `lastWebhookAt`, `stickyWebhookText`, `stickyWebhookPreset`, `lastPreset`, and `revision` counter (monotonic ID so `/stage` knows when to retrigger enter animation vs. config-only update). On `onConfigChanged()`, re-evaluate `liveSlide.preset` when config preset changes without clearing screen.

- [ ] **Step 4: Run test to verify it passes**

Run: `node --test tests/state-manager.test.js`
Expected: PASS (4/4 tests).

- [ ] **Step 5: Commit**

```bash
git add server/state-manager.js tests/state-manager.test.js
git commit -m "feat: add live state manager with latched blackout and webhook/poll reconciliation"
```

---

### Task 5: Holyrics API Server Client (Poller & Diagnostics)

**Files:**
- Create: `server/holyrics-client.js`
- Test: `tests/holyrics-client.test.js`

**Interfaces:**
- Consumes: `getConfig` from `config-store`, `stateManager.applyIncomingSlide` / `setConnectionStatus` from `state-manager`
- Produces (`server/holyrics-client.js`):
  - `extractSlideFromPresentation(apiResponse)` -> `{ text, title, slideNumber, totalSlides, slideDescription, itemType, visible }`
  - `createHolyricsClient({ getConfig, onSlide, onStatus, fetchImpl = fetch })` -> `{ start(), stop(), pollOnce(), testConnection(overrideConfig?) }`

- [ ] **Step 1: Write failing tests in `tests/holyrics-client.test.js`**

```js
import test from 'node:test';
import assert from 'node:assert/strict';
import { extractSlideFromPresentation, createHolyricsClient } from '../server/holyrics-client.js';
import { DEFAULT_CONFIG } from '../server/config-store.js';

test('extractSlideFromPresentation extracts active slide by slide_number and hides on F8/F9/F10/final_slide or null', () => {
  const res = extractSlideFromPresentation({
    status: 'ok',
    data: {
      id: '1', type: 'song', name: 'Meia-Noite', slide_number: 2, total_slides: 3, slide_type: 'default',
      slides: [
        { number: 1, text: 'Slide 1', slide_description: 'Verso 1' },
        { number: 2, text: 'COM A CHAMA\nACESA', slide_description: 'Refrão' }
      ]
    }
  });
  assert.equal(res.visible, true);
  assert.equal(res.text, 'COM A CHAMA\nACESA');
  assert.equal(res.slideDescription, 'Refrão');
  assert.equal(res.itemType, 'song');

  assert.equal(extractSlideFromPresentation({ status: 'ok', data: null }).visible, false);
  assert.equal(extractSlideFromPresentation({ status: 'ok', data: { type: 'song', slide_type: 'black', slide_number: 1, slides: [{ number: 1, text: 'x' }] } }).visible, false);
  assert.equal(extractSlideFromPresentation({ status: 'ok', data: { type: 'song', slide_type: 'final_slide', slide_number: 1, slides: [] } }).visible, false);
});

test('pollOnce sends include_slides:true and handles invalid token, HTML error page, and timeout cleanly', async () => {
  let lastRequest = null;
  const statuses = [];
  const slides = [];
  const cfg = structuredClone(DEFAULT_CONFIG);
  cfg.holyrics.token = 'tok123';

  const client = createHolyricsClient({
    getConfig: () => cfg,
    onSlide: (s) => slides.push(s),
    onStatus: (st) => statuses.push(st),
    fetchImpl: async (url, init) => {
      lastRequest = { url, body: JSON.parse(init.body) };
      return new Response(JSON.stringify({ status: 'ok', data: { type: 'song', name: 'A', slide_number: 1, slide_type: 'default', slides: [{ number: 1, text: 'OLÁ' }] } }), { status: 200 });
    }
  });
  await client.pollOnce();
  assert.equal(lastRequest.url, 'http://127.0.0.1:8091/api/GetCurrentPresentation?token=tok123');
  assert.equal(lastRequest.body.include_slides, true);
  assert.equal(slides[0].text, 'OLÁ');
  assert.equal(statuses.at(-1).state, 'connected');

  // Non-JSON HTML error page does not crash
  const badClient = createHolyricsClient({
    getConfig: () => cfg,
    onSlide: () => {},
    onStatus: (st) => statuses.push(st),
    fetchImpl: async () => new Response('<html>502 Bad Gateway</html>', { status: 502 })
  });
  await badClient.pollOnce();
  assert.equal(statuses.at(-1).state, 'error');

  // testConnection diagnoses invalid token in PT-BR
  const diag = await createHolyricsClient({
    getConfig: () => cfg,
    onSlide: () => {},
    onStatus: () => {},
    fetchImpl: async () => new Response(JSON.stringify({ status: 'error', error: 'invalid token' }), { status: 200 })
  }).testConnection();
  assert.equal(diag.ok, false);
  assert.match(diag.message, /token/i);
});

test('uses GetCPInfo fallback when enabled and no presentation is active', async () => {
  const cfg = structuredClone(DEFAULT_CONFIG);
  cfg.holyrics.token = 'tok123';
  cfg.holyrics.useCpInfoFallback = true;
  const slides = [];
  const client = createHolyricsClient({
    getConfig: () => cfg,
    onSlide: (s) => slides.push(s),
    onStatus: () => {},
    fetchImpl: async (url) => {
      if (url.includes('GetCurrentPresentation')) {
        return new Response(JSON.stringify({ status: 'ok', data: null }), { status: 200 });
      }
      return new Response(JSON.stringify({ status: 'ok', data: { text: 'Aviso importante', show: true } }), { status: 200 });
    }
  });
  await client.pollOnce();
  assert.equal(slides[0].visible, true);
  assert.equal(slides[0].itemType, 'announcement');
  assert.equal(slides[0].text, 'Aviso importante');
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test tests/holyrics-client.test.js`
Expected: FAIL with module not found (`server/holyrics-client.js`).

- [ ] **Step 3: Implement `server/holyrics-client.js`**

Implement `extractSlideFromPresentation` and `createHolyricsClient` using `AbortSignal.timeout(1500)`, posting `{ include_slides: true, include_slide_comment: false }` to `GetCurrentPresentation`, adaptive loop (`pollIntervalMs` when connected, `2000ms` when disconnected/error), optional `GetCPInfo` fallback, and PT-BR diagnostic messages in `testConnection()`.

- [ ] **Step 4: Run test to verify it passes**

Run: `node --test tests/holyrics-client.test.js`
Expected: PASS (3/3 tests).

- [ ] **Step 5: Commit**

```bash
git add server/holyrics-client.js tests/holyrics-client.test.js
git commit -m "feat: add Holyrics API Server poller with GetCurrentPresentation, GetCPInfo fallback, and PT-BR diagnostics"
```

---

### Task 6: HTTP Server, REST API & SSE Hub

**Files:**
- Create: `server/index.js`
- Test: `tests/server.test.js`

**Interfaces:**
- Consumes: `createConfigStore`, `getLanAddresses` (`server/config-store.js`); `createStateManager` (`server/state-manager.js`); `createHolyricsClient` (`server/holyrics-client.js`)
- Produces (`server/index.js`):
  - `createServerApp({ configPath, publicDir, fetchImpl, startPoller = true })` -> `{ start(port?), stop(), server, configStore, stateManager, holyricsClient }`
  - Auto-starts when executed directly as entry script (`import.meta.url === pathToFileURL(process.argv[1]).href`).
  - Routes: `GET /` (redirects to `/control`), `GET /stage`, `GET /control`, static `/stage/*`, `/control/*`, `/fonts/*`, `/backgrounds/*`, `GET /api/state`, `GET /api/events` (SSE), `POST /api/config`, `POST /api/blackout`, `POST /api/holyrics/test`, `POST /api/webhook/slide`, `POST /api/simulator/mode`, `POST /api/simulator/slide`, `GET /api/backgrounds`.

- [ ] **Step 1: Write failing tests in `tests/server.test.js`**

```js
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
    // Update config with token and verify redaction in GET /api/state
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

    // Webhook updates live slide
    r = await fetch(`${base}/api/webhook/slide`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: 'FÉ NA TERRA?', title: 'Fé', visible: true, itemType: 'song' })
    });
    assert.equal(r.status, 200);
    const afterHook = await (await fetch(`${base}/api/state`)).json();
    assert.equal(afterHook.liveSlide.parsed.cleanText, 'FÉ NA TERRA?');

    // Blackout toggle
    r = await fetch(`${base}/api/blackout`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ enabled: true })
    });
    assert.equal(r.status, 200);
    assert.equal((await (await fetch(`${base}/api/state`)).json()).liveSlide.visible, false);

    // Malformed JSON -> 400
    r = await fetch(`${base}/api/webhook/slide`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: '{bad json'
    });
    assert.equal(r.status, 400);

    // Oversized body (>64KB) -> 413
    r = await fetch(`${base}/api/webhook/slide`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: 'A'.repeat(70000) })
    });
    assert.equal(r.status, 413);

    // Path traversal -> 403 or 404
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
```

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test tests/server.test.js`
Expected: FAIL with module not found (`server/index.js`).

- [ ] **Step 3: Implement `server/index.js`**

Implement `createServerApp` bound to `0.0.0.0` with JSON body reader enforcing 64KB limit (`413`) and clean `400` on parse error, canonical path containment check for static files under `public/`, SSE client Set with `20s` heartbeat and cleanup on `close`, CORS headers for local LAN flexibility, `/api/backgrounds` filtering `.mp4/.webm/.jpg/.jpeg/.png/.webp`, and startup banner logging both Local and LAN URLs in PT-BR.

- [ ] **Step 4: Run test to verify it passes**

Run: `node --test tests/server.test.js`
Expected: PASS (2/2 tests).

- [ ] **Step 5: Commit**

```bash
git add server/index.js tests/server.test.js
git commit -m "feat: add zero-dependency HTTP server, REST API, SSE hub, and static asset serving"
```

---

### Task 7: Offline PT-BR Fonts & Kinetic Stage Renderer (`/stage`)

**Files:**
- Create: `public/fonts/caveat-brush-latin.woff2` (and latin-ext if separate)
- Create: `public/fonts/unbounded-800-latin.woff2` (and latin-ext)
- Create: `public/fonts/montserrat-700-latin.woff2` (and 800 + latin-ext)
- Create: `public/fonts/anton-latin.woff2` (and latin-ext)
- Create: `public/fonts/fonts.css`
- Create: `public/stage/index.html`
- Create: `public/stage/stage.css`
- Create: `public/stage/stage.js`
- Test: `tests/fonts-and-stage.test.js`

**Interfaces:**
- Consumes: `GET /api/events` SSE (`state`, `slide`, `config`), `GET /fonts/fonts.css`, `GET /backgrounds/<file>`
- Produces:
  - Full-screen 16:9 kinetic projection page at `/stage` supporting query params `?bg=transparent|eclipse-dark|paper-light|custom-media`, `?preset=...`, `?safe=1`
  - All 6 kinetic presets (`brush-impact`, `tech-eclipse`, `wide-minimal`, `ribbon-red`, `mixed-editorial`, `ribbon-contrast`) + `clean-editorial`

- [ ] **Step 1: Download & bundle verified offline Latin + Latin-Extended `.woff2` fonts into `public/fonts/`**

Fetch the official Google Fonts `.woff2` files (both `latin` and `latin-ext` subsets so `ÁÀÂÃÉÊÍÓÔÕÚÇ` render natively with zero fallback!) for:
- `Caveat Brush` (400) — urban brush/handwritten display
- `Unbounded` (800, 900) — wide geometric tech display
- `Montserrat` (700, 800) — clean wide-tracked sans
- `Anton` (400) — heavy condensed impact display
Write `public/fonts/fonts.css` with `@font-face` rules pointing exclusively to local `/fonts/*.woff2` URLs.

- [ ] **Step 2: Write failing tests in `tests/fonts-and-stage.test.js`**

```js
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();

test('bundled local fonts exist, have valid WOFF2 headers, and fonts.css uses only local paths', () => {
  const fontsDir = path.join(ROOT, 'public', 'fonts');
  const css = fs.readFileSync(path.join(fontsDir, 'fonts.css'), 'utf8');
  assert.doesNotMatch(css, /https?:\/\//i, 'fonts.css must be 100% offline');

  const urls = [...css.matchAll(/url\(['"]?([^'")]+)['"]?\)/g)].map(m => m[1]);
  assert.ok(urls.length >= 4, 'expected at least 4 local woff2 font files');
  for (const rel of urls) {
    const fileName = path.basename(rel);
    const full = path.join(fontsDir, fileName);
    assert.ok(fs.existsSync(full), `missing font file ${fileName}`);
    const buf = fs.readFileSync(full);
    assert.equal(buf.subarray(0, 4).toString('ascii'), 'wOF2', `${fileName} must be valid WOFF2`);
    assert.ok(buf.length > 5000, `${fileName} appears truncated`);
  }
});

test('stage assets define all 7 presets, 4 backgrounds, safe text rendering, and zero external CDN links', () => {
  const html = fs.readFileSync(path.join(ROOT, 'public', 'stage', 'index.html'), 'utf8');
  const css = fs.readFileSync(path.join(ROOT, 'public', 'stage', 'stage.css'), 'utf8');
  const js = fs.readFileSync(path.join(ROOT, 'public', 'stage', 'stage.js'), 'utf8');

  assert.doesNotMatch(html, /https?:\/\//i);
  assert.doesNotMatch(css, /https?:\/\//i);
  for (const preset of ['brush-impact', 'tech-eclipse', 'wide-minimal', 'ribbon-red', 'mixed-editorial', 'ribbon-contrast', 'clean-editorial']) {
    assert.ok(css.includes(`.preset-${preset}`), `missing CSS for preset ${preset}`);
  }
  for (const bg of ['bg-transparent', 'bg-eclipse-dark', 'bg-paper-light', 'bg-custom-media']) {
    assert.ok(css.includes(`.${bg}`), `missing CSS for background ${bg}`);
  }
  assert.doesNotMatch(js, /\.innerHTML\s*=\s*.*(text|line|slide)/i, 'stage.js must render lyric text via textContent, never innerHTML');
});
```

- [ ] **Step 3: Run test to verify stage check fails before building stage**

Run: `node --test tests/fonts-and-stage.test.js`
Expected: FAIL on missing `public/stage/index.html`.

- [ ] **Step 4: Build `public/stage/index.html`, `public/stage/stage.css`, and `public/stage/stage.js`**

Craft high-impact, broadcast-grade 60fps visuals inspired directly by `exemplo1.mp4`:
- **Background layers**:
  - `bg-transparent`: transparent body/canvas (no backdrop, crisp drop shadows for OBS legibility).
  - `bg-eclipse-dark`: animated glowing solar-eclipse ring SVG + warm amber/crimson corona edge + subtle drifting film grain & luminous dust particles + animated hand-drawn doodle strokes.
  - `bg-paper-light`: warm off-white textured paper (`#ECEAE4`) with procedural SVG paper grain, animated cobalt-blue/ink doodle strokes (`exemplo1.mp4` 00:00–00:04), and automatic dark-ink typography polarity across all presets!
  - `bg-custom-media`: looping muted `<video>` or `<img>` from `/backgrounds/<file>` + configurable scrim overlay (`--scrim-opacity`).
- **6 Kinetic Presets + `clean-editorial`**:
  - `brush-impact`: `Caveat Brush` uppercase, middle focal line scaled ~1.75x and tilted `-4deg`, supporting lines smaller; zoom-punch + directional blur enter + gentle breathing float.
  - `tech-eclipse`: `Unbounded` 900 uppercase, wide stacked display, center focal line larger; RGB cyan/red chromatic split entrance converging in 360ms + scale settle.
  - `wide-minimal`: `Montserrat` 800 uppercase with `letter-spacing: 0.34em`, animating from `0.55em` + blur into sharp focus.
  - `ribbon-red`: jagged SVG torn-brush ribbon in `--accent-color` tilted `-3deg` wiping left-to-right behind white `Caveat Brush` stamp-punch lettering.
  - `mixed-editorial`: line 1 & last in `Caveat Brush`, middle focal line in heavy `Unbounded`/`Anton` uppercase, staggered 90ms slide-up + blur reveal.
  - `ribbon-contrast`: dark `#111216` torn SVG ribbon tilted `-2.5deg` with vivid `--accent-color` `Caveat Brush` lettering, subtle chromatic edge glow, and corner SVG hand-drawn arrows/strokes.
  - `clean-editorial`: clean `Montserrat` 700 centered typography with subtle fade-up, zero tilt/glitch.
- **Safety & Polish (`stage.js`)**:
  - Render all lyric lines/segments strictly with `document.createElement` + `textContent` (zero `innerHTML` with slide text).
  - Auto-fit loop: after mounting a slide, measure bounding box against safe viewport (`88vw x 84vh` = 6% margin minimum) and dynamically apply a scale factor so dense 4+ line slides never clip.
  - Smooth exit transition (`240ms`) before swapping to next slide or clearing to invisible; URL query param overrides (`?bg=...&preset=...`); `F` key toggles fullscreen; cursor hides after 2s idle.

- [ ] **Step 5: Run test to verify it passes**

Run: `node --test tests/fonts-and-stage.test.js`
Expected: PASS (2/2 tests).

- [ ] **Step 6: Commit**

```bash
git add public/fonts public/stage tests/fonts-and-stage.test.js
git commit -m "feat: add offline PT-BR fonts and 60fps kinetic stage renderer with 6 presets and 4 backgrounds"
```

---

### Task 8: PT-BR Operator Control Panel (`/control`) & Built-in Simulator

**Files:**
- Create: `public/control/index.html`
- Create: `public/control/control.css`
- Create: `public/control/control.js`
- Test: `tests/control-assets.test.js`

**Interfaces:**
- Consumes: `GET /api/state`, `GET /api/events`, `POST /api/config`, `POST /api/blackout`, `POST /api/holyrics/test`, `POST /api/simulator/mode`, `POST /api/simulator/slide`, `GET /stage` (iframe preview)
- Produces: PT-BR operator dashboard at `/control`

- [ ] **Step 1: Write failing tests in `tests/control-assets.test.js`**

```js
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();

test('control panel includes PT-BR sections, latched blackout, simulator with exemplo1 lyrics, and zero CDN links', () => {
  const html = fs.readFileSync(path.join(ROOT, 'public', 'control', 'index.html'), 'utf8');
  const js = fs.readFileSync(path.join(ROOT, 'public', 'control', 'control.js'), 'utf8');

  assert.doesNotMatch(html, /https?:\/\//i);
  assert.match(html, /Limpar Tela|Blackout/i);
  assert.match(html, /OBS/i);
  assert.match(html, /Simulador/i);
  assert.match(html, /Testar Conex/i);
  assert.match(js, /VAMOS/);
  assert.match(js, /MEIA-NOITE/);
  assert.match(js, /COM A CHAMA/);
  assert.match(js, /FÉ NA TERRA\?/);
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test tests/control-assets.test.js`
Expected: FAIL on missing `public/control/index.html`.

- [ ] **Step 3: Build `public/control/index.html`, `public/control/control.css`, and `public/control/control.js`**

Build a crisp, studio-grade dark-mode operator dashboard in PT-BR:
- **Top Status Bar:** Live Holyrics connection badge (`Conectado ao Holyrics` / `Aguardando Holyrics` / `Modo Simulador`), latched red **Limpar Tela (Blackout)** toggle button (showing pending slide preview badge when locked), quick open button for **Telão (`/stage`)**, and 1-click copy buttons for **URL Transparente OBS (Local)** and **URL Transparente OBS (Rede/LAN)**.
- **Left Column:** Scaled 16:9 live iframe preview of `/stage` + **Simulador de Louvor** (toggle switch, Anterior/Próximo + keyboard Left/Right support, clickable slide list pre-loaded with the exact `exemplo1.mp4` sequence: *"VAMOS\nAO SEU\nENCONTRO"*, *"QUANDO A\nMEIA-NOITE\nCHEGAR"*, *"É NECESSÁRIO\nESTAR"*, *"COM A CHAMA"*, *"ACESA"*, *"O FILHO\nDO HOMEM\nVIRÁ"*, *"SERÁ QUE\nENCONTRARÁ"*, *"FÉ NA TERRA?"*, plus free-text live textarea with tag hint `[ribbon]`, `**destaque**`).
- **Right Column:**
  - **Estilo ao Vivo:** Preset cards (`Automático` + 6 cinéticos + `Editorial Limpo`), Background selector (`Eclipse Escuro`, `Papel Claro`, `Transparente OBS`, `Mídia Local` + dropdown of files from `/api/backgrounds` + scrim opacity slider), Accent Color swatches (`#E5192D`, `#F5A623`, `#2563EB`, `#10B981`, `#FFFFFF` + `<input type="color">`), Animation Speed (`Suave`, `Normal`, `Intenso`), Font Scale (`70%`–`140%`), Content Filter (`Somente Músicas` vs `Músicas + Textos/Avisos`).
  - **Conexão Holyrics API Server:** Host (`127.0.0.1`), Port (`8091`), Token (password input showing placeholder `Token salvo (••••XXXX)` when `hasToken: true` + Clear Token option), Poll Interval (`250ms`), `GetCPInfo` fallback checkbox, **Salvar** and **Testar Conexão** buttons with inline PT-BR diagnostic feedback.
  - **Script de Gatilho (Opcional — Latência Zero):** Quick instructions + 1-click copy button loading `holyrics-kinetic-trigger.js` (served at `/api/trigger-script` or embedded cleanly).

- [ ] **Step 4: Run test to verify it passes**

Run: `node --test tests/control-assets.test.js`
Expected: PASS (1/1 test).

- [ ] **Step 5: Commit**

```bash
git add public/control tests/control-assets.test.js
git commit -m "feat: add PT-BR operator control panel with live preview and exemplo1 worship simulator"
```

---

### Task 9: Holyrics JSLib Trigger Script, Windows Launcher & PT-BR Documentation

**Files:**
- Create: `holyrics-scripts/holyrics-kinetic-trigger.js`
- Create: `iniciar.bat`
- Create: `public/backgrounds/.gitkeep`
- Create: `README.md`
- Modify: `server/index.js` (add `GET /api/trigger-script` returning `holyrics-scripts/holyrics-kinetic-trigger.js` so `/control` can copy it in 1 click)
- Test: `tests/trigger-script.test.js`

**Interfaces:**
- Consumes: Holyrics JSLib global `h` (`h.addTriggerListener`, `h.removeTriggerListener`, `h.hly`, `h.apiRequestAsync`, `h.log`) and local webhook `POST /api/webhook/slide`
- Produces: Ready-to-paste `holyrics-scripts/holyrics-kinetic-trigger.js`, 1-click `iniciar.bat`, complete PT-BR `README.md`

- [ ] **Step 1: Write failing tests in `tests/trigger-script.test.js`**

```js
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';

test('holyrics-kinetic-trigger.js registers Holyrics JSLib listeners and pushes active slide & close events via h.apiRequestAsync', () => {
  const code = fs.readFileSync(path.join(process.cwd(), 'holyrics-scripts', 'holyrics-kinetic-trigger.js'), 'utf8');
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

  vm.runInNewContext(code, { h: mockH });
  assert.ok(listeners.some(l => l.when === 'displaying' && l.item === 'any_song_slide'));
  assert.ok(listeners.some(l => l.when === 'closing' && l.item === 'any_song'));
  assert.ok(listeners.some(l => l.when === 'displaying' && l.item === 'f10'));

  // Trigger song slide change
  const songListener = listeners.find(l => l.when === 'displaying' && l.item === 'any_song_slide');
  songListener.action({});
  assert.equal(requests.length, 1);
  assert.equal(requests[0].req.type, 'POST');
  assert.equal(requests[0].req.data.text, 'COM A CHAMA\nACESA');
  assert.equal(requests[0].req.data.visible, true);

  // Trigger close / blackout
  const closeListener = listeners.find(l => l.when === 'closing' && l.item === 'any_song');
  closeListener.action({});
  assert.equal(requests.at(-1).req.data.visible, false);
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test tests/trigger-script.test.js`
Expected: FAIL on missing `holyrics-scripts/holyrics-kinetic-trigger.js`.

- [ ] **Step 3: Implement `holyrics-scripts/holyrics-kinetic-trigger.js`, `GET /api/trigger-script`, `iniciar.bat`, `public/backgrounds/.gitkeep`, and `README.md`**

- `holyrics-scripts/holyrics-kinetic-trigger.js`: Clean ES5-safe JavaScript (compatible with Holyrics' Rhino/Nashorn/GraalJS runtime!) using `var`, `h.removeTriggerListener` before `h.addTriggerListener` (idempotent reload), covering `any_song_slide`, `any_text_slide`, closing `any_song`/`any_text`, and `f8`/`f9`/`f10`, posting via `h.apiRequestAsync`. Includes clear PT-BR header comments for both direct URL (`v2.23.0+`) and named HTTP Receiver fallback.
- `server/index.js`: Add `GET /api/trigger-script` returning `holyrics-scripts/holyrics-kinetic-trigger.js` (`text/plain; charset=utf-8`).
- `iniciar.bat`: Checks `node` availability, opens `http://localhost:3456/control` after brief delay, and runs `node server/index.js`.
- `README.md`: Step-by-step PT-BR guide covering 1-click start, configuring Holyrics API Server (`Arquivo > Configurações > API Server`, token permissions for `GetCurrentPresentation`), optional zero-latency Trigger Script setup (`Requisições permitidas`), full-screen Projector (`/stage` + `F`), transparent OBS/vMix Browser Source (`/stage?bg=transparent`), LAN + Windows Firewall rule, inline tags (`[ribbon]`, `**destaque**`), and custom background media.

- [ ] **Step 4: Run full test suite & live smoke check**

Run: `npm test`
Expected: ALL test suites pass with 0 failures.

- [ ] **Step 5: Commit**

```bash
git add holyrics-scripts/holyrics-kinetic-trigger.js iniciar.bat public/backgrounds/.gitkeep README.md server/index.js tests/trigger-script.test.js
git commit -m "feat: add Holyrics JSLib trigger script, Windows launcher, and PT-BR documentation"
```
