import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BUILTIN_PROFILES,
  normalizeSongKey,
  sanitizeProfile,
  resolveActiveProfile,
  resolveSlideAppearance
} from '../server/profile-engine.js';
import { parseSlideText } from '../server/slide-parser.js';

test('normalizeSongKey normalizes accents, case, and whitespace for song matching', () => {
  assert.equal(normalizeSongKey('  Poderoso   Deus '), 'poderoso deus');
  assert.equal(normalizeSongKey('És Tão Lindo (Ao Vivo)'), 'es tao lindo (ao vivo)');
});

test('BUILTIN_PROFILES includes Adoração, Animada, Calma, Lyric Play, and Editorial Claro with valid pools', () => {
  const ids = BUILTIN_PROFILES.map(p => p.id);
  for (const id of ['adoracao', 'animada', 'calma', 'lyric-play', 'editorial-claro']) {
    assert.ok(ids.includes(id), `missing builtin profile ${id}`);
  }
  for (const p of BUILTIN_PROFILES) {
    assert.ok(p.backgrounds.length >= 1);
    assert.ok(p.presets.length >= 1);
    assert.ok(p.letterStyles.length >= 1);
    assert.ok(p.transitions.length >= 1);
  }
});

test('resolveActiveProfile prioritizes song-specific link over global activeProfileId', () => {
  const cfg = {
    profiles: BUILTIN_PROFILES,
    activeProfileId: 'animada',
    songProfiles: {
      'poderoso deus': { title: 'Poderoso Deus', profileId: 'adoracao' }
    }
  };

  const forPoderoso = resolveActiveProfile({ config: cfg, songTitle: 'Poderoso Deus' });
  assert.equal(forPoderoso.id, 'adoracao');

  const forOther = resolveActiveProfile({ config: cfg, songTitle: 'Alegria do Senhor' });
  assert.equal(forOther.id, 'animada');

  const manualCfg = { profiles: BUILTIN_PROFILES, activeProfileId: '', songProfiles: {} };
  assert.equal(resolveActiveProfile({ config: manualCfg, songTitle: 'Qualquer' }), null);
});

test('resolveSlideAppearance varies layout, letterStyle, transition, and background video across slides according to profile pools', () => {
  const animada = BUILTIN_PROFILES.find(p => p.id === 'animada');
  const slide1 = parseSlideText('PODEROSO DEUS\nREI DOS REIS');
  const slide2 = parseSlideText('TODA HONRA\nE GLÓRIA');
  const slide3 = parseSlideText('PARA SEMPRE\nAMÉM');

  const app1 = resolveSlideAppearance({
    profile: animada,
    parsedSlide: slide1,
    slideDescription: 'Verso 1',
    itemType: 'song',
    previousAppearance: null,
    songChanged: true,
    songSlideCount: 1,
    slideCounter: 1
  });
  assert.ok(animada.presets.includes(app1.preset));
  assert.ok(animada.letterStyles.includes(app1.letterStyle));
  assert.ok(animada.transitions.includes(app1.transition));
  assert.equal(app1.background, 'custom-media');
  assert.ok(['ondas-neon.mp4', 'eclipse-fogo.mp4'].includes(app1.customMedia));

  // Next slide varies preset, letterStyle, and transition without repeating immediately
  const app2 = resolveSlideAppearance({
    profile: animada,
    parsedSlide: slide2,
    slideDescription: 'Refrão',
    itemType: 'song',
    previousAppearance: app1,
    songChanged: false,
    songSlideCount: 2,
    slideCounter: 2
  });
  assert.notEqual(app2.preset, app1.preset);
  assert.notEqual(app2.letterStyle, app1.letterStyle);
  assert.notEqual(app2.transition, app1.transition);

  // When varyBgEveryNSlides triggers (animada has varyBgEveryNSlides = 3), background video rotates!
  const app3 = resolveSlideAppearance({
    profile: animada,
    parsedSlide: slide3,
    slideDescription: 'Refrão',
    itemType: 'song',
    previousAppearance: app2,
    songChanged: false,
    songSlideCount: 4,
    slideCounter: 4
  });
  assert.notEqual(app3.customMedia, app2.customMedia);

  // Inline [tag] override in Holyrics slide text still takes precedence over profile preset pool
  const tagged = parseSlideText('[minimal]\nSANTO É O SENHOR');
  const appTagged = resolveSlideAppearance({
    profile: animada,
    parsedSlide: tagged,
    itemType: 'song',
    previousAppearance: app3,
    songChanged: false,
    songSlideCount: 5,
    slideCounter: 5
  });
  assert.equal(appTagged.preset, 'wide-minimal');

  // Bible verses always default to Sombra Profunda (shadow) and normal case even when profile uses glow
  const bibleSlide = parseSlideText('E viu Deus que era boa a luz.', { preserveProse: true });
  const appBible = resolveSlideAppearance({
    profile: animada,
    parsedSlide: bibleSlide,
    itemType: 'bible',
    previousAppearance: appTagged,
    songChanged: true,
    songSlideCount: 1,
    slideCounter: 6
  });
  assert.equal(appBible.preset, 'clean-editorial');
  assert.equal(appBible.textCase, 'normal');
  assert.equal(appBible.textEffect, 'shadow');
});

test('sanitizeProfile validates custom profile fields and falls back cleanly on invalid inputs', () => {
  const custom = sanitizeProfile({
    id: 'Meu Estilo Especial!',
    name: 'Culto da Família',
    backgrounds: ['custom-media:particulas-ouro.mp4', 'eclipse-dark', 'invalid-bg'],
    presets: ['wide-minimal', 'bad-preset'],
    letterStyles: ['editorial-serif'],
    transitions: ['fade-blur', 'bad-tr'],
    accentColor: '#10b981',
    varyBgEveryNSlides: 4
  });
  assert.equal(custom.id, 'meu-estilo-especial');
  assert.equal(custom.name, 'Culto da Família');
  assert.deepEqual(custom.backgrounds, ['custom-media:particulas-ouro.mp4', 'eclipse-dark']);
  assert.deepEqual(custom.presets, ['wide-minimal']);
  assert.deepEqual(custom.transitions, ['fade-blur']);
  assert.equal(custom.accentColor, '#10B981');
  assert.equal(custom.varyBgEveryNSlides, 4);
});
