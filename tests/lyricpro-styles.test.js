import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createConfigStore } from '../server/config-store.js';
import { parseSlideText } from '../server/slide-parser.js';
import {
  PRESET_CATALOG,
  VALID_PRESETS,
  LETTER_STYLE_CATALOG,
  VALID_LETTER_STYLES,
  TRANSITION_CATALOG,
  VALID_TRANSITIONS,
  BACKGROUND_CATALOG,
  BUILTIN_PROFILES
} from '../public/shared/catalog.js';

const ROOT = process.cwd();

test('Lyric Pro collection (Jovem, Cromo, Cromo Y2K, Neon Líquido, Carimbo) registers Presets, Letter Styles, and Transitions without adding Backgrounds or Builtin Themes', () => {
  const newPresets = [
    'jovem-karaoke',
    'cromo-scan',
    'cromo-y2k',
    'neon-liquido',
    'carimbo-stamp'
  ];
  const newLetters = [
    'jovem-block',
    'cromo-y2k',
    'cromo-ice',
    'neon-liquido',
    'carimbo-ink'
  ];
  const newTransitions = [
    'jovem-rise',
    'cromo-scan',
    'liquid-zoom',
    'carimbo-slam',
    'shutter-flash'
  ];

  for (const id of newPresets) {
    assert.ok(VALID_PRESETS.includes(id), `missing preset ${id}`);
    const meta = PRESET_CATALOG.find(p => p.id === id);
    assert.ok(meta && meta.kinetic, `preset ${id} must be kinetic`);
  }
  for (const id of newLetters) {
    assert.ok(VALID_LETTER_STYLES.includes(id), `missing letter style ${id}`);
    const meta = LETTER_STYLE_CATALOG.find(l => l.id === id);
    assert.ok(meta && meta.sampleClass, `letter style ${id} must define sampleClass`);
  }
  for (const id of newTransitions) {
    assert.ok(VALID_TRANSITIONS.includes(id), `missing transition ${id}`);
    assert.ok(TRANSITION_CATALOG.some(t => t.id === id), `missing transition catalog entry ${id}`);
  }

  // Strictly no new backgrounds or builtin themes added for Lyric Pro
  for (const forbidden of ['jovem', 'cromo', 'cromo-y2k', 'neon-liquido', 'carimbo']) {
    assert.equal(BACKGROUND_CATALOG.some(b => b.id.includes(forbidden)), false, `unexpected background ${forbidden}`);
    assert.equal(BUILTIN_PROFILES.some(p => p.id.includes(forbidden)), false, `unexpected builtin theme ${forbidden}`);
  }

  // Inline preset tags parse cleanly
  assert.equal(parseSlideText('[jovem]\nQue o silêncio era o meu lugar').presetOverride, 'jovem-karaoke');
  assert.equal(parseSlideText('[cromo]\nTua voz rompeu a escuridão').presetOverride, 'cromo-scan');
  assert.equal(parseSlideText('[y2k]\nTua voz rompeu a escuridão').presetOverride, 'cromo-y2k');
  assert.equal(parseSlideText('[liquido]\nAté o mundo inteiro ver').presetOverride, 'neon-liquido');
  assert.equal(parseSlideText('[carimbo]\nToda glória ao Rei').presetOverride, 'carimbo-stamp');

  // Config store persists new choices in display AND in user-created manual Themes
  const tmpFile = path.join(os.tmpdir(), `hkl-lyricpro-${Date.now()}.json`);
  const store = createConfigStore(tmpFile);
  store.load();
  store.update({
    display: {
      preset: 'neon-liquido',
      letterStyle: 'cromo-y2k',
      transition: 'carimbo-slam'
    }
  });
  store.upsertProfile({
    id: 'tema-manual-usuario',
    name: 'Tema Manual',
    presets: newPresets,
    letterStyles: newLetters,
    transitions: newTransitions
  });
  const cfg = store.get();
  assert.equal(cfg.display.preset, 'neon-liquido');
  assert.equal(cfg.display.letterStyle, 'cromo-y2k');
  assert.equal(cfg.display.transition, 'carimbo-slam');
  const manual = cfg.profiles.find(p => p.id === 'tema-manual-usuario');
  assert.deepEqual(manual.presets, newPresets);
  assert.deepEqual(manual.letterStyles, newLetters);
  assert.deepEqual(manual.transitions, newTransitions);
  fs.rmSync(tmpFile, { force: true });

  // Stage CSS & JS implement all new presets, letter styles, transitions, and live FX
  const stageCss = fs.readFileSync(path.join(ROOT, 'public', 'stage', 'stage.css'), 'utf8');
  const stageJs = fs.readFileSync(path.join(ROOT, 'public', 'stage', 'stage.js'), 'utf8');
  for (const cls of [
    ...newPresets.map(id => `.preset-${id}`),
    ...newLetters.map(id => `.letter-${id}`),
    ...newTransitions.map(id => `.transition-${id}`),
    '.jovem-fx-bar',
    '.cromo-scanline',
    '.cromo-y2k-sweep',
    '.liquid-rgb-layer',
    '.carimbo-stamp-box'
  ]) {
    assert.ok(stageCss.includes(cls), `stage.css missing ${cls}`);
  }
  assert.ok(stageJs.includes('startJovemKaraokeHighlight'), 'stage.js missing startJovemKaraokeHighlight');
  assert.ok(stageJs.includes('getContrastInk'), 'stage.js missing getContrastInk for Carimbo');
  assert.ok(stageJs.includes('cromo-y2k-sweep'), 'stage.js missing cromo-y2k sweep DOM');
  assert.ok(stageJs.includes('liquid-rgb-wrap'), 'stage.js missing neon-liquido RGB layers DOM');
  assert.ok(stageJs.includes('carimbo-stamp-box'), 'stage.js missing carimbo-stamp DOM');

  // Control CSS & JS implement mini previews, editor previews, and transition animations
  const controlCss = fs.readFileSync(path.join(ROOT, 'public', 'control', 'control.css'), 'utf8');
  const controlJs = fs.readFileSync(path.join(ROOT, 'public', 'control', 'control.js'), 'utf8');
  for (const cls of [
    ...newPresets.map(id => `.mini-${id}`),
    ...newPresets.map(id => `.pe-preset-${id}`),
    ...newLetters.map(id => `.sample-${id}`),
    ...newLetters.map(id => `.pe-letter-${id}`),
    ...newTransitions.map(id => `.pe-anim-${id}`)
  ]) {
    assert.ok(controlCss.includes(cls), `control.css missing ${cls}`);
  }
  for (const tr of newTransitions) {
    assert.ok(controlJs.includes(`'${tr}'`), `control.js PE_TRANSITION_ICONS missing ${tr}`);
  }
});
