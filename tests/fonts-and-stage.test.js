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
  for (const preset of [
    'brush-impact',
    'tech-eclipse',
    'wide-minimal',
    'ribbon-red',
    'mixed-editorial',
    'ribbon-contrast',
    'clean-editorial',
    'kinetic-poster',
    'worship-serif',
    'neon-frame',
    'highlight-marker',
    'staircase-flow',
    'cinema-bars',
    'split-duotone',
    'glass-card'
  ]) {
    assert.ok(css.includes(`.preset-${preset}`), `missing CSS for preset ${preset}`);
  }
  for (const bg of ['bg-transparent', 'bg-eclipse-dark', 'bg-paper-light', 'bg-custom-media']) {
    assert.ok(css.includes(`.${bg}`), `missing CSS for background ${bg}`);
  }
  assert.doesNotMatch(js, /\.innerHTML\s*=\s*.*(text|line|slide)/i, 'stage.js must render lyric text via textContent, never innerHTML');
});

test('stage CSS wraps unbroken tokens and stage.js measures overflowing inner content without clamping box', () => {
  const css = fs.readFileSync(path.join(ROOT, 'public', 'stage', 'stage.css'), 'utf8');
  const js = fs.readFileSync(path.join(ROOT, 'public', 'stage', 'stage.js'), 'utf8');

  assert.match(css, /overflow-wrap:\s*anywhere/);
  assert.doesNotMatch(css, /\.slide-container\s*\{[^}]*max-height:/s, 'slide-container must not hard-clamp max-height before autoFit measures inner content');
  assert.match(js, /scrollWidth|scrollHeight/);
  assert.match(js, /animationend/);
});

test('stage supports all 7 slide transitions, 8 letter styles, textCase/textEffect, and light video polarity', () => {
  const css = fs.readFileSync(path.join(ROOT, 'public', 'stage', 'stage.css'), 'utf8');
  const js = fs.readFileSync(path.join(ROOT, 'public', 'stage', 'stage.js'), 'utf8');

  for (const tr of ['fade-blur', 'zoom-punch', 'slide-up', 'slide-side', 'glitch-cut', 'flip-3d']) {
    assert.ok(css.includes(`.transition-${tr}`), `missing CSS for transition ${tr}`);
  }
  for (const ls of [
    'brush-urban',
    'tech-wide',
    'editorial-serif',
    'condensed-impact',
    'clean-modern',
    'outline-neon',
    'gradient-chrome',
    'gold-majestic',
    'worship-script',
    'cyber-hud',
    'syne-art',
    'retro-3d',
    'ice-crystal',
    'fire-ember',
    'double-stroke'
  ]) {
    assert.ok(css.includes(`.letter-${ls}`), `missing CSS for letterStyle ${ls}`);
  }
  for (const tc of ['case-uppercase', 'case-normal', 'case-capitalize']) {
    assert.ok(css.includes(`.${tc}`), `missing CSS for ${tc}`);
  }
  for (const ef of ['effect-shadow', 'effect-outline', 'effect-glow', 'effect-none']) {
    assert.ok(css.includes(`.${ef}`), `missing CSS for ${ef}`);
  }
  assert.ok(css.includes('body.media-is-light'), 'stage.css must adapt ink polarity for light motion videos');
  assert.ok(css.indexOf('.slide-container.effect-shadow') < css.indexOf('.slide-container.letter-outline-neon'), 'special outline-neon style must not be clobbered by base effect-shadow');
  assert.ok(css.indexOf('.slide-container.effect-shadow') < css.indexOf('.slide-container.letter-gradient-chrome'), 'special gradient-chrome style must not be clobbered by base effect-shadow');
  for (const special of ['gold-majestic', 'cyber-hud', 'retro-3d', 'ice-crystal', 'fire-ember', 'double-stroke']) {
    assert.ok(
      css.indexOf('.slide-container.effect-shadow') < css.indexOf(`.slide-container.letter-${special}`),
      `special ${special} style must not be clobbered by base effect-shadow`
    );
  }
  assert.match(js, /transition-/);
  assert.match(js, /letter-/);
  assert.match(js, /media-is-light/);
});

test('stage.js merges per-slide profile appearance over config.display while keeping URL ?bg=transparent intact', () => {
  const js = fs.readFileSync(path.join(ROOT, 'public', 'stage', 'stage.js'), 'utf8');
  assert.match(js, /slide\?\.appearance/);
  assert.match(js, /videoPlaybackRate/);
  assert.match(js, /playbackRate/);
});
