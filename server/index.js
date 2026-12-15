import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createConfigStore, getLanAddresses } from './config-store.js';
import { createStateManager } from './state-manager.js';
import { createHolyricsClient, fetchBibleTextFromHtmlView } from './holyrics-client.js';
import { isBibleItemType } from './style-engine.js';

const FAVICON_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="14" fill="#0f172a"/><rect x="4" y="4" width="56" height="56" rx="11" fill="none" stroke="#e5192d" stroke-width="4"/><text x="32" y="43" text-anchor="middle" font-family="Arial,sans-serif" font-weight="900" font-size="28" fill="#ffffff">HK</text></svg>`;

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DEFAULT_ROOT = path.resolve(__dirname, '..');

const MAX_BODY_BYTES = 64 * 1024;
const MAX_UPLOAD_BYTES = 1024 * 1024 * 1024;
const MAX_THUMB_BYTES = 1024 * 1024;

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
const VIDEO_EXTENSIONS = new Set(['.mp4', '.webm']);

const BUILTIN_BACKGROUND_CATALOG = Object.freeze({
  'eclipse-fogo.mp4': {
    label: 'Eclipse Solar & Chamas',
    category: 'Loop Embutido • Impacto',
    isLight: false
  },
  'aurora-adoracao.mp4': {
    label: 'Aurora Adoração',
    category: 'Loop Embutido • Adoração',
    isLight: false
  },
  'particulas-ouro.mp4': {
    label: 'Partículas de Glória',
    category: 'Loop Embutido • Dourado',
    isLight: false
  },
  'ondas-neon.mp4': {
    label: 'Ondas Cinéticas Neon',
    category: 'Loop Embutido • Jovens',
    isLight: false
  },
  'papel-grunge-loop.mp4': {
    label: 'Papel Grunge Claro',
    category: 'Loop Embutido • Editorial Claro',
    isLight: true
  }
});

function sendJson(res, statusCode, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'Access-Control-Allow-Origin': '*'
  });
  res.end(body);
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    let tooLarge = false;

    req.on('data', (chunk) => {
      total += chunk.length;
      if (total > MAX_BODY_BYTES) {
        tooLarge = true;
        return;
      }
      chunks.push(chunk);
    });

    req.on('end', () => {
      if (tooLarge) {
        const err = new Error('Payload excede o limite de 64KB');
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
  startPoller = true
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

  const sseClients = new Set();
  let activePort = configStore.get().port;
  let heartbeatTimer = null;

  function buildFullStatePayload() {
    const snap = stateManager.getSnapshot();
    const backgroundItems = listBackgroundItems(publicDir);
    return {
      ...snap,
      config: configStore.getPublic(),
      backgrounds: backgroundItems.map(item => item.file),
      backgroundItems,
      urls: {
        local: `http://localhost:${activePort}`,
        lan: getLanAddresses(activePort)
      }
    };
  }

  function broadcastSse(eventName, payload) {
    const frame = `event: ${eventName}\ndata: ${JSON.stringify(payload)}\n\n`;
    for (const clientRes of sseClients) {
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
        'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type, X-File-Name'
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
      const backgroundItems = listBackgroundItems(publicDir);
      sendJson(res, 200, {
        backgrounds: backgroundItems.map(item => item.file),
        backgroundItems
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
      res.writeHead(200, {
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-cache, no-transform',
        Connection: 'keep-alive',
        'Access-Control-Allow-Origin': '*'
      });
      res.write(`event: state\ndata: ${JSON.stringify(buildFullStatePayload())}\n\n`);
      sseClients.add(res);
      req.on('close', () => {
        sseClients.delete(res);
      });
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
        const finalFile = resolveUniqueMediaFile(bgDir, parsedName.base, parsedName.ext);
        const finalPath = path.join(bgDir, finalFile);
        fs.renameSync(tmpPath, finalPath);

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
        body = await readJsonBody(req);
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

        const changed = stateManager.applyIncomingSlide({
          text: slideText,
          title: slideTitle,
          slideNumber: body.slideNumber ?? body.slide_number ?? 0,
          totalSlides: body.totalSlides ?? body.total_slides ?? 0,
          slideDescription: body.slideDescription ?? body.slide_description ?? '',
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
      for (const clientRes of sseClients) {
        try {
          clientRes.write(': ping\n\n');
        } catch {
          sseClients.delete(clientRes);
        }
      }
    }, 20000);
    heartbeatTimer.unref?.();

    if (startPoller) {
      holyricsClient.start();
    }

    return { port: activePort };
  }

  async function stop() {
    holyricsClient.stop();
    if (heartbeatTimer) {
      clearInterval(heartbeatTimer);
      heartbeatTimer = null;
    }
    for (const clientRes of sseClients) {
      try {
        clientRes.end();
      } catch {
        // ignore
      }
    }
    sseClients.clear();
    await new Promise((resolve) => server.close(() => resolve()));
  }

  return { start, stop, server, configStore, stateManager, holyricsClient };
}

const isDirectRun = process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;
if (isDirectRun) {
  const app = createServerApp();
  app.start().then(({ port }) => {
    const lan = getLanAddresses(port);
    console.log('');
    console.log('======================================================');
    console.log('  Holyrics Kinetic Lyrics — Servidor Iniciado!');
    console.log('======================================================');
    console.log(`  Painel do Operador : http://localhost:${port}/control`);
    console.log(`  Tela de Projeção   : http://localhost:${port}/stage`);
    console.log(`  OBS Transparente   : http://localhost:${port}/stage?bg=transparent`);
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
