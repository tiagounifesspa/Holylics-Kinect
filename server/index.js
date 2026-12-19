import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { BUILTIN_BACKGROUND_CATALOG } from '../public/shared/catalog.js';
import { createConfigStore, getLanAddresses } from './config-store.js';
import { createStateManager } from './state-manager.js';
import { createHolyricsClient, fetchBibleTextFromHtmlView } from './holyrics-client.js';
import { isBibleItemType } from './style-engine.js';
import { createDisplayManager } from './display-manager.js';

const FAVICON_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="14" fill="#0f172a"/><rect x="4" y="4" width="56" height="56" rx="11" fill="none" stroke="#e5192d" stroke-width="4"/><text x="32" y="43" text-anchor="middle" font-family="Arial,sans-serif" font-weight="900" font-size="28" fill="#ffffff">HK</text></svg>`;

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DEFAULT_ROOT = path.resolve(__dirname, '..');

const MAX_BODY_BYTES = 256 * 1024;
const MAX_WEBHOOK_BODY_BYTES = 64 * 1024;
const MAX_UPLOAD_BYTES = 1024 * 1024 * 1024;
const MAX_THUMB_BYTES = 1024 * 1024;
const MAX_LOGO_BYTES = 10 * 1024 * 1024;

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.ttf': 'font/ttf',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.ico': 'image/x-icon'
};

const MEDIA_EXTENSIONS = new Set(['.mp4', '.webm', '.jpg', '.jpeg', '.png', '.webp']);
const LOGO_EXTENSIONS = new Set(['.png', '.jpg', '.jpeg', '.webp', '.svg']);
const VIDEO_EXTENSIONS = new Set(['.mp4', '.webm']);

function hashPin(pin) {
  return crypto.createHash('sha256').update(`hkl-pin-v1:${String(pin || '').trim()}`).digest('hex');
}

function isLoopbackRequest(req) {
  const remote = String(req.socket?.remoteAddress || '');
  return remote === '127.0.0.1' || remote === '::1' || remote === '::ffff:127.0.0.1';
}

function parseCookies(req) {
  const raw = String(req.headers.cookie || '');
  const map = {};
  if (!raw) return map;
  for (const part of raw.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const k = part.slice(0, idx).trim();
    const v = part.slice(idx + 1).trim();
    try {
      map[k] = decodeURIComponent(v);
    } catch {
      map[k] = v;
    }
  }
  return map;
}

function validateFileMagicBytes(filePath, ext) {
  let fd;
  try {
    fd = fs.openSync(filePath, 'r');
    const head = Buffer.alloc(16);
    const read = fs.readSync(fd, head, 0, 16, 0);
    if (read < 4) return false;
    if (ext === '.mp4') {
      // ISO Base Media File Format: box size + 'ftyp' (bytes 4..7) or 'moov'/'mdat'/'wide'/'free'
      if (read >= 8) {
        const box = head.subarray(4, 8).toString('ascii');
        return box === 'ftyp' || box === 'moov' || box === 'mdat' || box === 'wide' || box === 'free';
      }
      return false;
    }
    if (ext === '.webm') {
      return head[0] === 0x1a && head[1] === 0x45 && head[2] === 0xdf && head[3] === 0xa3;
    }
    if (ext === '.jpg' || ext === '.jpeg') {
      return head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff;
    }
    if (ext === '.png') {
      return read >= 8
        && head[0] === 0x89 && head[1] === 0x50 && head[2] === 0x4e && head[3] === 0x47
        && head[4] === 0x0d && head[5] === 0x0a && head[6] === 0x1a && head[7] === 0x0a;
    }
    if (ext === '.webp') {
      return read >= 12
        && head.subarray(0, 4).toString('ascii') === 'RIFF'
        && head.subarray(8, 12).toString('ascii') === 'WEBP';
    }
    return false;
  } catch {
    return false;
  } finally {
    if (fd !== undefined) {
      try { fs.closeSync(fd); } catch { /* ignore */ }
    }
  }
}

function validateBufferMagicBytes(buf, ext) {
  if (!Buffer.isBuffer(buf) || buf.length < 4) return false;
  if (ext === '.jpg' || ext === '.jpeg') return buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
  if (ext === '.png') return buf.length >= 8 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47;
  if (ext === '.webp') return buf.length >= 12 && buf.subarray(0, 4).toString('ascii') === 'RIFF' && buf.subarray(8, 12).toString('ascii') === 'WEBP';
  if (ext === '.svg') {
    const text = buf.toString('utf8').trim();
    return text.includes('<svg') && !/<script\b/i.test(text);
  }
  return false;
}

function sendJson(res, statusCode, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'Access-Control-Allow-Origin': '*'
  });
  res.end(body);
}

function readJsonBody(req, maxBytes = MAX_BODY_BYTES) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    let tooLarge = false;

    req.on('data', (chunk) => {
      total += chunk.length;
      if (total > maxBytes) {
        tooLarge = true;
        return;
      }
      chunks.push(chunk);
    });

    req.on('end', () => {
      if (tooLarge) {
        const err = new Error(`Payload excede o limite de ${Math.round(maxBytes / 1024)}KB`);
        err.statusCode = 413;
        reject(err);
        return;
      }
      const raw = Buffer.concat(chunks).toString('utf8').trim();
      if (!raw) {
        resolve({});
        return;
      }
      try {
        const parsed = JSON.parse(raw);
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
          const err = new Error('O corpo JSON deve ser um objeto válido');
          err.statusCode = 400;
          reject(err);
          return;
        }
        resolve(parsed);
      } catch {
        const err = new Error('JSON inválido no corpo da requisição');
        err.statusCode = 400;
        reject(err);
      }
    });

    req.on('error', (err) => {
      err.statusCode = 400;
      reject(err);
    });
  });
}

function readBinaryBody(req, maxBytes) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    let tooLarge = false;

    req.on('data', (chunk) => {
      total += chunk.length;
      if (total > maxBytes) {
        tooLarge = true;
        return;
      }
      chunks.push(chunk);
    });

    req.on('end', () => {
      if (tooLarge) {
        const err = new Error('Arquivo excede o limite permitido');
        err.statusCode = 413;
        reject(err);
        return;
      }
      resolve(Buffer.concat(chunks));
    });

    req.on('error', (err) => {
      err.statusCode = 400;
      reject(err);
    });
  });
}

function sanitizeMediaFilename(rawName) {
  let decoded = '';
  try {
    decoded = decodeURIComponent(String(rawName || '')).trim();
  } catch {
    decoded = String(rawName || '').trim();
  }
  const justName = path.basename(decoded.replace(/\\/g, '/'));
  const ext = path.extname(justName).toLowerCase();
  if (!MEDIA_EXTENSIONS.has(ext)) {
    return null;
  }
  const rawBase = path.basename(justName, ext);
  const cleanBase = rawBase
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64) || `video-${Date.now()}`;
  return { base: cleanBase, ext };
}

function resolveUniqueMediaFile(bgDir, base, ext) {
  let candidate = `${base}${ext}`;
  let idx = 2;
  while (fs.existsSync(path.join(bgDir, candidate))) {
    candidate = `${base}-${idx}${ext}`;
    idx += 1;
  }
  return candidate;
}

function streamRequestToFile(req, tmpPath, maxBytes) {
  return new Promise((resolve, reject) => {
    const out = fs.createWriteStream(tmpPath);
    let total = 0;
    let settled = false;

    const fail = (err) => {
      if (settled) return;
      settled = true;
      out.destroy();
      try {
        fs.rmSync(tmpPath, { force: true });
      } catch {
        // ignore cleanup error
      }
      reject(err);
    };

    req.on('data', (chunk) => {
      if (settled) return;
      total += chunk.length;
      if (total > maxBytes) {
        const err = new Error('Arquivo excede o limite de 1GB');
        err.statusCode = 413;
        fail(err);
        req.resume();
        return;
      }
      if (!out.write(chunk)) {
        req.pause();
        out.once('drain', () => {
          if (!settled) req.resume();
        });
      }
    });

    req.on('aborted', () => {
      const err = new Error('Upload cancelado antes de concluir');
      err.statusCode = 400;
      fail(err);
    });

    req.on('error', (err) => {
      err.statusCode = 400;
      fail(err);
    });

    req.on('end', () => {
      if (settled) return;
      out.end();
    });

    out.on('error', (err) => {
      err.statusCode = 500;
      fail(err);
    });

    out.on('finish', () => {
      if (settled) return;
      settled = true;
      resolve(total);
    });
  });
}

function listBackgroundFiles(publicDir) {
  const bgDir = path.join(publicDir, 'backgrounds');
  try {
    if (!fs.existsSync(bgDir)) return [];
    return fs.readdirSync(bgDir)
      .filter((name) => MEDIA_EXTENSIONS.has(path.extname(name).toLowerCase()))
      .sort((a, b) => {
        const aBuilt = a in BUILTIN_BACKGROUND_CATALOG ? 0 : 1;
        const bBuilt = b in BUILTIN_BACKGROUND_CATALOG ? 0 : 1;
        if (aBuilt !== bBuilt) return aBuilt - bBuilt;
        return a.localeCompare(b);
      });
  } catch {
    return [];
  }
}

function listBackgroundItems(publicDir) {
  const bgDir = path.join(publicDir, 'backgrounds');
  const thumbsDir = path.join(bgDir, 'thumbs');
  const files = listBackgroundFiles(publicDir);

  return files.map((file) => {
    const ext = path.extname(file).toLowerCase();
    const baseName = path.basename(file, ext);
    const meta = BUILTIN_BACKGROUND_CATALOG[file];
    const kind = VIDEO_EXTENSIONS.has(ext) ? 'video' : 'image';
    const jpgThumb = path.join(thumbsDir, `${baseName}.jpg`);
    const hasThumb = fs.existsSync(jpgThumb);

    return {
      file,
      label: meta ? meta.label : baseName.replace(/[-_]+/g, ' '),
      category: meta ? meta.category : (kind === 'video' ? 'Vídeo Local' : 'Imagem Local'),
      kind,
      isLight: meta ? meta.isLight : /claro|light|paper|papel|white/i.test(baseName),
      builtin: Boolean(meta),
      url: `/backgrounds/${encodeURIComponent(file)}`,
      thumbUrl: hasThumb
        ? `/backgrounds/thumbs/${encodeURIComponent(`${baseName}.jpg`)}`
        : (kind === 'image' ? `/backgrounds/${encodeURIComponent(file)}` : null)
    };
  });
}

function pipeFileSafely(fullPath, options, res) {
  const stream = fs.createReadStream(fullPath, options);
  stream.on('error', () => {
    if (!res.headersSent) {
      res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Erro ao ler arquivo estático');
    } else {
      res.destroy();
    }
  });
  stream.pipe(res);
}

function serveStaticFile(req, res, publicDir, requestPath) {
  let decoded;
  try {
    decoded = decodeURIComponent(requestPath);
  } catch {
    sendJson(res, 400, { error: 'URL inválida' });
    return;
  }

  let normalizedRel = decoded.replace(/^\/+/, '');
  if (normalizedRel === 'stage' || normalizedRel === 'stage/') {
    normalizedRel = 'stage/index.html';
  } else if (normalizedRel === 'control' || normalizedRel === 'control/') {
    normalizedRel = 'control/index.html';
  } else if (normalizedRel === 'docs' || normalizedRel === 'docs/') {
    normalizedRel = 'docs/index.html';
  } else if (normalizedRel === 'retorno' || normalizedRel === 'retorno/') {
    normalizedRel = 'retorno/index.html';
  }

  const rootResolved = path.resolve(publicDir);
  const fullPath = path.resolve(rootResolved, normalizedRel);
  const relative = path.relative(rootResolved, fullPath);

  if (relative.startsWith('..') || path.isAbsolute(relative)) {
    res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Acesso negado');
    return;
  }

  if (!fs.existsSync(fullPath) || fs.statSync(fullPath).isDirectory()) {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Arquivo não encontrado');
    return;
  }

  const ext = path.extname(fullPath).toLowerCase();
  const contentType = MIME_TYPES[ext] || 'application/octet-stream';
  const stat = fs.statSync(fullPath);

  // Support Range requests for smooth video looping
  if ((ext === '.mp4' || ext === '.webm') && req.headers.range) {
    const match = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range);
    if (match) {
      const start = match[1] ? Number.parseInt(match[1], 10) : 0;
      const end = match[2] ? Math.min(Number.parseInt(match[2], 10), stat.size - 1) : stat.size - 1;
      if (start <= end && start < stat.size) {
        res.writeHead(206, {
          'Content-Range': `bytes ${start}-${end}/${stat.size}`,
          'Accept-Ranges': 'bytes',
          'Content-Length': (end - start) + 1,
          'Content-Type': contentType
        });
        pipeFileSafely(fullPath, { start, end }, res);
        return;
      }
    }
  }

  const cacheControl = ext === '.woff2' ? 'public, max-age=86400' : 'no-cache';
  res.writeHead(200, {
    'Content-Type': contentType,
    'Content-Length': stat.size,
    'Accept-Ranges': 'bytes',
    'Cache-Control': cacheControl
  });
  pipeFileSafely(fullPath, undefined, res);
}

export function createServerApp({
  configPath = path.join(DEFAULT_ROOT, 'config.json'),
  publicDir = path.join(DEFAULT_ROOT, 'public'),
  triggerScriptPath = path.join(DEFAULT_ROOT, 'holyrics-scripts', 'holyrics-kinetic-trigger.js'),
  startupScriptPath = path.join(DEFAULT_ROOT, 'holyrics-scripts', 'holyrics-kinetic-startup.js'),
  controlScriptPath = path.join(DEFAULT_ROOT, 'holyrics-scripts', 'holyrics-kinetic-control.js'),
  fetchImpl = fetch,
  startPoller = true,
  autoOpenScreens = false,
  displayManagerOptions = {}
} = {}) {
  const configStore = createConfigStore(configPath);
  configStore.load();

  const stateManager = createStateManager({
    getConfig: () => configStore.get()
  });

  const holyricsClient = createHolyricsClient({
    getConfig: () => configStore.get(),
    onSlide: (slide) => stateManager.applyIncomingSlide(slide, 'poll'),
    onStatus: (status) => stateManager.setConnectionStatus(status),
    fetchImpl
  });

  const sseClients = new Map();
  let activePort = configStore.get().port;
  let heartbeatTimer = null;
  let cachedBgItems = null;
  let cachedBgAt = 0;
  const BG_CACHE_TTL_MS = 10000;

  const displayManager = createDisplayManager({
    getPort: () => activePort,
    getConfig: () => configStore.get(),
    profileBaseDir: path.join(path.dirname(configPath), 'logs', 'screen-profiles'),
    onStateChange: () => {
      broadcastSse('status', buildFullStatePayload());
    },
    ...displayManagerOptions
  });

  function invalidateBackgroundCache() {
    cachedBgItems = null;
    cachedBgAt = 0;
  }

  function getCachedBackgroundItems(force = false) {
    const nowTs = Date.now();
    if (!force && cachedBgItems && (nowTs - cachedBgAt) < BG_CACHE_TTL_MS) {
      return cachedBgItems;
    }
    cachedBgItems = listBackgroundItems(publicDir);
    cachedBgAt = nowTs;
    return cachedBgItems;
  }

  function getClientsSummary() {
    const summary = { stage: 0, obs: 0, confidence: 0, control: 0, mobile: 0, total: 0 };
    for (const meta of sseClients.values()) {
      summary.total += 1;
      const role = meta?.role || 'stage';
      if (role in summary) summary[role] += 1;
      else summary.stage += 1;
    }
    return summary;
  }

  function checkLanAuth(req) {
    const sec = configStore.get().security || {};
    if (!sec.lanPinEnabled || !sec.lanPinHash) return true;
    if (isLoopbackRequest(req)) return true;
    const headerPin = typeof req.headers['x-kinetic-pin'] === 'string' ? req.headers['x-kinetic-pin'].trim() : '';
    if (headerPin && hashPin(headerPin) === sec.lanPinHash) return true;
    const cookies = parseCookies(req);
    if (cookies.hkl_pin && cookies.hkl_pin === sec.lanPinHash) return true;
    return false;
  }

  function buildFullStatePayload() {
    const snap = stateManager.getSnapshot();
    const backgroundItems = getCachedBackgroundItems();
    return {
      ...snap,
      config: configStore.getPublic(),
      backgrounds: backgroundItems.map(item => item.file),
      backgroundItems,
      clientsSummary: getClientsSummary(),
      screensStatus: displayManager.getOpenWindowsSnapshot(),
      urls: {
        local: `http://localhost:${activePort}`,
        lan: getLanAddresses(activePort)
      }
    };
  }

  function broadcastSse(eventName, payload) {
    const frame = `event: ${eventName}\ndata: ${JSON.stringify(payload)}\n\n`;
    for (const clientRes of sseClients.keys()) {
      try {
        clientRes.write(frame);
      } catch {
        sseClients.delete(clientRes);
      }
    }
  }

  stateManager.subscribe((eventType) => {
    broadcastSse(eventType, buildFullStatePayload());
  });

  const server = http.createServer(async (req, res) => {
    try {
      let urlObj;
      try {
        urlObj = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
      } catch {
        urlObj = new URL(req.url || '/', 'http://localhost');
      }
      const pathname = urlObj.pathname;
      const method = (req.method || 'GET').toUpperCase();

    if (method === 'OPTIONS') {
      res.writeHead(204, {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type, X-File-Name, X-Kinetic-Pin'
      });
      res.end();
      return;
    }

    if (method === 'GET' && pathname === '/') {
      res.writeHead(302, { Location: '/control' });
      res.end();
      return;
    }

    if (method === 'GET' && pathname === '/favicon.ico') {
      res.writeHead(200, {
        'Content-Type': 'image/svg+xml; charset=utf-8',
        'Cache-Control': 'public, max-age=86400'
      });
      res.end(FAVICON_SVG);
      return;
    }

    if (method === 'GET' && pathname === '/api/state') {
      sendJson(res, 200, buildFullStatePayload());
      return;
    }

    if (method === 'GET' && pathname === '/api/live-image') {
      const requestedId = urlObj.searchParams.get('id') || '';
      const img = holyricsClient.getLiveImage?.(requestedId);
      if (!img || !img.buffer) {
        res.writeHead(404);
        res.end();
        return;
      }
      res.writeHead(200, {
        'Content-Type': img.mime || 'image/jpeg',
        'Content-Length': img.buffer.length,
        'Cache-Control': 'no-cache'
      });
      res.end(img.buffer);
      return;
    }

    if (method === 'GET' && pathname === '/api/backgrounds') {
      const forceRefresh = urlObj.searchParams.get('refresh') === '1';
      const backgroundItems = getCachedBackgroundItems(forceRefresh);
      sendJson(res, 200, {
        backgrounds: backgroundItems.map(item => item.file),
        backgroundItems
      });
      return;
    }

    if (method === 'GET' && pathname === '/api/config/export') {
      const backup = configStore.exportBackup();
      res.writeHead(200, {
        'Content-Type': 'application/json; charset=utf-8',
        'Content-Disposition': `attachment; filename="holyrics-kinetic-backup-${new Date().toISOString().slice(0, 10)}.json"`,
        'Cache-Control': 'no-store'
      });
      res.end(JSON.stringify(backup, null, 2));
      return;
    }

    if (method === 'GET' && pathname === '/api/displays') {
      const refresh = urlObj.searchParams.get('refresh') === '1';
      const data = await displayManager.listDisplays({ refresh });
      sendJson(res, 200, {
        ok: true,
        ...data,
        screens: configStore.getPublic().screens
      });
      return;
    }

    if (method === 'GET' && pathname === '/api/auth/status') {
      const sec = configStore.get().security || {};
      sendJson(res, 200, {
        ok: true,
        lanPinEnabled: Boolean(sec.lanPinEnabled && sec.lanPinHash),
        isLocal: isLoopbackRequest(req),
        authorized: checkLanAuth(req)
      });
      return;
    }

    if (method === 'GET' && (pathname === '/api/trigger-script' || pathname === '/api/holyrics-script')) {
      const requestedType = (urlObj.searchParams.get('type') || 'trigger').trim().toLowerCase();
      const scriptCatalog = {
        trigger: {
          filePath: triggerScriptPath,
          downloadName: 'conectar-holyrics-kinetic.js'
        },
        startup: {
          filePath: startupScriptPath,
          downloadName: 'startup-holyrics-kinetic.js'
        },
        control: {
          filePath: controlScriptPath,
          downloadName: 'controlar-holyrics-kinetic.js'
        }
      };
      const entry = scriptCatalog[requestedType];
      if (!entry) {
        sendJson(res, 400, { error: 'Tipo de script inválido. Use trigger, startup ou control.' });
        return;
      }
      if (fs.existsSync(entry.filePath)) {
        let content = fs.readFileSync(entry.filePath, 'utf8');
        const rawHost = (urlObj.searchParams.get('host') || '').trim();
        const safeHost = /^[a-zA-Z0-9.-]+$/.test(rawHost) ? rawHost : '127.0.0.1';
        const targetBase = `http://${safeHost}:${activePort}`;
        content = content.replace(
          /var SERVER_BASE = ['"][^'"]+['"];/,
          `var SERVER_BASE = '${targetBase}';`
        );
        const headers = {
          'Content-Type': 'text/plain; charset=utf-8',
          'Cache-Control': 'no-cache'
        };
        if (urlObj.searchParams.get('download') === '1') {
          headers['Content-Disposition'] = `attachment; filename="${entry.downloadName}"`;
        }
        res.writeHead(200, headers);
        res.end(content);
      } else {
        sendJson(res, 404, { error: 'Script do Holyrics não encontrado' });
      }
      return;
    }

    if (method === 'GET' && pathname === '/api/events') {
      const rawRole = (urlObj.searchParams.get('role') || 'stage').trim().toLowerCase();
      const role = ['stage', 'obs', 'confidence', 'control', 'mobile'].includes(rawRole) ? rawRole : 'stage';
      res.writeHead(200, {
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-cache, no-transform',
        Connection: 'keep-alive',
        'Access-Control-Allow-Origin': '*'
      });
      sseClients.set(res, { role, connectedAt: Date.now() });
      const initialState = buildFullStatePayload();
      res.write(`event: state\ndata: ${JSON.stringify(initialState)}\n\n`);
      broadcastSse('status', initialState);
      req.on('close', () => {
        if (sseClients.delete(res)) {
          broadcastSse('status', buildFullStatePayload());
        }
      });
      return;
    }

    // Quick routes for Bitfocus Companion / Elgato Stream Deck (supports GET and POST)
    if ((method === 'GET' || method === 'POST') && pathname.startsWith('/api/quick/')) {
      if (!checkLanAuth(req)) {
        sendJson(res, 401, { ok: false, code: 'PIN_REQUIRED', error: 'PIN de operador obrigatório para acesso pela rede.' });
        return;
      }
      const action = pathname.slice('/api/quick/'.length);
      if (action === 'blackout') {
        stateManager.setProjectionMode(stateManager.getSnapshot().projectionMode === 'blackout' ? 'live' : 'blackout');
        sendJson(res, 200, { ok: true, state: buildFullStatePayload() });
        return;
      }
      if (action === 'clear-text') {
        stateManager.setProjectionMode(stateManager.getSnapshot().projectionMode === 'clear-text' ? 'live' : 'clear-text');
        sendJson(res, 200, { ok: true, state: buildFullStatePayload() });
        return;
      }
      if (action === 'standby') {
        stateManager.setProjectionMode(stateManager.getSnapshot().projectionMode === 'standby-logo' ? 'live' : 'standby-logo');
        sendJson(res, 200, { ok: true, state: buildFullStatePayload() });
        return;
      }
      if (action === 'live') {
        stateManager.setProjectionMode('live');
        sendJson(res, 200, { ok: true, state: buildFullStatePayload() });
        return;
      }
      if (action === 'replay') {
        const resReplay = stateManager.replayCurrentSlide();
        sendJson(res, 200, { ok: true, replayed: resReplay.replayed, state: buildFullStatePayload() });
        return;
      }
      if (action === 'timer/toggle') {
        stateManager.updateStageTimer({ action: 'toggle' });
        sendJson(res, 200, { ok: true, state: buildFullStatePayload() });
        return;
      }
      if (action.startsWith('theme/')) {
        const themeId = decodeURIComponent(action.slice('theme/'.length));
        configStore.setActiveProfile(themeId === 'manual' ? '' : themeId);
        stateManager.clearLiveOverrides();
        sendJson(res, 200, { ok: true, state: buildFullStatePayload() });
        return;
      }
      sendJson(res, 404, { ok: false, error: 'Ação rápida não encontrada' });
      return;
    }

    // Auth PIN login endpoint (always accessible to authenticate)
    if (method === 'POST' && pathname === '/api/auth/pin') {
      let body;
      try {
        body = await readJsonBody(req);
      } catch (err) {
        sendJson(res, err.statusCode || 400, { ok: false, error: err.message });
        return;
      }
      const sec = configStore.get().security || {};
      if (!sec.lanPinEnabled || !sec.lanPinHash) {
        sendJson(res, 200, { ok: true, authorized: true });
        return;
      }
      const candidateHash = hashPin(body.pin || '');
      if (candidateHash !== sec.lanPinHash) {
        sendJson(res, 401, { ok: false, authorized: false, error: 'PIN incorreto.' });
        return;
      }
      res.writeHead(200, {
        'Content-Type': 'application/json; charset=utf-8',
        'Set-Cookie': `hkl_pin=${encodeURIComponent(candidateHash)}; Path=/; HttpOnly; SameSite=Lax`,
        'Cache-Control': 'no-store'
      });
      res.end(JSON.stringify({ ok: true, authorized: true }));
      return;
    }

    // Enforce optional LAN PIN on mutating API endpoints
    if ((method === 'POST' || method === 'DELETE') && pathname.startsWith('/api/') && !checkLanAuth(req)) {
      req.resume();
      sendJson(res, 401, { ok: false, code: 'PIN_REQUIRED', error: 'PIN de operador obrigatório para alterar configurações pela rede.' });
      return;
    }

    if (method === 'DELETE' && pathname.startsWith('/api/backgrounds/')) {
      let safeFile = '';
      try {
        safeFile = path.basename(decodeURIComponent(pathname.slice('/api/backgrounds/'.length)));
      } catch {
        safeFile = '';
      }
      if (!safeFile || !MEDIA_EXTENSIONS.has(path.extname(safeFile).toLowerCase())) {
        sendJson(res, 400, { ok: false, error: 'Arquivo de mídia inválido.' });
        return;
      }
      if (safeFile in BUILTIN_BACKGROUND_CATALOG) {
        sendJson(res, 400, { ok: false, error: 'Vídeos embutidos nativos não podem ser removidos.' });
        return;
      }
      const bgDir = path.join(publicDir, 'backgrounds');
      const targetPath = path.join(bgDir, safeFile);
      if (!fs.existsSync(targetPath)) {
        sendJson(res, 404, { ok: false, error: 'Arquivo não encontrado.' });
        return;
      }
      try {
        fs.rmSync(targetPath, { force: true });
        const thumbPath = path.join(bgDir, 'thumbs', `${path.basename(safeFile, path.extname(safeFile))}.jpg`);
        if (fs.existsSync(thumbPath)) fs.rmSync(thumbPath, { force: true });
        invalidateBackgroundCache();
        const cfg = configStore.get();
        if (cfg.display.customMedia === safeFile) {
          const remaining = getCachedBackgroundItems(true);
          configStore.update({ display: { customMedia: remaining[0]?.file || '' } });
          stateManager.onConfigChanged();
        }
        const state = buildFullStatePayload();
        broadcastSse('config', state);
        sendJson(res, 200, { ok: true, deleted: safeFile, state });
      } catch (err) {
        sendJson(res, 500, { ok: false, error: err?.message || 'Erro ao excluir mídia.' });
      }
      return;
    }

    if (method === 'POST' && pathname === '/api/logo/upload') {
      const rawName = urlObj.searchParams.get('filename') || req.headers['x-file-name'] || 'church-logo.png';
      let decoded = '';
      try { decoded = decodeURIComponent(String(rawName)).trim(); } catch { decoded = String(rawName).trim(); }
      const ext = path.extname(path.basename(decoded.replace(/\\/g, '/'))).toLowerCase();
      if (!LOGO_EXTENSIONS.has(ext)) {
        req.resume();
        sendJson(res, 400, { ok: false, error: 'Formato de logo não suportado. Use PNG, JPG, WebP ou SVG.' });
        return;
      }
      try {
        const buf = await readBinaryBody(req, MAX_LOGO_BYTES);
        if (!validateBufferMagicBytes(buf, ext)) {
          sendJson(res, 400, { ok: false, error: 'Conteúdo da imagem de logo inválido.' });
          return;
        }
        const bgDir = path.join(publicDir, 'backgrounds', 'brand');
        fs.mkdirSync(bgDir, { recursive: true });
        const fileName = `church-logo-${Date.now()}${ext}`;
        fs.writeFileSync(path.join(bgDir, fileName), buf);
        const logoUrl = `/backgrounds/brand/${encodeURIComponent(fileName)}`;
        configStore.update({ display: { standbyLogoUrl: logoUrl } });
        stateManager.onConfigChanged();
        const state = buildFullStatePayload();
        broadcastSse('config', state);
        sendJson(res, 200, { ok: true, logoUrl, state });
      } catch (err) {
        sendJson(res, err.statusCode || 500, { ok: false, error: err?.message || 'Erro ao salvar logo.' });
      }
      return;
    }

    if (method === 'POST' && pathname === '/api/backgrounds/upload') {
      const rawName = urlObj.searchParams.get('filename') || req.headers['x-file-name'] || '';
      const parsedName = sanitizeMediaFilename(rawName);
      if (!parsedName) {
        req.resume();
        sendJson(res, 400, { ok: false, error: 'Formato não suportado. Envie arquivos .mp4, .webm, .jpg, .png ou .webp.' });
        return;
      }

      const bgDir = path.join(publicDir, 'backgrounds');
      fs.mkdirSync(bgDir, { recursive: true });
      const tmpPath = path.join(bgDir, `.upload-${process.pid}-${Date.now()}-${Math.random().toString(16).slice(2)}.tmp`);

      try {
        const bytes = await streamRequestToFile(req, tmpPath, MAX_UPLOAD_BYTES);
        if (bytes <= 0) {
          fs.rmSync(tmpPath, { force: true });
          sendJson(res, 400, { ok: false, error: 'Arquivo vazio.' });
          return;
        }
        if (!validateFileMagicBytes(tmpPath, parsedName.ext)) {
          fs.rmSync(tmpPath, { force: true });
          sendJson(res, 400, { ok: false, error: 'Assinatura de arquivo inválida para o formato selecionado.' });
          return;
        }
        const finalFile = resolveUniqueMediaFile(bgDir, parsedName.base, parsedName.ext);
        const finalPath = path.join(bgDir, finalFile);
        fs.renameSync(tmpPath, finalPath);
        invalidateBackgroundCache();

        const state = buildFullStatePayload();
        const item = state.backgroundItems.find(i => i.file === finalFile) || null;
        broadcastSse('config', state);
        sendJson(res, 200, { ok: true, file: finalFile, item, state });
      } catch (err) {
        try { fs.rmSync(tmpPath, { force: true }); } catch { /* ignore */ }
        sendJson(res, err.statusCode || 500, { ok: false, error: err.message || 'Erro ao salvar vídeo.' });
      }
      return;
    }

    if (method === 'POST' && pathname === '/api/backgrounds/thumb') {
      const rawName = urlObj.searchParams.get('filename') || req.headers['x-file-name'] || '';
      let decodedName = '';
      try {
        decodedName = decodeURIComponent(String(rawName || '')).trim();
      } catch {
        decodedName = String(rawName || '').trim();
      }
      const safeFile = path.basename(decodedName.replace(/\\/g, '/'));
      const bgDir = path.join(publicDir, 'backgrounds');
      const targetMedia = path.join(bgDir, safeFile);
      if (!safeFile || !MEDIA_EXTENSIONS.has(path.extname(safeFile).toLowerCase()) || !fs.existsSync(targetMedia)) {
        req.resume();
        sendJson(res, 404, { ok: false, error: 'Mídia de destino não encontrada para miniatura.' });
        return;
      }

      try {
        const buf = await readBinaryBody(req, MAX_THUMB_BYTES);
        if (buf.length < 4 || buf[0] !== 0xff || buf[1] !== 0xd8 || buf[2] !== 0xff) {
          sendJson(res, 400, { ok: false, error: 'Miniatura deve ser uma imagem JPEG válida.' });
          return;
        }
        const thumbsDir = path.join(bgDir, 'thumbs');
        fs.mkdirSync(thumbsDir, { recursive: true });
        const baseName = path.basename(safeFile, path.extname(safeFile));
        const thumbFile = `${baseName}.jpg`;
        fs.writeFileSync(path.join(thumbsDir, thumbFile), buf);
        invalidateBackgroundCache();

        const state = buildFullStatePayload();
        broadcastSse('config', state);
        sendJson(res, 200, { ok: true, thumbUrl: `/backgrounds/thumbs/${encodeURIComponent(thumbFile)}`, state });
      } catch (err) {
        sendJson(res, err.statusCode || 500, { ok: false, error: err.message || 'Erro ao salvar miniatura.' });
      }
      return;
    }

    if (method === 'POST' && pathname.startsWith('/api/')) {
      let body;
      try {
        const limit = pathname === '/api/webhook/slide' ? MAX_WEBHOOK_BODY_BYTES : MAX_BODY_BYTES;
        body = await readJsonBody(req, limit);
      } catch (err) {
        sendJson(res, err.statusCode || 400, { ok: false, error: err.message });
        return;
      }

      if (pathname === '/api/config') {
        configStore.update(body);
        stateManager.onConfigChanged(body);
        sendJson(res, 200, { ok: true, state: buildFullStatePayload() });
        return;
      }

      if (pathname === '/api/config/import') {
        const backupData = body.backup && typeof body.backup === 'object' ? body.backup : body;
        configStore.importBackup(backupData);
        stateManager.clearLiveOverrides();
        const state = buildFullStatePayload();
        broadcastSse('config', state);
        sendJson(res, 200, { ok: true, state });
        return;
      }

      if (pathname === '/api/displays/identify') {
        const result = await displayManager.identifyDisplays();
        sendJson(res, result.ok ? 200 : 400, {
          ...result,
          state: buildFullStatePayload()
        });
        return;
      }

      if (pathname === '/api/screens/open') {
        const role = typeof body.role === 'string' ? body.role.trim().toLowerCase() : '';
        if (role === 'both') {
          const stageRes = await displayManager.openScreen('stage');
          const retornoRes = await displayManager.openScreen('retorno');
          sendJson(res, 200, {
            ok: Boolean(stageRes.ok || retornoRes.ok),
            results: { stage: stageRes, retorno: retornoRes },
            openWindows: displayManager.getOpenWindowsSnapshot(),
            state: buildFullStatePayload()
          });
          return;
        }
        if (role !== 'stage' && role !== 'retorno') {
          sendJson(res, 400, { ok: false, error: 'Informe role como "stage", "retorno" ou "both".' });
          return;
        }
        if (body.save === true && (body.displayId !== undefined || body.mode !== undefined)) {
          const patchRole = {};
          if (body.displayId !== undefined) patchRole.displayId = String(body.displayId || '').trim();
          if (body.displayName !== undefined) patchRole.displayName = String(body.displayName || '').trim();
          if (body.mode !== undefined) patchRole.mode = body.mode;
          configStore.update({ screens: { [role]: patchRole } });
          stateManager.onConfigChanged();
        }
        const result = await displayManager.openScreen(role, {
          displayId: body.displayId,
          mode: body.mode
        });
        sendJson(res, result.ok ? 200 : 400, {
          ...result,
          state: buildFullStatePayload()
        });
        return;
      }

      if (pathname === '/api/screens/close') {
        const role = typeof body.role === 'string' ? body.role.trim().toLowerCase() : '';
        if (role === 'both') {
          const stageRes = await displayManager.closeScreen('stage');
          const retornoRes = await displayManager.closeScreen('retorno');
          sendJson(res, 200, {
            ok: true,
            results: { stage: stageRes, retorno: retornoRes },
            openWindows: displayManager.getOpenWindowsSnapshot(),
            state: buildFullStatePayload()
          });
          return;
        }
        if (role !== 'stage' && role !== 'retorno') {
          sendJson(res, 400, { ok: false, error: 'Informe role como "stage", "retorno" ou "both".' });
          return;
        }
        const result = await displayManager.closeScreen(role);
        sendJson(res, result.ok ? 200 : 400, {
          ...result,
          state: buildFullStatePayload()
        });
        return;
      }

      if (pathname === '/api/stage/replay') {
        const resReplay = stateManager.replayCurrentSlide();
        sendJson(res, 200, { ok: true, replayed: resReplay.replayed, state: buildFullStatePayload() });
        return;
      }

      if (pathname === '/api/projection-mode') {
        const mode = typeof body.mode === 'string' ? body.mode.trim() : 'live';
        stateManager.setProjectionMode(mode);
        sendJson(res, 200, { ok: true, state: buildFullStatePayload() });
        return;
      }

      if (pathname === '/api/stage/message') {
        stateManager.setStageMessage(typeof body.text === 'string' ? body.text : '', Boolean(body.urgent));
        sendJson(res, 200, { ok: true, state: buildFullStatePayload() });
        return;
      }

      if (pathname === '/api/stage/timer') {
        stateManager.updateStageTimer(body);
        sendJson(res, 200, { ok: true, state: buildFullStatePayload() });
        return;
      }

      if (pathname === '/api/standby/countdown') {
        stateManager.updateStandbyCountdown(body);
        sendJson(res, 200, { ok: true, state: buildFullStatePayload() });
        return;
      }

      if (pathname === '/api/stage/qr') {
        stateManager.setQrOverlay(body);
        sendJson(res, 200, { ok: true, state: buildFullStatePayload() });
        return;
      }

      if (pathname === '/api/logo/delete') {
        configStore.update({ display: { standbyLogoUrl: '' } });
        stateManager.onConfigChanged();
        const state = buildFullStatePayload();
        broadcastSse('config', state);
        sendJson(res, 200, { ok: true, state });
        return;
      }

      if (pathname === '/api/backgrounds/rename') {
        const oldFile = path.basename(String(body.file || '').trim());
        const newLabel = String(body.newName || '').trim();
        if (!oldFile || oldFile in BUILTIN_BACKGROUND_CATALOG) {
          sendJson(res, 400, { ok: false, error: 'Apenas mídias locais adicionadas podem ser renomeadas.' });
          return;
        }
        const ext = path.extname(oldFile).toLowerCase();
        const parsed = sanitizeMediaFilename(`${newLabel}${ext}`);
        if (!parsed) {
          sendJson(res, 400, { ok: false, error: 'Novo nome inválido.' });
          return;
        }
        const bgDir = path.join(publicDir, 'backgrounds');
        const oldPath = path.join(bgDir, oldFile);
        if (!fs.existsSync(oldPath)) {
          sendJson(res, 404, { ok: false, error: 'Arquivo não encontrado.' });
          return;
        }
        const finalFile = resolveUniqueMediaFile(bgDir, parsed.base, ext);
        fs.renameSync(oldPath, path.join(bgDir, finalFile));
        const oldThumb = path.join(bgDir, 'thumbs', `${path.basename(oldFile, ext)}.jpg`);
        if (fs.existsSync(oldThumb)) {
          fs.renameSync(oldThumb, path.join(bgDir, 'thumbs', `${path.basename(finalFile, ext)}.jpg`));
        }
        const cfg = configStore.get();
        const updatedProfiles = (cfg.profiles || []).map((p) => ({
          ...p,
          backgrounds: (p.backgrounds || []).map((b) => (b === `custom-media:${oldFile}` ? `custom-media:${finalFile}` : b))
        }));
        const patch = { profiles: updatedProfiles };
        if (cfg.display.customMedia === oldFile) {
          patch.display = { customMedia: finalFile };
        }
        configStore.update(patch);
        invalidateBackgroundCache();
        stateManager.onConfigChanged();
        const state = buildFullStatePayload();
        broadcastSse('config', state);
        sendJson(res, 200, { ok: true, file: finalFile, state });
        return;
      }

      if (pathname === '/api/setlist') {
        const items = Array.isArray(body.setlist) ? body.setlist : [];
        configStore.update({ setlist: items });
        const state = buildFullStatePayload();
        broadcastSse('config', state);
        sendJson(res, 200, { ok: true, state });
        return;
      }

      if (pathname === '/api/quick-alerts') {
        const items = Array.isArray(body.quickAlerts) ? body.quickAlerts : [];
        configStore.update({ quickAlerts: items });
        const state = buildFullStatePayload();
        broadcastSse('config', state);
        sendJson(res, 200, { ok: true, state });
        return;
      }

      if (pathname === '/api/security/pin') {
        const enabled = Boolean(body.enabled);
        const rawPin = typeof body.pin === 'string' ? body.pin.trim() : '';
        if (enabled) {
          const existingHash = configStore.get().security?.lanPinHash || '';
          const nextHash = rawPin.length >= 4 ? hashPin(rawPin) : existingHash;
          if (!nextHash) {
            sendJson(res, 400, { ok: false, error: 'Informe um PIN de pelo menos 4 caracteres para ativar a proteção na LAN.' });
            return;
          }
          configStore.update({ security: { lanPinEnabled: true, lanPinHash: nextHash } });
        } else {
          configStore.update({
            security: {
              lanPinEnabled: false,
              lanPinHash: body.clearPin ? '' : (configStore.get().security?.lanPinHash || '')
            }
          });
        }
        const state = buildFullStatePayload();
        broadcastSse('config', state);
        sendJson(res, 200, { ok: true, state });
        return;
      }

      if (pathname === '/api/overrides/reset') {
        stateManager.clearLiveOverrides();
        sendJson(res, 200, { ok: true, state: buildFullStatePayload() });
        return;
      }

      if (pathname === '/api/profiles') {
        const profilePayload = body.profile && typeof body.profile === 'object' ? body.profile : body;
        const saved = configStore.upsertProfile(profilePayload);
        stateManager.clearLiveOverrides();
        sendJson(res, 200, { ok: true, profile: saved, state: buildFullStatePayload() });
        return;
      }

      if (pathname === '/api/profiles/activate') {
        configStore.setActiveProfile(typeof body.profileId === 'string' ? body.profileId : '');
        stateManager.clearLiveOverrides();
        sendJson(res, 200, { ok: true, state: buildFullStatePayload() });
        return;
      }

      if (pathname === '/api/profiles/delete') {
        const deleted = configStore.deleteProfile(typeof body.profileId === 'string' ? body.profileId : '');
        stateManager.onConfigChanged();
        sendJson(res, 200, { ok: true, deleted, state: buildFullStatePayload() });
        return;
      }

      if (pathname === '/api/profiles/restore-builtins') {
        configStore.restoreBuiltinProfiles();
        stateManager.onConfigChanged();
        sendJson(res, 200, { ok: true, state: buildFullStatePayload() });
        return;
      }

      if (pathname === '/api/profiles/song-link') {
        configStore.linkSongProfile(
          typeof body.title === 'string' ? body.title : '',
          typeof body.profileId === 'string' ? body.profileId : ''
        );
        stateManager.onConfigChanged();
        sendJson(res, 200, { ok: true, state: buildFullStatePayload() });
        return;
      }

      if (pathname === '/api/blackout') {
        stateManager.setBlackout(Boolean(body.enabled));
        sendJson(res, 200, { ok: true, state: buildFullStatePayload() });
        return;
      }

      if (pathname === '/api/holyrics/test') {
        const result = await holyricsClient.testConnection(body.holyrics || null);
        sendJson(res, 200, result);
        return;
      }

      if (pathname === '/api/holyrics/connect') {
        const override = body.holyrics && typeof body.holyrics === 'object' ? body.holyrics : {};
        const snapBefore = stateManager.getSnapshot();
        const typedPluginUrl = typeof override.pluginUrl === 'string'
          ? override.pluginUrl.trim()
          : (typeof override.htmlViewUrl === 'string' ? override.htmlViewUrl.trim() : '');
        const hasSavedPluginUrl = Boolean(configStore.get().holyrics.pluginUrl);
        const typedToken = typeof override.token === 'string' ? override.token.trim() : '';
        const hasSavedToken = Boolean(configStore.get().holyrics.token);

        if (snapBefore.connectionStatus?.triggerConnected && !typedPluginUrl && !hasSavedPluginUrl && !typedToken && !hasSavedToken) {
          stateManager.setSimulatorMode(false);
          stateManager.registerTriggerHandshake({ source: 'quick-connect' });
          sendJson(res, 200, {
            ok: true,
            mode: 'trigger',
            message: 'Conectado ao Holyrics via Botão em Tempo Real! Os slides já estão sincronizando ao vivo.',
            state: buildFullStatePayload()
          });
          return;
        }

        const result = await holyricsClient.connectNow(override);
        if (result.ok) {
          const patch = {
            holyrics: {
              enabled: true
            }
          };
          if (result.mode === 'plugin' && result.pluginUrl) {
            patch.holyrics.pluginUrl = result.pluginUrl;
            patch.holyrics.htmlViewUrl = result.pluginUrl;
          } else {
            if (result.host) patch.holyrics.host = result.host;
            if (result.port) patch.holyrics.port = result.port;
            if (typedToken) patch.holyrics.token = typedToken;
            if (override.pollIntervalMs !== undefined) {
              patch.holyrics.pollIntervalMs = override.pollIntervalMs;
            }
            if (typeof override.useCpInfoFallback === 'boolean') {
              patch.holyrics.useCpInfoFallback = override.useCpInfoFallback;
            }
          }
          configStore.update(patch);
          stateManager.setSimulatorMode(false);
          if (result.slide) {
            stateManager.applyIncomingSlide(result.slide, 'poll');
          }
          stateManager.onConfigChanged(patch);
          if (startPoller) {
            holyricsClient.restart();
          }
          sendJson(res, 200, {
            ...result,
            state: buildFullStatePayload()
          });
          return;
        }

        // Persist the typed pluginUrl even if currently offline so user doesn't lose what they pasted
        if (typedPluginUrl) {
          const savedPatch = { holyrics: { pluginUrl: typedPluginUrl, htmlViewUrl: typedPluginUrl, enabled: true } };
          configStore.update(savedPatch);
          stateManager.onConfigChanged(savedPatch);
          if (startPoller) {
            holyricsClient.restart();
          }
        } else if (result.detected?.host && result.detected?.port) {
          const detectedPatch = {
            holyrics: {
              host: result.detected.host,
              port: result.detected.port
            }
          };
          configStore.update(detectedPatch);
          stateManager.onConfigChanged(detectedPatch);
        }

        sendJson(res, 200, {
          ...result,
          state: buildFullStatePayload()
        });
        return;
      }

      if (pathname === '/api/holyrics/disconnect') {
        configStore.update({ holyrics: { enabled: false } });
        holyricsClient.stop();
        stateManager.disconnectAll('Desconectado do Holyrics pelo operador');
        sendJson(res, 200, {
          ok: true,
          message: 'Desconectado do Holyrics.',
          state: buildFullStatePayload()
        });
        return;
      }

      if (pathname === '/api/holyrics/handshake') {
        const slideObj = body.slide && typeof body.slide === 'object' ? body.slide : null;
        const handshakeTitle = typeof body.title === 'string' && body.title.trim()
          ? body.title.trim()
          : (typeof slideObj?.title === 'string' ? slideObj.title.trim() : '');
        stateManager.registerTriggerHandshake({
          source: typeof body.source === 'string' ? body.source : 'holyrics-button',
          title: handshakeTitle
        });
        if (slideObj) {
          stateManager.applyIncomingSlide({
            text: typeof slideObj.text === 'string' ? slideObj.text : '',
            title: typeof slideObj.title === 'string' ? slideObj.title : '',
            slideNumber: slideObj.slideNumber ?? slideObj.slide_number ?? 0,
            totalSlides: slideObj.totalSlides ?? slideObj.total_slides ?? 0,
            slideDescription: slideObj.slideDescription ?? slideObj.slide_description ?? '',
            itemType: slideObj.itemType ?? slideObj.item_type ?? slideObj.type ?? 'song',
            visible: slideObj.visible !== undefined
              ? Boolean(slideObj.visible)
              : Boolean(slideObj.text && String(slideObj.text).trim()),
            preset: typeof slideObj.preset === 'string' ? slideObj.preset : null
          }, 'webhook');
        }
        sendJson(res, 200, {
          ok: true,
          connected: true,
          serverPort: activePort,
          message: 'Conectado ao Holyrics Kinetic Studio!',
          state: buildFullStatePayload()
        });
        return;
      }

      if (pathname === '/api/webhook/slide') {
        let slideText = typeof body.text === 'string' ? body.text : '';
        let slideTitle = typeof body.title === 'string' ? body.title : '';
        const slideItemType = body.itemType ?? body.item_type ?? body.type ?? 'song';
        let slideVisible = body.visible !== undefined ? Boolean(body.visible) : Boolean(slideText && String(slideText).trim());

        const htmlViewUrl = configStore.get().holyrics?.htmlViewUrl || '';
        if (isBibleItemType(slideItemType) && !slideText.trim() && slideTitle.trim() && htmlViewUrl) {
          const hydrated = await fetchBibleTextFromHtmlView(htmlViewUrl, slideTitle, fetchImpl);
          if (hydrated?.text) {
            slideText = hydrated.text;
            slideTitle = hydrated.title || slideTitle;
            slideVisible = true;
          }
        }

        if (typeof body.projectionMode === 'string' && body.projectionMode.trim()) {
          stateManager.setProjectionMode(body.projectionMode.trim());
          sendJson(res, 200, { ok: true, changed: true, state: buildFullStatePayload() });
          return;
        }

        const changed = stateManager.applyIncomingSlide({
          text: slideText,
          title: slideTitle,
          slideNumber: body.slideNumber ?? body.slide_number ?? 0,
          totalSlides: body.totalSlides ?? body.total_slides ?? 0,
          slideDescription: body.slideDescription ?? body.slide_description ?? '',
          nextSlideText: body.nextSlideText ?? body.next_slide_text ?? '',
          nextSlideDescription: body.nextSlideDescription ?? body.next_slide_description ?? '',
          itemType: slideItemType,
          visible: slideVisible,
          preset: typeof body.preset === 'string' ? body.preset : null
        }, 'webhook');
        sendJson(res, 200, { ok: true, changed, state: buildFullStatePayload() });
        return;
      }

      if (pathname === '/api/simulator/mode') {
        stateManager.setSimulatorMode(Boolean(body.enabled));
        sendJson(res, 200, { ok: true, state: buildFullStatePayload() });
        return;
      }

      if (pathname === '/api/simulator/slide') {
        if (!stateManager.getSnapshot().simulatorMode) {
          stateManager.setSimulatorMode(true);
        }
        stateManager.applyIncomingSlide({
          text: typeof body.text === 'string' ? body.text : '',
          title: typeof body.title === 'string' ? body.title : 'Simulador',
          slideNumber: body.slideNumber ?? 1,
          totalSlides: body.totalSlides ?? 1,
          slideDescription: body.slideDescription ?? '',
          nextSlideText: typeof body.nextSlideText === 'string' ? body.nextSlideText : '',
          nextSlideDescription: typeof body.nextSlideDescription === 'string' ? body.nextSlideDescription : '',
          itemType: body.itemType ?? 'song',
          visible: body.visible !== undefined ? Boolean(body.visible) : Boolean(body.text && String(body.text).trim()),
          preset: typeof body.preset === 'string' ? body.preset : null
        }, 'simulator');
        sendJson(res, 200, { ok: true, state: buildFullStatePayload() });
        return;
      }

      sendJson(res, 404, { ok: false, error: 'Rota API não encontrada' });
      return;
    }

    if (method === 'GET') {
      serveStaticFile(req, res, publicDir, pathname);
      return;
    }

    sendJson(res, 405, { ok: false, error: 'Método não permitido' });
    } catch (err) {
      if (!res.headersSent) {
        sendJson(res, 500, { ok: false, error: err?.message || 'Erro interno do servidor' });
      } else {
        res.destroy();
      }
    }
  });

  async function start(portOverride) {
    const requestedPort = portOverride !== undefined
      ? portOverride
      : (process.env.PORT ? Number(process.env.PORT) : configStore.get().port);

    await new Promise((resolve, reject) => {
      server.once('error', reject);
      server.listen(requestedPort, '0.0.0.0', () => {
        server.off('error', reject);
        resolve();
      });
    });

    const addr = server.address();
    activePort = typeof addr === 'object' && addr ? addr.port : requestedPort;

    heartbeatTimer = setInterval(() => {
      const pingFrame = `event: ping\ndata: ${JSON.stringify({ ts: Date.now() })}\n\n`;
      for (const clientRes of sseClients.keys()) {
        try {
          clientRes.write(pingFrame);
        } catch {
          sseClients.delete(clientRes);
        }
      }
    }, 15000);
    heartbeatTimer.unref?.();

    if (startPoller) {
      holyricsClient.start();
    }

    if (autoOpenScreens) {
      const cfgScreens = configStore.get().screens || {};
      if (cfgScreens.stage?.autoOpen && cfgScreens.stage?.displayId) {
        displayManager.openScreen('stage').catch(() => {});
      }
      if (cfgScreens.retorno?.autoOpen && cfgScreens.retorno?.displayId) {
        displayManager.openScreen('retorno').catch(() => {});
      }
    }

    return { port: activePort };
  }

  async function stop() {
    holyricsClient.stop();
    displayManager.stop();
    if (heartbeatTimer) {
      clearInterval(heartbeatTimer);
      heartbeatTimer = null;
    }
    for (const clientRes of sseClients.keys()) {
      try {
        clientRes.end();
      } catch {
        // ignore
      }
    }
    sseClients.clear();
    await new Promise((resolve) => server.close(() => resolve()));
  }

  return { start, stop, server, configStore, stateManager, holyricsClient, displayManager };
}

const isDirectRun = process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;
if (isDirectRun) {
  const app = createServerApp({ autoOpenScreens: true });
  app.start().then(({ port }) => {
    const lan = getLanAddresses(port);
    console.log('');
    console.log('======================================================');
    console.log('  Holyrics Kinetic Lyrics — Servidor Iniciado!');
    console.log('======================================================');
    console.log(`  Painel do Operador : http://localhost:${port}/control`);
    console.log(`  Tela de Projeção   : http://localhost:${port}/stage`);
    console.log(`  Retorno de Palco   : http://localhost:${port}/retorno`);
    console.log(`  OBS Transparente   : http://localhost:${port}/stage?bg=transparent`);
    console.log(`  OBS Lower-Third    : http://localhost:${port}/stage?bg=transparent&layout=lower-third`);
    console.log(`  Documentação / Guia: http://localhost:${port}/docs`);
    if (lan.length > 0) {
      console.log('------------------------------------------------------');
      console.log('  Endereços na Rede Local (para OBS em outro PC / Tablet):');
      for (const iface of lan) {
        console.log(`  • [${iface.name}] ${iface.baseUrl}/stage?bg=transparent`);
      }
    }
    console.log('======================================================');
    console.log('  Pressione Ctrl+C para encerrar.');
    console.log('');
  }).catch((err) => {
    console.error('Erro ao iniciar servidor:', err);
    process.exit(1);
  });
}
