import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();

function readControlJsBundle() {
  const files = [
    path.join(ROOT, 'public', 'shared', 'catalog.js'),
    path.join(ROOT, 'public', 'control', 'control.js'),
    path.join(ROOT, 'public', 'control', 'js', 'api.js'),
    path.join(ROOT, 'public', 'control', 'js', 'confirm-modal.js'),
    path.join(ROOT, 'public', 'control', 'js', 'live-extras.js')
  ];
  return files.filter(f => fs.existsSync(f)).map(f => fs.readFileSync(f, 'utf8')).join('\n');
}

test('control panel includes PT-BR sections, latched blackout, simulator with exemplo1 lyrics, and zero CDN links', () => {
  const html = fs.readFileSync(path.join(ROOT, 'public', 'control', 'index.html'), 'utf8');
  const js = readControlJsBundle();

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

test('control.js gates arrow shortcuts behind simulatorMode, auto-persists first customMedia, and handles SSE disconnect', () => {
  const js = fs.readFileSync(path.join(ROOT, 'public', 'control', 'control.js'), 'utf8');

  assert.match(js, /if\s*\(!currentState\?\.simulatorMode\)\s*return/, 'arrow keys must be gated behind simulatorMode');
  assert.match(js, /es\.onerror\s*=/, 'control.js SSE must handle disconnect visibly');
  assert.match(js, /custom-media[\s\S]{0,280}customMedia\s*[:=]\s*backgrounds\[0\]/, 'activating custom-media with single file must persist backgrounds[0]');
});

test('control panel exposes visual motion video gallery, slide transition selector, and letter style/case/effect controls', () => {
  const html = fs.readFileSync(path.join(ROOT, 'public', 'control', 'index.html'), 'utf8');
  const js = readControlJsBundle();

  assert.match(html, /Transi[çc][ãa]o/i);
  assert.match(html, /Estilo(s)? de Letra/i);
  assert.match(html, /id="motion-gallery"/);
  assert.match(html, /id="transition-grid"/);
  assert.match(html, /id="letter-style-grid"/);
  assert.match(html, /id="select-text-case"/);
  assert.match(html, /id="select-text-effect"/);

  for (const tr of ['fade-blur', 'zoom-punch', 'slide-up', 'slide-side', 'glitch-cut', 'flip-3d']) {
    assert.ok(js.includes(tr), `control.js missing transition ${tr}`);
  }
  for (const ls of ['brush-urban', 'tech-wide', 'editorial-serif', 'condensed-impact', 'clean-modern', 'outline-neon', 'gradient-chrome']) {
    assert.ok(js.includes(ls), `control.js missing letterStyle ${ls}`);
  }
});

test('control panel implements pro editor studio shell with organized navigation menu and tab panels', () => {
  const html = fs.readFileSync(path.join(ROOT, 'public', 'control', 'index.html'), 'utf8');
  const css = fs.readFileSync(path.join(ROOT, 'public', 'control', 'control.css'), 'utf8');
  const js = fs.readFileSync(path.join(ROOT, 'public', 'control', 'control.js'), 'utf8');

  assert.match(html, /class="studio-nav"/);
  for (const tab of ['live', 'backgrounds', 'typography', 'transitions', 'integration']) {
    assert.ok(html.includes(`data-tab="${tab}"`), `missing menu tab button for ${tab}`);
    assert.ok(html.includes(`data-panel="${tab}"`), `missing workspace panel for ${tab}`);
  }
  assert.match(html, /class="program-monitor"/);
  assert.match(html, /class="inspector-pane"/);
  assert.match(css, /\.studio-shell/);
  assert.match(js, /setActiveTab/);
});

test('Fundos & Vídeos renders both background modes and motion videos as visual cards, and card clicks apply returned state immediately', () => {
  const html = fs.readFileSync(path.join(ROOT, 'public', 'control', 'index.html'), 'utf8');
  const css = fs.readFileSync(path.join(ROOT, 'public', 'control', 'control.css'), 'utf8');
  const js = fs.readFileSync(path.join(ROOT, 'public', 'control', 'control.js'), 'utf8');

  assert.match(css, /\.bg-card\b/);
  assert.match(css, /\.media-card\b/);
  assert.match(js, /bg-card/);
  assert.match(js, /applyConfigPatch/);
  assert.match(js, /renderState\(res\.state\)/);
  assert.match(html, /id="bg-grid"/);
  assert.match(html, /id="motion-gallery"/);
  assert.match(html, /id="btn-add-video"/);
  assert.match(html, /id="input-add-video"/);
  assert.doesNotMatch(html, /id="select-custom-media"/);
  assert.doesNotMatch(html, /Arquivo ativo:/i);
  assert.match(js, /\/api\/backgrounds\/upload/);
  assert.doesNotMatch(js, /select-custom-media/);
});

test('control panel provides Predefinições studio tab, profile editor modal, and per-song linking UI', () => {
  const html = fs.readFileSync(path.join(ROOT, 'public', 'control', 'index.html'), 'utf8');
  const js = fs.readFileSync(path.join(ROOT, 'public', 'control', 'control.js'), 'utf8');

  assert.ok(html.includes('data-tab="profiles"'), 'missing Predefinições menu item');
  assert.ok(html.includes('data-panel="profiles"'), 'missing Predefinições panel');
  assert.match(html, /id="profiles-grid"/);
  assert.match(html, /id="song-link-form"/);
  assert.match(html, /id="song-links-list"/);
  assert.match(html, /id="profile-editor"/);
  assert.match(js, /\/api\/profiles\/activate/);
  assert.match(js, /\/api\/profiles\/song-link/);
});

test('Predefinições screen renders visual card carousel with navigation arrows and live interactive editor preview for every adjustment', () => {
  const html = fs.readFileSync(path.join(ROOT, 'public', 'control', 'index.html'), 'utf8');
  const css = fs.readFileSync(path.join(ROOT, 'public', 'control', 'control.css'), 'utf8');
  const js = fs.readFileSync(path.join(ROOT, 'public', 'control', 'control.js'), 'utf8');

  assert.match(html, /class="profiles-carousel-wrap"/);
  assert.match(html, /id="btn-prof-prev"/);
  assert.match(html, /id="btn-prof-next"/);
  assert.match(html, /id="pe-live-preview"/);
  assert.match(html, /id="btn-pe-next-sample"/);
  assert.match(css, /\.profiles-carousel-track/);
  assert.match(css, /\.profile-visual-stage/);
  assert.match(css, /\.pe-visual-card/);
  assert.match(css, /\.pe-live-stage/);
  assert.match(js, /updateProfileEditorPreview/);
});

test('control panel adopts SPresenter right output column, fixes Live Inspector controls, and exposes Bible filter', () => {
  const html = fs.readFileSync(path.join(ROOT, 'public', 'control', 'index.html'), 'utf8');
  const css = fs.readFileSync(path.join(ROOT, 'public', 'control', 'control.css'), 'utf8');
  const js = fs.readFileSync(path.join(ROOT, 'public', 'control', 'control.js'), 'utf8');

  assert.match(html, /class="studio-output-col"/);
  assert.match(html, /id="btn-reset-overrides"/);
  assert.match(html, /id="range-video-speed"/);
  assert.match(html, /id="video-speed-val"/);
  assert.ok(html.indexOf('id="range-scrim"') < html.indexOf('id="range-video-speed"'), 'video speed slider must be placed below scrim slider');
  assert.match(html, /value="songs-and-bible"/);
  assert.match(css, /\.studio-output-col/);
  assert.match(js, /videoPlaybackRate/);
  assert.match(js, /\/api\/overrides\/reset/);
  assert.match(js, /BÍBLIA • João 3:16/);
});

test('control panel exposes all 15 kinetic layouts with visual preview classes in Typography and Profile Editor', () => {
  const css = fs.readFileSync(path.join(ROOT, 'public', 'control', 'control.css'), 'utf8');
  const js = readControlJsBundle();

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
    assert.ok(js.includes(`'${preset}'`), `control.js missing preset ${preset}`);
    assert.ok(css.includes(`.mini-${preset}`), `control.css missing mini preview class .mini-${preset}`);
    assert.ok(css.includes(`.pe-preset-${preset}`), `control.css missing live editor preview .pe-preset-${preset}`);
  }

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

  for (const ls of newLetterStyles) {
    assert.ok(js.includes(`'${ls}'`), `control.js missing letterStyle ${ls}`);
    assert.ok(css.includes(`.sample-${ls}`), `control.css missing sample class .sample-${ls}`);
    assert.ok(css.includes(`.pe-letter-${ls}`), `control.css missing live editor preview .pe-letter-${ls}`);
  }
});

test('Integração Holyrics exposes simplified Plugin Holyrics URL form with Save/Connect, Test, Disconnect, and all-projections filter', () => {
  const html = fs.readFileSync(path.join(ROOT, 'public', 'control', 'index.html'), 'utf8');
  const css = fs.readFileSync(path.join(ROOT, 'public', 'control', 'control.css'), 'utf8');
  const js = fs.readFileSync(path.join(ROOT, 'public', 'control', 'control.js'), 'utf8');

  assert.match(html, /id="conn-hero-card"/);
  assert.match(html, /id="input-plugin-url"/);
  assert.match(html, /id="btn-quick-connect"/);
  assert.match(html, /id="btn-test-holyrics"/);
  assert.match(html, /id="btn-quick-disconnect"/);
  assert.match(html, /Plugin Holyrics/i);
  assert.match(html, /value="all"/);
  assert.match(css, /\.btn-connect-hero/);
  assert.match(css, /\.conn-hero-card/);
  assert.match(js, /\/api\/holyrics\/connect/);
  assert.match(js, /\/api\/holyrics\/test/);
  assert.match(js, /\/api\/holyrics\/disconnect/);
  assert.match(js, /renderConnectionHero/);
});

test('interactive HTML documentation page covers Holyrics 1-click connection, usage guide, zero external CDNs, and opens inside the same screen in /control', () => {
  const controlHtml = fs.readFileSync(path.join(ROOT, 'public', 'control', 'index.html'), 'utf8');
  const controlJs = fs.readFileSync(path.join(ROOT, 'public', 'control', 'control.js'), 'utf8');
  const docsHtml = fs.readFileSync(path.join(ROOT, 'public', 'docs', 'index.html'), 'utf8');

  assert.ok(controlHtml.includes('data-tab="docs"'), 'sidebar must open docs as an in-page tab');
  assert.ok(controlHtml.includes('data-panel="docs"'), 'studio must include in-page docs panel');
  assert.match(controlHtml, /id="docs-frame"/);
  assert.match(controlHtml, /id="btn-open-docs-connect"/);
  assert.doesNotMatch(controlHtml, /href="\/docs[^"]*"[^>]*target="_blank"/i, 'docs must not open in a new tab');
  assert.match(controlJs, /\/docs\?embed=1/);

  // Zero external CDN URLs (only localhost / 127.0.0.1 examples allowed)
  const urls = docsHtml.match(/https?:\/\/[^\s"'<>`]+/gi) || [];
  for (const u of urls) {
    assert.match(u, /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?/i, `unexpected external URL in docs HTML: ${u}`);
  }

  assert.match(docsHtml, /is-embedded/);
  assert.match(docsHtml, /id="conexao-holyrics"/);
  assert.match(docsHtml, /id="operacao-studio"/);
  assert.match(docsHtml, /id="telao-obs"/);
  assert.match(docsHtml, /id="checklist"/);
  assert.match(docsHtml, /id="solucao-problemas"/);
  assert.match(docsHtml, /Conectar Kinetic/);
  assert.match(docsHtml, /GetCurrentPresentation/);
  assert.match(docsHtml, /\/api\/trigger-script/);
});
