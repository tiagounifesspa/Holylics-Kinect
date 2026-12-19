import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createConfigStore, DEFAULT_CONFIG, getLanAddresses } from '../server/config-store.js';

test('loads defaults when config file does not exist and redacts token in getPublic', () => {
  const tmpFile = path.join(os.tmpdir(), `hkl-cfg-${Date.now()}-${Math.random()}.json`);
  const store = createConfigStore(tmpFile);
  const cfg = store.load();
  assert.equal(cfg.port, DEFAULT_CONFIG.port);
  assert.equal(cfg.holyrics.port, 8091);
  assert.equal(cfg.display.preset, 'auto');
  assert.equal(cfg.display.accentColor, '#E5192D');
  assert.equal(cfg.display.contentFilter, 'all');
  assert.equal(cfg.holyrics.pluginUrl, '');

  store.update({ holyrics: { token: 'supersecret1234' } });
  const pub = store.getPublic();
  assert.equal(pub.holyrics.token, undefined);
  assert.equal(pub.holyrics.hasToken, true);
  assert.equal(pub.holyrics.tokenHint, '••••1234');
  fs.rmSync(tmpFile, { force: true });
});

test('persists updates, preserves existing token on empty update, clears only on clearToken, and clamps values', () => {
  const tmpFile = path.join(os.tmpdir(), `hkl-cfg-clamp-${Date.now()}-${Math.random()}.json`);
  const store = createConfigStore(tmpFile);
  store.load();
  store.update({
    holyrics: { host: '192.168.0.10', token: 'abcd9876', pollIntervalMs: 20 },
    display: { fontScale: 220, scrimOpacity: 2, videoPlaybackRate: 9, accentColor: '#2563EB' }
  });
  assert.equal(store.get().holyrics.pollIntervalMs, 100);
  assert.equal(store.get().display.fontScale, 140);
  assert.equal(store.get().display.scrimOpacity, 1);
  assert.equal(store.get().display.videoPlaybackRate, 5);

  store.update({ display: { videoPlaybackRate: 0.05 } });
  assert.equal(store.get().display.videoPlaybackRate, 0.25);

  store.update({ display: { videoPlaybackRate: 1.35 } });
  assert.equal(store.get().display.videoPlaybackRate, 1.35);

  store.update({ holyrics: { host: '192.168.0.11', token: '' } });
  assert.equal(store.get().holyrics.token, 'abcd9876');

  const store2 = createConfigStore(tmpFile);
  assert.equal(store2.load().holyrics.token, 'abcd9876');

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

test('supports and validates transition, letterStyle, textCase, and textEffect display options', () => {
  const tmpFile = path.join(os.tmpdir(), `hkl-cfg-styles-${Date.now()}-${Math.random()}.json`);
  const store = createConfigStore(tmpFile);
  const initial = store.load();
  assert.equal(initial.display.transition, 'preset');
  assert.equal(initial.display.letterStyle, 'preset');
  assert.equal(initial.display.textCase, 'uppercase');
  assert.equal(initial.display.textEffect, 'shadow');

  store.update({
    display: {
      transition: 'flip-3d',
      letterStyle: 'editorial-serif',
      textCase: 'normal',
      textEffect: 'outline'
    }
  });
  const updated = store.get();
  assert.equal(updated.display.transition, 'flip-3d');
  assert.equal(updated.display.letterStyle, 'editorial-serif');
  assert.equal(updated.display.textCase, 'normal');
  assert.equal(updated.display.textEffect, 'outline');

  // Invalid enum values are ignored, preserving previous valid values
  store.update({
    display: {
      transition: 'not-a-transition',
      letterStyle: 'not-a-style',
      textCase: 'weird',
      textEffect: 'unknown'
    }
  });
  const preserved = store.get();
  assert.equal(preserved.display.transition, 'flip-3d');
  assert.equal(preserved.display.letterStyle, 'editorial-serif');
  assert.equal(preserved.display.textCase, 'normal');
  assert.equal(preserved.display.textEffect, 'outline');

  fs.rmSync(tmpFile, { force: true });
});

test('persists custom profiles, activeProfileId, and songProfiles links cleanly', () => {
  const tmpFile = path.join(os.tmpdir(), `hkl-cfg-profiles-${Date.now()}-${Math.random()}.json`);
  const store = createConfigStore(tmpFile);
  const loaded = store.load();
  assert.ok(Array.isArray(loaded.profiles) && loaded.profiles.length >= 5);
  assert.equal(loaded.activeProfileId, '');
  assert.deepEqual(loaded.songProfiles, {});

  store.upsertProfile({
    id: 'louvor-domingo',
    name: 'Louvor Domingo',
    backgrounds: ['custom-media:aurora-adoracao.mp4', 'custom-media:particulas-ouro.mp4'],
    presets: ['wide-minimal', 'mixed-editorial'],
    letterStyles: ['editorial-serif', 'clean-modern'],
    transitions: ['fade-blur', 'slide-up'],
    accentColor: '#F5A623'
  });
  store.setActiveProfile('louvor-domingo');
  store.linkSongProfile('Poderoso Deus', 'adoracao');

  const reloaded = createConfigStore(tmpFile).load();
  assert.equal(reloaded.activeProfileId, 'louvor-domingo');
  assert.ok(reloaded.profiles.some(p => p.id === 'louvor-domingo'));
  assert.equal(reloaded.songProfiles['poderoso deus'].profileId, 'adoracao');
  assert.equal(reloaded.songProfiles['poderoso deus'].title, 'Poderoso Deus');

  store.linkSongProfile('Poderoso Deus', '');
  assert.equal(store.get().songProfiles['poderoso deus'], undefined);

  store.deleteProfile('louvor-domingo');
  assert.equal(store.get().activeProfileId, '');
  assert.equal(store.get().profiles.some(p => p.id === 'louvor-domingo'), false);

  fs.rmSync(tmpFile, { force: true });
});

test('accepts and persists all new kinetic presets in display config and custom profiles', () => {
  const tmpFile = path.join(os.tmpdir(), `hkl-cfg-presets-${Date.now()}-${Math.random()}.json`);
  const store = createConfigStore(tmpFile);
  store.load();

  const newPresets = [
    'kinetic-poster',
    'worship-serif',
    'neon-frame',
    'highlight-marker',
    'staircase-flow',
    'cinema-bars',
    'split-duotone',
    'glass-card'
  ];

  for (const preset of newPresets) {
    store.update({ display: { preset } });
    assert.equal(store.get().display.preset, preset);
  }

  store.upsertProfile({
    id: 'teste-novos-layouts',
    name: 'Novos Layouts',
    presets: newPresets
  });
  const saved = store.get().profiles.find(p => p.id === 'teste-novos-layouts');
  assert.deepEqual(saved.presets, newPresets);

  const newLetterStyles = [
    'gold-majestic',
    'worship-script',
    'cyber-hud',
    'syne-art',
    'retro-3d',
    'ice-crystal',
    'fire-ember',
    'double-stroke'
  ];

  for (const letterStyle of newLetterStyles) {
    store.update({ display: { letterStyle } });
    assert.equal(store.get().display.letterStyle, letterStyle);
  }

  store.upsertProfile({
    id: 'teste-novas-letras',
    name: 'Novas Letras',
    letterStyles: newLetterStyles
  });
  const savedLetters = store.get().profiles.find(p => p.id === 'teste-novas-letras');
  assert.deepEqual(savedLetters.letterStyles, newLetterStyles);

  fs.rmSync(tmpFile, { force: true });
});

test('allows deleting any theme (including builtin defaults), persists deletion across reload, and restores defaults cleanly', () => {
  const tmpFile = path.join(os.tmpdir(), `hkl-cfg-del-builtin-${Date.now()}-${Math.random()}.json`);
  const store = createConfigStore(tmpFile);
  store.load();

  store.upsertProfile({ id: 'meu-tema', name: 'Meu Tema Personalizado' });
  store.setActiveProfile('adoracao');
  store.linkSongProfile('Poderoso Deus', 'adoracao');

  assert.equal(store.deleteProfile('adoracao'), true);
  assert.equal(store.get().profiles.some(p => p.id === 'adoracao'), false);
  assert.equal(store.get().activeProfileId, '');
  assert.equal(store.get().songProfiles['poderoso deus'], undefined);
  assert.ok(store.get().deletedBuiltinProfiles.includes('adoracao'));

  // Persists deletion across disk reload
  const reloadedStore = createConfigStore(tmpFile);
  const reloaded = reloadedStore.load();
  assert.equal(reloaded.profiles.some(p => p.id === 'adoracao'), false);
  assert.ok(reloaded.deletedBuiltinProfiles.includes('adoracao'));
  assert.ok(reloaded.profiles.some(p => p.id === 'meu-tema'));

  // Restoring builtin defaults brings back deleted default themes while preserving custom ones
  const restored = reloadedStore.restoreBuiltinProfiles();
  assert.ok(restored.profiles.some(p => p.id === 'adoracao'));
  assert.ok(restored.profiles.some(p => p.id === 'meu-tema'));
  assert.deepEqual(restored.deletedBuiltinProfiles, []);

  fs.rmSync(tmpFile, { force: true });
});
