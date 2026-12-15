import test from 'node:test';
import assert from 'node:assert/strict';
import { parseSlideText } from '../server/slide-parser.js';
import { selectPreset, shouldDisplayItemType, isChorusDescription } from '../server/style-engine.js';

test('filters non-song item types based on contentFilter including Bible support', () => {
  assert.equal(shouldDisplayItemType('song', 'songs-only'), true);
  assert.equal(shouldDisplayItemType('verse', 'songs-only'), false);
  assert.equal(shouldDisplayItemType('bible', 'songs-only'), false);
  assert.equal(shouldDisplayItemType('text', 'songs-only'), false);

  assert.equal(shouldDisplayItemType('bible', 'songs-and-bible'), true);
  assert.equal(shouldDisplayItemType('verse', 'songs-and-bible'), true);
  assert.equal(shouldDisplayItemType('bible_verse', 'songs-and-bible'), true);
  assert.equal(shouldDisplayItemType('text', 'songs-and-bible'), false);

  assert.equal(shouldDisplayItemType('image', 'songs-and-text'), false);
  assert.equal(shouldDisplayItemType('bible', 'songs-and-text'), true);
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
