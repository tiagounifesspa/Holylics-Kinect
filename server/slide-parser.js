export const TAG_TO_PRESET = Object.freeze({
  brush: 'brush-impact',
  tech: 'tech-eclipse',
  minimal: 'wide-minimal',
  ribbon: 'ribbon-red',
  mixed: 'mixed-editorial',
  contrast: 'ribbon-contrast',
  clean: 'clean-editorial',
  poster: 'kinetic-poster',
  serif: 'worship-serif',
  neon: 'neon-frame',
  marker: 'highlight-marker',
  cascade: 'staircase-flow',
  cinema: 'cinema-bars',
  duotone: 'split-duotone',
  glass: 'glass-card',
  emerald: 'emerald-editorial',
  focus: 'worship-focus',
  orbit: 'golden-orbit',
  spotlight: 'glory-spotlight',
  jovem: 'jovem-karaoke',
  cromo: 'cromo-scan',
  y2k: 'cromo-y2k',
  liquido: 'neon-liquido',
  carimbo: 'carimbo-stamp'
});

export const PRESET_TAGS = Object.freeze(Object.keys(TAG_TO_PRESET));

const ORPHAN_CONNECTORS = new Set([
  'e', 'a', 'o', 'de', 'do', 'da', 'dos', 'das', 'em', 'no', 'na', 'nos', 'nas',
  'com', 'que', 'por', 'ao', 'aos', 'um', 'uma', 'seu', 'sua', 'teu', 'tua'
]);

const SECTION_LABEL_RE = /^\[(refr[aã]o|coro|chorus|verso|estrofe|ponte|bridge|pr[eé]-?refr[aã]o|pre-?chorus|intro|introdu[cç][aã]o|final|coda|tag|declama[cç][aã]o)(\s*\d*[a-z]?)?\]$/i;
const CHORUS_LABEL_RE = /^\[(refr[aã]o|coro|chorus)(\s*\d*[a-z]?)?\]$/i;
const PRESET_TAG_RE = /^\[(brush|tech|minimal|ribbon|mixed|contrast|clean|poster|serif|neon|marker|cascade|cinema|duotone|glass|emerald|focus|orbit|spotlight|jovem|cromo|y2k|liquido|carimbo)\]\s*/i;

export function stripMarkup(rawText) {
  if (typeof rawText !== 'string') return '';
  return rawText
    .replace(/\r\n?/g, '\n')
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '')
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/?[^>]+>/g, '')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'");
}

export function normalizeForCompare(text) {
  return stripMarkup(text)
    .replace(/\*\*/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

function parseSegments(lineText) {
  const segments = [];
  const regex = /\*\*([^*]+)\*\*/g;
  let lastIndex = 0;
  let match;
  while ((match = regex.exec(lineText)) !== null) {
    if (match.index > lastIndex) {
      segments.push({ text: lineText.slice(lastIndex, match.index), accent: false });
    }
    if (match[1]) {
      segments.push({ text: match[1], accent: true });
    }
    lastIndex = match.index + match[0].length;
  }
  if (lastIndex < lineText.length) {
    segments.push({ text: lineText.slice(lastIndex), accent: false });
  }
  if (segments.length === 0) {
    return [{ text: lineText, accent: false }];
  }
  return segments;
}

function cleanWordForConnectorCheck(word) {
  return word.replace(/[^a-zA-ZÀ-ÿ]/g, '').toLowerCase();
}

function tokenizeWithAccent(lineText) {
  const segments = parseSegments(lineText);
  const tokens = [];
  for (const seg of segments) {
    const parts = seg.text.split(/\s+/).filter(Boolean);
    for (const word of parts) {
      tokens.push({ word, accent: seg.accent });
    }
  }
  return tokens;
}

function tokensToLineObject(tokens) {
  const segments = [];
  for (let i = 0; i < tokens.length; i++) {
    const tok = tokens[i];
    const piece = i === 0 ? tok.word : ` ${tok.word}`;
    const last = segments[segments.length - 1];
    if (last && last.accent === tok.accent) {
      last.text += piece;
    } else if (i > 0 && last && last.accent !== tok.accent) {
      // Put space outside accent span when transitioning into/out of accent
      if (tok.accent) {
        last.text += ' ';
        segments.push({ text: tok.word, accent: true });
      } else {
        segments.push({ text: ` ${tok.word}`, accent: false });
      }
    } else {
      segments.push({ text: piece, accent: tok.accent });
    }
  }
  const text = segments.map(s => s.text).join('');
  return { text, segments: segments.length > 0 ? segments : [{ text: '', accent: false }] };
}

function splitBalancedLine(line) {
  const tokens = tokenizeWithAccent(line);
  const plain = tokens.map(t => t.word).join(' ');
  if (plain.length <= 22 || tokens.length < 4) {
    const segments = parseSegments(line);
    return [{ text: segments.map(s => s.text).join(''), segments }];
  }

  let targetLines = 2;
  if (plain.length > 95) {
    targetLines = 4;
  } else if (plain.length > 42 || tokens.length >= 7) {
    targetLines = 3;
  }
  targetLines = Math.min(targetLines, tokens.length);

  const lineGroups = [];
  let cursor = 0;

  for (let remaining = targetLines; remaining > 1; remaining--) {
    const restTextLen = tokens.slice(cursor).map(t => t.word).join(' ').length;
    const idealLen = restTextLen / remaining;

    let bestIdx = cursor + 1;
    let bestScore = Number.POSITIVE_INFINITY;
    const maxBreak = tokens.length - (remaining - 1);

    for (let i = cursor + 1; i <= maxBreak; i++) {
      const candidateLen = tokens.slice(cursor, i).map(t => t.word).join(' ').length;
      const lastWordClean = cleanWordForConnectorCheck(tokens[i - 1].word);
      let score = Math.abs(candidateLen - idealLen);
      if (ORPHAN_CONNECTORS.has(lastWordClean)) {
        score += 18;
      }
      if (score < bestScore) {
        bestScore = score;
        bestIdx = i;
      }
    }

    lineGroups.push(tokens.slice(cursor, bestIdx));
    cursor = bestIdx;
  }

  if (cursor < tokens.length) {
    lineGroups.push(tokens.slice(cursor));
  }

  return lineGroups.filter(g => g.length > 0).map(tokensToLineObject);
}

export function parseSlideText(rawText, options = {}) {
  const safeRaw = typeof rawText === 'string' ? rawText : '';
  const preserveProse = Boolean(options?.preserveProse);
  const stripped = stripMarkup(safeRaw);
  const rawLines = stripped
    .split('\n')
    .map(l => l.replace(/[ \t]+/g, ' ').trim())
    .filter(Boolean);

  let presetOverride = null;
  let isChorus = false;
  const contentLines = [];

  for (let i = 0; i < rawLines.length; i++) {
    let line = rawLines[i];
    if (i === 0 || contentLines.length === 0) {
      const tagMatch = line.match(PRESET_TAG_RE);
      if (tagMatch) {
        presetOverride = TAG_TO_PRESET[tagMatch[1].toLowerCase()] || null;
        line = line.slice(tagMatch[0].length).trim();
        if (!line) continue;
      }
    }

    if (SECTION_LABEL_RE.test(line)) {
      if (CHORUS_LABEL_RE.test(line)) {
        isChorus = true;
      }
      continue;
    }

    contentLines.push(line);
  }

  let lines;
  if (contentLines.length === 1 && !preserveProse) {
    lines = splitBalancedLine(contentLines[0]);
  } else {
    lines = [];
    for (const line of contentLines) {
      const plainCheck = line.replace(/\*\*/g, '');
      if (!preserveProse && plainCheck.length > 64) {
        lines.push(...splitBalancedLine(line));
      } else {
        const segments = parseSegments(line);
        const plain = segments.map(s => s.text).join('');
        lines.push({ text: plain, segments });
      }
    }
  }

  const cleanText = lines.map(l => l.text).join('\n');
  const words = cleanText ? cleanText.split(/\s+/).filter(Boolean) : [];

  return {
    rawText: safeRaw,
    cleanText,
    lines,
    presetOverride,
    isChorus,
    totalChars: cleanText.replace(/\n/g, '').length,
    wordCount: words.length,
    isEmpty: lines.length === 0
  };
}
