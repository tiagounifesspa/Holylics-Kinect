import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createServerApp } from '../server/index.js';

const ROOT = process.cwd();
const BUILTIN_VIDEOS = [
  'eclipse-fogo.mp4',
  'aurora-adoracao.mp4',
  'particulas-ouro.mp4',
  'ondas-neon.mp4',
  'papel-grunge-loop.mp4'
];

test('all 5 built-in motion loop videos and JPEG thumbnails exist with valid MP4/JPEG headers', () => {
  const bgDir = path.join(ROOT, 'public', 'backgrounds');
  const thumbsDir = path.join(bgDir, 'thumbs');

  for (const file of BUILTIN_VIDEOS) {
    const mp4Path = path.join(bgDir, file);
    assert.ok(fs.existsSync(mp4Path), `missing built-in video ${file}`);
    const mp4Buf = fs.readFileSync(mp4Path);
    assert.ok(mp4Buf.length > 50_000, `${file} is unexpectedly small (${mp4Buf.length} bytes)`);
    assert.equal(mp4Buf.subarray(4, 8).toString('ascii'), 'ftyp', `${file} must have valid MP4 ftyp header`);

    const thumbName = `${path.basename(file, '.mp4')}.jpg`;
    const thumbPath = path.join(thumbsDir, thumbName);
    assert.ok(fs.existsSync(thumbPath), `missing thumbnail ${thumbName}`);
    const jpgBuf = fs.readFileSync(thumbPath);
    assert.equal(jpgBuf[0], 0xff);
    assert.equal(jpgBuf[1], 0xd8);
    assert.equal(jpgBuf[2], 0xff);
  }
});

test('server streams built-in MP4 with HTTP 206 Range and broadcasts transition/letterStyle/customMedia config updates', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'hkl-motion-'));
  const app = createServerApp({
    configPath: path.join(tmpDir, 'config.json'),
    publicDir: path.join(ROOT, 'public'),
    startPoller: false
  });
  const { port } = await app.start(0);
  const base = `http://127.0.0.1:${port}`;

  try {
    const rangeRes = await fetch(`${base}/backgrounds/eclipse-fogo.mp4`, {
      headers: { Range: 'bytes=0-1023' }
    });
    assert.equal(rangeRes.status, 206);
    assert.equal(rangeRes.headers.get('content-type'), 'video/mp4');
    assert.match(rangeRes.headers.get('content-range') || '', /^bytes 0-1023\//);
    const bytes = new Uint8Array(await rangeRes.arrayBuffer());
    assert.equal(bytes.length, 1024);

    const cfgRes = await fetch(`${base}/api/config`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        display: {
          background: 'custom-media',
          customMedia: 'aurora-adoracao.mp4',
          transition: 'flip-3d',
          letterStyle: 'editorial-serif',
          textCase: 'normal',
          textEffect: 'outline'
        }
      })
    });
    assert.equal(cfgRes.status, 200);
    const body = await cfgRes.json();
    assert.equal(body.state.config.display.customMedia, 'aurora-adoracao.mp4');
    assert.equal(body.state.config.display.transition, 'flip-3d');
    assert.equal(body.state.config.display.letterStyle, 'editorial-serif');
    assert.equal(body.state.config.display.textCase, 'normal');
    assert.equal(body.state.config.display.textEffect, 'outline');
    assert.ok(body.state.backgroundItems.length >= 5);
  } finally {
    await app.stop();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('POST /api/backgrounds/upload and /thumb save custom videos safely, deduplicate filenames, and reject invalid files', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'hkl-upload-'));
  const pubDir = path.join(tmpDir, 'public');
  fs.mkdirSync(path.join(pubDir, 'backgrounds'), { recursive: true });

  const app = createServerApp({
    configPath: path.join(tmpDir, 'config.json'),
    publicDir: pubDir,
    startPoller: false
  });
  const { port } = await app.start(0);
  const base = `http://127.0.0.1:${port}`;

  try {
    const fakeMp4 = Buffer.from([0x00, 0x00, 0x00, 0x18, 0x66, 0x74, 0x79, 0x70, 0x6d, 0x70, 0x34, 0x32]);

    // Upload 1: accented name sanitized cleanly
    let r = await fetch(`${base}/api/backgrounds/upload?filename=${encodeURIComponent('Céu de Glória (Loop).mp4')}`, {
      method: 'POST',
      headers: { 'Content-Type': 'video/mp4' },
      body: fakeMp4
    });
    assert.equal(r.status, 200);
    let data = await r.json();
    assert.equal(data.ok, true);
    assert.equal(data.file, 'ceu-de-gloria-loop.mp4');
    assert.ok(fs.existsSync(path.join(pubDir, 'backgrounds', 'ceu-de-gloria-loop.mp4')));
    assert.ok(data.state.backgrounds.includes('ceu-de-gloria-loop.mp4'));

    // Upload 2: duplicate filename appends -2 without overwriting
    r = await fetch(`${base}/api/backgrounds/upload?filename=${encodeURIComponent('Céu de Glória (Loop).mp4')}`, {
      method: 'POST',
      headers: { 'Content-Type': 'video/mp4' },
      body: fakeMp4
    });
    assert.equal(r.status, 200);
    data = await r.json();
    assert.equal(data.file, 'ceu-de-gloria-loop-2.mp4');

    // Upload JPEG thumbnail for uploaded video
    const fakeJpg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46]);
    r = await fetch(`${base}/api/backgrounds/thumb?filename=${encodeURIComponent('ceu-de-gloria-loop.mp4')}`, {
      method: 'POST',
      headers: { 'Content-Type': 'image/jpeg' },
      body: fakeJpg
    });
    assert.equal(r.status, 200);
    data = await r.json();
    assert.equal(data.ok, true);
    assert.equal(data.thumbUrl, '/backgrounds/thumbs/ceu-de-gloria-loop.jpg');
    const itemWithThumb = data.state.backgroundItems.find(i => i.file === 'ceu-de-gloria-loop.mp4');
    assert.equal(itemWithThumb.thumbUrl, '/backgrounds/thumbs/ceu-de-gloria-loop.jpg');

    // Reject unsupported extension
    r = await fetch(`${base}/api/backgrounds/upload?filename=malware.exe`, {
      method: 'POST',
      body: Buffer.from('not-a-video')
    });
    assert.equal(r.status, 400);

    // Reject empty upload
    r = await fetch(`${base}/api/backgrounds/upload?filename=vazio.mp4`, {
      method: 'POST',
      body: Buffer.alloc(0)
    });
    assert.equal(r.status, 400);

    // Reject non-JPEG thumbnail
    r = await fetch(`${base}/api/backgrounds/thumb?filename=ceu-de-gloria-loop.mp4`, {
      method: 'POST',
      body: Buffer.from('not-a-jpeg')
    });
    assert.equal(r.status, 400);
  } finally {
    await app.stop();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
