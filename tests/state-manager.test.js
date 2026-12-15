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

  nowRef.t = 1400;
  mgr.applyIncomingSlide({ text: 'SLIDE ANTERIOR', title: 'Fé', slideNumber: 3, itemType: 'song', visible: true }, 'poll');
  assert.equal(mgr.getSnapshot().liveSlide.parsed.cleanText, 'FÉ NA TERRA?');

  nowRef.t = 3000;
  mgr.applyIncomingSlide({ text: 'fé na terra?', title: 'Fé', slideNumber: 4, itemType: 'song', visible: true }, 'poll');
  assert.equal(mgr.getSnapshot().liveSlide.preset, 'ribbon-contrast');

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

test('preserves sticky webhook preset across tagged slides and unrelated onConfigChanged updates, and honors GetCPInfo fallback', () => {
  const nowRef = { t: 1000 };
  const { mgr, setCfg } = makeManager(nowRef);

  // Tagged webhook slide with explicit preset
  mgr.applyIncomingSlide({
    text: '[Refrão]\nCOM A CHAMA\nACESA',
    title: 'Chama',
    slideNumber: 2,
    itemType: 'song',
    visible: true,
    preset: 'ribbon-contrast'
  }, 'webhook');
  assert.equal(mgr.getSnapshot().liveSlide.preset, 'ribbon-contrast');

  // Unrelated config change (accent color) keeps active explicit preset intact
  const nextCfg = structuredClone(DEFAULT_CONFIG);
  nextCfg.display.accentColor = '#2563EB';
  setCfg(nextCfg);
  assert.equal(mgr.getSnapshot().liveSlide.preset, 'ribbon-contrast');

  // Subsequent poll after 1500ms with same tagged text preserves sticky preset
  nowRef.t = 3000;
  mgr.applyIncomingSlide({
    text: '[Refrão]\nCOM A CHAMA\nACESA',
    title: 'Chama',
    slideNumber: 2,
    itemType: 'song',
    visible: true
  }, 'poll');
  assert.equal(mgr.getSnapshot().liveSlide.preset, 'ribbon-contrast');

  // GetCPInfo fallback displays even when contentFilter is songs-only if useCpInfoFallback is enabled
  const cpCfg = structuredClone(DEFAULT_CONFIG);
  cpCfg.holyrics.useCpInfoFallback = true;
  cpCfg.display.contentFilter = 'songs-only';
  setCfg(cpCfg);
  mgr.applyIncomingSlide({
    text: 'Aviso do Painel',
    title: 'Painel de Comunicação',
    itemType: 'cp_announcement',
    visible: true
  }, 'poll');
  assert.equal(mgr.getSnapshot().liveSlide.visible, true);
  assert.equal(mgr.getSnapshot().liveSlide.preset, 'clean-editorial');

  // Toggling contentFilter to songs-and-text reveals a pending text slide immediately
  mgr.applyIncomingSlide({ text: 'Texto geral', itemType: 'text', visible: true }, 'webhook');
  assert.equal(mgr.getSnapshot().liveSlide.visible, false);
  const textCfg = structuredClone(cpCfg);
  textCfg.display.contentFilter = 'songs-and-text';
  setCfg(textCfg);
  assert.equal(mgr.getSnapshot().liveSlide.visible, true);
  assert.equal(mgr.getSnapshot().liveSlide.preset, 'clean-editorial');
});

test('applies linked song profile ("Poderoso Deus" -> adoracao) and varies video/layout/letter/transition across slides', () => {
  const nowRef = { t: 1000 };
  const { mgr, setCfg } = makeManager(nowRef);
  const cfg = structuredClone(DEFAULT_CONFIG);
  cfg.activeProfileId = 'animada';
  cfg.songProfiles = {
    'poderoso deus': { title: 'Poderoso Deus', profileId: 'adoracao' }
  };
  setCfg(cfg);

  // Song linked to 'adoracao' automatically switches appearance to adoracao pools
  mgr.applyIncomingSlide({
    text: 'AO QUE ESTÁ\nASSENTADO NO TRONO',
    title: 'Poderoso Deus',
    slideNumber: 1,
    itemType: 'song',
    visible: true
  }, 'poll');
  const s1 = mgr.getSnapshot().liveSlide;
  assert.equal(s1.appearance.profileId, 'adoracao');
  assert.equal(s1.appearance.accentColor, '#F5A623');
  assert.ok(['aurora-adoracao.mp4', 'particulas-ouro.mp4'].includes(s1.appearance.customMedia));

  // Next slide in same song varies preset/letterStyle/transition within 'adoracao'
  nowRef.t = 2000;
  mgr.applyIncomingSlide({
    text: 'PODEROSO DEUS\nREI DOS REIS',
    title: 'Poderoso Deus',
    slideNumber: 2,
    itemType: 'song',
    visible: true
  }, 'poll');
  const s2 = mgr.getSnapshot().liveSlide;
  assert.equal(s2.appearance.profileId, 'adoracao');
  assert.notEqual(s2.appearance.preset, s1.appearance.preset);

  // Switching to another song with no specific link uses global activeProfileId ('animada')
  nowRef.t = 3000;
  mgr.applyIncomingSlide({
    text: 'COM A CHAMA\nACESA',
    title: 'Meia-Noite',
    slideNumber: 1,
    itemType: 'song',
    visible: true
  }, 'poll');
  const s3 = mgr.getSnapshot().liveSlide;
  assert.equal(s3.appearance.profileId, 'animada');
  assert.ok(['ondas-neon.mp4', 'eclipse-fogo.mp4'].includes(s3.appearance.customMedia));
});

test('Live Inspector config patches override active profile immediately and clearLiveOverrides restores defaults', () => {
  const nowRef = { t: 1000 };
  let cfg = structuredClone(DEFAULT_CONFIG);
  cfg.activeProfileId = 'adoracao';
  const mgr = createStateManager({ getConfig: () => cfg, now: () => nowRef.t });

  mgr.applyIncomingSlide({
    text: 'PODEROSO DEUS',
    title: 'Poderoso Deus',
    slideNumber: 1,
    itemType: 'song',
    visible: true
  }, 'poll');
  assert.equal(mgr.getSnapshot().liveSlide.appearance.fontScale, 100);
  assert.equal(mgr.getSnapshot().liveSlide.appearance.textEffect, 'shadow');

  // Simulate operator tweaking Live Inspector controls while profile is active
  cfg = {
    ...cfg,
    display: {
      ...cfg.display,
      fontScale: 135,
      scrimOpacity: 0.65,
      accentColor: '#2563EB',
      textEffect: 'outline'
    }
  };
  mgr.onConfigChanged({
    display: { fontScale: 135, scrimOpacity: 0.65, accentColor: '#2563EB', textEffect: 'outline' }
  });

  const live = mgr.getSnapshot().liveSlide;
  assert.equal(live.appearance.fontScale, 135);
  assert.equal(live.appearance.scrimOpacity, 0.65);
  assert.equal(live.appearance.accentColor, '#2563EB');
  assert.equal(live.appearance.textEffect, 'outline');

  // Next slide keeps operator's live overrides active
  nowRef.t = 2000;
  mgr.applyIncomingSlide({
    text: 'REI DOS REIS',
    title: 'Poderoso Deus',
    slideNumber: 2,
    itemType: 'song',
    visible: true
  }, 'poll');
  assert.equal(mgr.getSnapshot().liveSlide.appearance.fontScale, 135);
  assert.equal(mgr.getSnapshot().liveSlide.appearance.accentColor, '#2563EB');

  // Resetting overrides restores Adoração defaults
  mgr.clearLiveOverrides();
  assert.equal(mgr.getSnapshot().liveSlide.appearance.fontScale, 100);
  assert.equal(mgr.getSnapshot().liveSlide.appearance.accentColor, '#F5A623');

  // Setting a live letterStyle override and then reverting to 'preset' restores clean profile letterStyle immediately
  const originalLetter = mgr.getSnapshot().liveSlide.appearance.letterStyle;
  cfg = { ...cfg, display: { ...cfg.display, letterStyle: 'cyber-hud' } };
  mgr.onConfigChanged({ display: { letterStyle: 'cyber-hud' } });
  assert.equal(mgr.getSnapshot().liveSlide.appearance.letterStyle, 'cyber-hud');

  cfg = { ...cfg, display: { ...cfg.display, letterStyle: 'preset' } };
  mgr.onConfigChanged({ display: { letterStyle: 'preset' } });
  assert.equal(mgr.getSnapshot().liveSlide.appearance.letterStyle, originalLetter);
});

test('displays Bible verses by default with clean-editorial layout and preserves readable prose', () => {
  const nowRef = { t: 1000 };
  const { mgr } = makeManager(nowRef);
  mgr.applyIncomingSlide({
    text: 'João 3:16 - Porque Deus tanto amou o mundo que deu o seu Filho Unigênito.',
    title: '',
    itemType: 'bible',
    visible: true
  }, 'webhook');

  const slide = mgr.getSnapshot().liveSlide;
  assert.equal(slide.visible, true);
  assert.equal(slide.itemType, 'bible');
  assert.equal(slide.title, 'João 3:16');
  assert.equal(slide.preset, 'clean-editorial');
  assert.equal(slide.parsed.lines.length, 1);
});
