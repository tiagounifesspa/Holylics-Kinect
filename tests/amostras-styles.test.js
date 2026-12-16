import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createServerApp } from '../server/index.js';
import { createConfigStore } from '../server/config-store.js';
import { parseSlideText } from '../server/slide-parser.js';
import { BUILTIN_PROFILES, resolveSlideAppearance } from '../server/profile-engine.js';

const ROOT = process.cwd();

test('Amostra 1 (esmeralda-editorial) and Amostra 2 (orbita-gloria) are builtin profiles with full catalog & stage CSS support', () => {
  const esmeralda = BUILTIN_PROFILES.find(p => p.id === 'esmeralda-editorial');
  const orbita = BUILTIN_PROFILES.find(p => p.id === 'orbita-gloria');
  assert.ok(esmeralda, 'missing esmeralda-editorial builtin profile');
  assert.ok(orbita, 'missing orbita-gloria builtin profile');

  assert.ok(esmeralda.presets.includes('emerald-editorial'));
  assert.ok(esmeralda.presets.includes('worship-focus'));
  assert.ok(esmeralda.letterStyles.includes('emerald-italic'));
  assert.ok(esmeralda.letterStyles.includes('jade-clean'));
  assert.ok(esmeralda.transitions.includes('word-blur'));
  assert.ok(esmeralda.backgrounds.includes('emerald-mist'));
  assert.equal(esmeralda.textEffect, 'soft-halo');

  assert.ok(orbita.presets.includes('golden-orbit'));
  assert.ok(orbita.presets.includes('glory-spotlight'));
  assert.ok(orbita.letterStyles.includes('champagne-wide'));
  assert.ok(orbita.letterStyles.includes('liquid-gold'));
  assert.ok(orbita.transitions.includes('curtain-wipe'));
  assert.ok(orbita.transitions.includes('iris-sweep'));
  assert.ok(orbita.backgrounds.includes('golden-orbit'));
  assert.equal(orbita.textEffect, 'gold-bloom');

  // Persist cleanly without sanitization loss
  const tmpFile = path.join(os.tmpdir(), `hkl-amostras-${Date.now()}.json`);
  const store = createConfigStore(tmpFile);
  store.load();
  store.setActiveProfile('esmeralda-editorial');
  store.update({
    display: {
      preset: 'emerald-editorial',
      background: 'emerald-mist',
      transition: 'word-blur',
      letterStyle: 'emerald-italic',
      textEffect: 'soft-halo'
    }
  });
  const cfg = store.get();
  assert.equal(cfg.activeProfileId, 'esmeralda-editorial');
  assert.equal(cfg.display.preset, 'emerald-editorial');
  assert.equal(cfg.display.background, 'emerald-mist');
  assert.equal(cfg.display.transition, 'word-blur');
  assert.equal(cfg.display.letterStyle, 'emerald-italic');
  assert.equal(cfg.display.textEffect, 'soft-halo');
  fs.rmSync(tmpFile, { force: true });

  // Inline preset tags parse cleanly
  assert.equal(parseSlideText('[emerald]\nTua Presença').presetOverride, 'emerald-editorial');
  assert.equal(parseSlideText('[focus]\nEm Teu Nome').presetOverride, 'worship-focus');
  assert.equal(parseSlideText('[orbit]\nGLÓRIA').presetOverride, 'golden-orbit');
  assert.equal(parseSlideText('[spotlight]\nREI ETERNO').presetOverride, 'glory-spotlight');

  // Stage CSS defines all new classes + fixes Bible background visibility + OBS drop-shadow
  const stageCss = fs.readFileSync(path.join(ROOT, 'public', 'stage', 'stage.css'), 'utf8');
  for (const cls of [
    '.bg-emerald-mist',
    '.bg-golden-orbit',
    '.preset-emerald-editorial',
    '.preset-worship-focus',
    '.preset-golden-orbit',
    '.preset-glory-spotlight',
    '.letter-emerald-italic',
    '.letter-jade-clean',
    '.letter-champagne-wide',
    '.letter-liquid-gold',
    '.transition-word-blur',
    '.transition-drift-editorial',
    '.transition-zoom-dissolve',
    '.transition-curtain-wipe',
    '.transition-iris-sweep',
    '.effect-soft-halo',
    '.effect-gold-bloom'
  ]) {
    assert.ok(stageCss.includes(cls), `stage.css missing ${cls}`);
  }
  assert.match(stageCss, /\.bg-layer-bible\s*\{[\s\S]*display:\s*block/, 'Bible background layer must have display: block');
  assert.match(stageCss, /body\.bg-transparent\s+\.lyric-stack/, 'OBS transparent drop-shadow must live on parent .lyric-stack');

  const appSlide = resolveSlideAppearance({
    profile: orbita,
    parsedSlide: parseSlideText('TODA GLÓRIA\nAO REI'),
    itemType: 'song',
    slideCounter: 1
  });
  assert.ok(orbita.presets.includes(appSlide.preset));
});

test('POST /api/stage/replay re-triggers live Holyrics slide without enabling simulatorMode, and state exposes hasLiveOverrides', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'hkl-replay-'));
  const app = createServerApp({ configPath: path.join(tmpDir, 'config.json'), publicDir: tmpDir, startPoller: false });
  const { port } = await app.start(0);
  const base = `http://127.0.0.1:${port}`;
  try {
    await fetch(`${base}/api/webhook/slide`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: 'SANTO É O SENHOR', title: 'Santo', visible: true, itemType: 'song' })
    });
    const before = await (await fetch(`${base}/api/state`)).json();
    assert.equal(before.simulatorMode, false);
    assert.equal(before.hasLiveOverrides, false);

    const replayRes = await (await fetch(`${base}/api/stage/replay`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({})
    })).json();
    assert.equal(replayRes.ok, true);
    assert.equal(replayRes.replayed, true);
    assert.equal(replayRes.state.simulatorMode, false);
    assert.ok(replayRes.state.liveSlide.revision > before.liveSlide.revision);
    assert.equal(replayRes.state.liveSlide.parsed.cleanText, 'SANTO É O SENHOR');
  } finally {
    await app.stop();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
