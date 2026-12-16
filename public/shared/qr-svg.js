// =========================================================================
// Gerador Offline de QR Code em SVG (Byte Mode, ECC Level L, Versões 1..6)
// Zero dependências externas — ideal para URLs LAN e avisos no telão
// =========================================================================

const GF_EXP = new Uint8Array(512);
const GF_LOG = new Uint8Array(256);
(() => {
  let x = 1;
  for (let i = 0; i < 255; i++) {
    GF_EXP[i] = x;
    GF_LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i++) GF_EXP[i] = GF_EXP[i - 255];
})();

function gfMul(a, b) {
  if (a === 0 || b === 0) return 0;
  return GF_EXP[GF_LOG[a] + GF_LOG[b]];
}

function rsGeneratorPoly(degree) {
  let poly = [1];
  for (let i = 0; i < degree; i++) {
    const next = new Array(poly.length + 1).fill(0);
    const factor = GF_EXP[i];
    for (let j = 0; j < poly.length; j++) {
      next[j] ^= poly[j];
      next[j + 1] ^= gfMul(poly[j], factor);
    }
    poly = next;
  }
  return poly;
}

function rsRemainder(data, ecCount) {
  const gen = rsGeneratorPoly(ecCount);
  const res = new Uint8Array(ecCount);
  for (const byte of data) {
    const factor = byte ^ res[0];
    res.copyWithin(0, 1);
    res[ecCount - 1] = 0;
    if (factor !== 0) {
      for (let j = 0; j < ecCount; j++) {
        res[j] ^= gfMul(gen[j + 1], factor);
      }
    }
  }
  return res;
}

// Single-block ECC-L versions 1..6 (capacities up to 134 bytes — plenty for local URLs/links)
const VERSION_SPECS = [
  null,
  { size: 21, dataBytes: 19, ecBytes: 7, blocks: 1, align: [] },
  { size: 25, dataBytes: 34, ecBytes: 10, blocks: 1, align: [6, 18] },
  { size: 29, dataBytes: 55, ecBytes: 15, blocks: 1, align: [6, 22] },
  { size: 33, dataBytes: 80, ecBytes: 20, blocks: 1, align: [6, 26] },
  { size: 37, dataBytes: 108, ecBytes: 26, blocks: 1, align: [6, 30] },
  { size: 41, dataBytes: 136, ecBytes: 18, blocks: 2, align: [6, 34] }
];

function encodeByteData(text) {
  const bytes = Array.from(new TextEncoder().encode(String(text || '').slice(0, 128)));
  let version = 1;
  while (version < VERSION_SPECS.length && (bytes.length + 3) > VERSION_SPECS[version].dataBytes) {
    version++;
  }
  if (version >= VERSION_SPECS.length) version = VERSION_SPECS.length - 1;
  const spec = VERSION_SPECS[version];
  const maxPayload = spec.dataBytes - 2;
  const payload = bytes.slice(0, maxPayload);

  const bits = [];
  const pushBits = (val, len) => {
    for (let i = len - 1; i >= 0; i--) bits.push((val >> i) & 1);
  };
  pushBits(0b0100, 4); // Byte mode
  pushBits(payload.length, 8);
  for (const b of payload) pushBits(b, 8);

  const totalDataBits = spec.dataBytes * 8;
  for (let i = 0; i < 4 && bits.length < totalDataBits; i++) bits.push(0);
  while (bits.length % 8 !== 0) bits.push(0);

  const data = [];
  for (let i = 0; i < bits.length; i += 8) {
    let b = 0;
    for (let j = 0; j < 8; j++) b = (b << 1) | bits[i + j];
    data.push(b);
  }
  const padBytes = [0xec, 0x11];
  let p = 0;
  while (data.length < spec.dataBytes) {
    data.push(padBytes[p % 2]);
    p++;
  }

  // Split into blocks & interleave
  const blockLen = Math.floor(spec.dataBytes / spec.blocks);
  const dataBlocks = [];
  const ecBlocks = [];
  for (let b = 0; b < spec.blocks; b++) {
    const slice = data.slice(b * blockLen, (b + 1) * blockLen);
    dataBlocks.push(slice);
    ecBlocks.push(Array.from(rsRemainder(slice, spec.ecBytes)));
  }

  const codewords = [];
  for (let i = 0; i < blockLen; i++) {
    for (let b = 0; b < spec.blocks; b++) codewords.push(dataBlocks[b][i]);
  }
  for (let i = 0; i < spec.ecBytes; i++) {
    for (let b = 0; b < spec.blocks; b++) codewords.push(ecBlocks[b][i]);
  }
  return { version, spec, codewords };
}

function buildQrMatrix(text) {
  const { version, spec, codewords } = encodeByteData(text);
  const n = spec.size;
  const mat = Array.from({ length: n }, () => new Int8Array(n)); // 0=unset, 1=dark, -1=light
  const reserved = Array.from({ length: n }, () => new Uint8Array(n));

  const setMod = (r, c, dark, isFunc = true) => {
    if (r < 0 || c < 0 || r >= n || c >= n) return;
    mat[r][c] = dark ? 1 : -1;
    if (isFunc) reserved[r][c] = 1;
  };

  const drawFinder = (tr, tc) => {
    for (let dr = -1; dr <= 7; dr++) {
      for (let dc = -1; dc <= 7; dc++) {
        const r = tr + dr;
        const c = tc + dc;
        if (r < 0 || c < 0 || r >= n || c >= n) continue;
        const inside = dr >= 0 && dr <= 6 && dc >= 0 && dc <= 6;
        const dark = inside && (
          dr === 0 || dr === 6 || dc === 0 || dc === 6 ||
          (dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4)
        );
        setMod(r, c, dark, true);
      }
    }
  };

  drawFinder(0, 0);
  drawFinder(0, n - 7);
  drawFinder(n - 7, 0);

  // Alignment patterns
  const align = spec.align;
  for (const r of align) {
    for (const c of align) {
      if ((r === 6 && c === 6) || (r === 6 && c === n - 7) || (r === n - 7 && c === 6)) continue;
      for (let dr = -2; dr <= 2; dr++) {
        for (let dc = -2; dc <= 2; dc++) {
          const dark = Math.abs(dr) === 2 || Math.abs(dc) === 2 || (dr === 0 && dc === 0);
          setMod(r + dr, c + dc, dark, true);
        }
      }
    }
  }

  // Timing patterns
  for (let i = 8; i < n - 8; i++) {
    setMod(6, i, i % 2 === 0, true);
    setMod(i, 6, i % 2 === 0, true);
  }

  // Dark module
  setMod(4 * version + 9, 8, true, true);

  // Reserve format info areas
  for (let i = 0; i <= 8; i++) {
    if (!reserved[8][i]) reserved[8][i] = 1;
    if (!reserved[i][8]) reserved[i][8] = 1;
  }
  for (let i = 0; i < 8; i++) {
    reserved[8][n - 1 - i] = 1;
    reserved[n - 1 - i][8] = 1;
  }

  // Place data bits with mask 0 ((r + c) % 2 === 0)
  const bits = [];
  for (const cw of codewords) {
    for (let i = 7; i >= 0; i--) bits.push((cw >> i) & 1);
  }
  let bitIdx = 0;
  let up = true;
  for (let col = n - 1; col >= 1; col -= 2) {
    if (col === 6) col--;
    for (let step = 0; step < n; step++) {
      const r = up ? (n - 1 - step) : step;
      for (let dc = 0; dc < 2; dc++) {
        const c = col - dc;
        if (reserved[r][c]) continue;
        const rawBit = bitIdx < bits.length ? bits[bitIdx++] : 0;
        const masked = rawBit ^ (((r + c) % 2 === 0) ? 1 : 0);
        mat[r][c] = masked ? 1 : -1;
      }
    }
    up = !up;
  }

  // Format information for ECC-L (01) + Mask 0 (000) -> 01000 -> BCH(15,5) ^ 0x5412 = 0x77C4
  const formatBits = 0x77c4;
  const fBit = (i) => ((formatBits >> i) & 1) === 1;
  const topLeftCoords = [
    [8, 0], [8, 1], [8, 2], [8, 3], [8, 4], [8, 5], [8, 7], [8, 8],
    [7, 8], [5, 8], [4, 8], [3, 8], [2, 8], [1, 8], [0, 8]
  ];
  for (let i = 0; i < 15; i++) {
    const [r, c] = topLeftCoords[i];
    mat[r][c] = fBit(14 - i) ? 1 : -1;
  }
  for (let i = 0; i < 8; i++) {
    mat[8][n - 1 - i] = fBit(i) ? 1 : -1;
  }
  for (let i = 0; i < 7; i++) {
    mat[n - 7 + i][8] = fBit(14 - i) ? 1 : -1;
  }

  return mat;
}

export function createQrSvgElement(text, { fg = '#0b0e14', bg = '#ffffff', quiet = 3, className = 'qr-svg' } = {}) {
  const mat = buildQrMatrix(text);
  const n = mat.length;
  const total = n + quiet * 2;
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', `0 0 ${total} ${total}`);
  svg.setAttribute('shape-rendering', 'crispEdges');
  svg.setAttribute('class', className);
  svg.setAttribute('role', 'img');
  svg.setAttribute('aria-label', `QR Code para ${text}`);

  const bgRect = document.createElementNS(ns, 'rect');
  bgRect.setAttribute('width', String(total));
  bgRect.setAttribute('height', String(total));
  bgRect.setAttribute('fill', bg);
  svg.appendChild(bgRect);

  let d = '';
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      if (mat[r][c] === 1) {
        d += `M${c + quiet},${r + quiet}h1v1h-1z`;
      }
    }
  }
  const path = document.createElementNS(ns, 'path');
  path.setAttribute('d', d);
  path.setAttribute('fill', fg);
  svg.appendChild(path);
  return svg;
}

export function renderQrSvgString(text, { fg = '#0b0e14', bg = '#ffffff', quiet = 3 } = {}) {
  const mat = buildQrMatrix(text);
  const n = mat.length;
  const total = n + quiet * 2;
  let d = '';
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      if (mat[r][c] === 1) {
        d += `M${c + quiet},${r + quiet}h1v1h-1z`;
      }
    }
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${total} ${total}" shape-rendering="crispEdges"><rect width="${total}" height="${total}" fill="${bg}"/><path d="${d}" fill="${fg}"/></svg>`;
}
