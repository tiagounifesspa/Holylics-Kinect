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

test('preserves multi-word **accent** highlights cleanly across auto-reflow line breaks without leaking asterisks', () => {
  const res = parseSlideText('Vinde **todos os povos da terra** cantar ao Senhor');
  assert.ok(res.lines.length >= 2);
  for (const line of res.lines) {
    assert.equal(line.text.includes('*'), false, `leaked asterisk in line: ${line.text}`);
  }
  const accentedText = res.lines
    .flatMap(l => l.segments)
    .filter(s => s.accent)
    .map(s => s.text)
    .join(' ')
    .replace(/\s+/g, ' ')
    .trim();
  assert.equal(accentedText, 'todos os povos da terra');
});

test('extracts inline preset tags for all new kinetic layouts', () => {
  const cases = [
    ['[poster]\nPODEROSO DEUS', 'kinetic-poster'],
    ['[serif]\nTua graça me basta', 'worship-serif'],
    ['[neon]\nSANTO É O SENHOR', 'neon-frame'],
    ['[marker]\nCOM A CHAMA', 'highlight-marker'],
    ['[cascade]\nEXALTADO ÉS', 'staircase-flow'],
    ['[cinema]\nRei dos Reis', 'cinema-bars'],
    ['[duotone]\nALELUIA', 'split-duotone'],
    ['[glass]\nEM TUA LUZ', 'glass-card']
  ];
  for (const [input, expected] of cases) {
    const res = parseSlideText(input);
    assert.equal(res.presetOverride, expected, `failed to parse tag in "${input}"`);
  }
});
