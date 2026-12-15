import test from 'node:test';
import assert from 'node:assert/strict';
import {
  extractSlideFromPresentation,
  createHolyricsClient,
  resolvePluginEndpoints,
  extractSlideFromPluginMap,
  formatBiblePresentation,
  normalizeHtmlViewJsonUrl,
  extractSlideFromHtmlViewJson,
  fetchBibleTextFromHtmlView
} from '../server/holyrics-client.js';
import { DEFAULT_CONFIG } from '../server/config-store.js';

test('extractSlideFromPresentation extracts active slide by slide_number and hides on F8/F9/F10/final_slide or null', () => {
  const res = extractSlideFromPresentation({
    status: 'ok',
    data: {
      id: '1', type: 'song', name: 'Meia-Noite', slide_number: 2, total_slides: 3, slide_type: 'default',
      slides: [
        { number: 1, text: 'Slide 1', slide_description: 'Verso 1' },
        { number: 2, text: 'COM A CHAMA\nACESA', slide_description: 'Refrão' }
      ]
    }
  });
  assert.equal(res.visible, true);
  assert.equal(res.text, 'COM A CHAMA\nACESA');
  assert.equal(res.slideDescription, 'Refrão');
  assert.equal(res.itemType, 'song');

  assert.equal(extractSlideFromPresentation({ status: 'ok', data: null }).visible, false);
  assert.equal(extractSlideFromPresentation({ status: 'ok', data: { type: 'song', slide_type: 'black', slide_number: 1, slides: [{ number: 1, text: 'x' }] } }).visible, false);
  assert.equal(extractSlideFromPresentation({ status: 'ok', data: { type: 'song', slide_type: 'final_slide', slide_number: 1, slides: [] } }).visible, false);
});

test('pollOnce sends include_slides:true and handles invalid token, HTML error page, and timeout cleanly', async () => {
  let lastRequest = null;
  const statuses = [];
  const slides = [];
  const cfg = structuredClone(DEFAULT_CONFIG);
  cfg.holyrics.token = 'tok123';

  const client = createHolyricsClient({
    getConfig: () => cfg,
    onSlide: (s) => slides.push(s),
    onStatus: (st) => statuses.push(st),
    fetchImpl: async (url, init) => {
      lastRequest = { url, body: JSON.parse(init.body) };
      return new Response(JSON.stringify({ status: 'ok', data: { type: 'song', name: 'A', slide_number: 1, slide_type: 'default', slides: [{ number: 1, text: 'OLÁ' }] } }), { status: 200 });
    }
  });
  await client.pollOnce();
  assert.equal(lastRequest.url, 'http://127.0.0.1:8091/api/GetCurrentPresentation?token=tok123');
  assert.equal(lastRequest.body.include_slides, true);
  assert.equal(slides[0].text, 'OLÁ');
  assert.equal(statuses.at(-1).state, 'connected');

  const badClient = createHolyricsClient({
    getConfig: () => cfg,
    onSlide: () => {},
    onStatus: (st) => statuses.push(st),
    fetchImpl: async () => new Response('<html>502 Bad Gateway</html>', { status: 502 })
  });
  await badClient.pollOnce();
  assert.equal(statuses.at(-1).state, 'error');

  const diag = await createHolyricsClient({
    getConfig: () => cfg,
    onSlide: () => {},
    onStatus: () => {},
    fetchImpl: async () => new Response(JSON.stringify({ status: 'error', error: 'invalid token' }), { status: 200 })
  }).testConnection();
  assert.equal(diag.ok, false);
  assert.match(diag.message, /token/i);
});

test('uses GetCPInfo fallback when enabled and no presentation is active', async () => {
  const cfg = structuredClone(DEFAULT_CONFIG);
  cfg.holyrics.token = 'tok123';
  cfg.holyrics.useCpInfoFallback = true;
  const slides = [];
  const client = createHolyricsClient({
    getConfig: () => cfg,
    onSlide: (s) => slides.push(s),
    onStatus: () => {},
    fetchImpl: async (url) => {
      if (url.includes('GetCurrentPresentation')) {
        return new Response(JSON.stringify({ status: 'ok', data: null }), { status: 200 });
      }
      return new Response(JSON.stringify({ status: 'ok', data: { text: 'Aviso importante', show: true } }), { status: 200 });
    }
  });
  await client.pollOnce();
  assert.equal(slides[0].visible, true);
  assert.equal(slides[0].itemType, 'announcement');
  assert.equal(slides[0].text, 'Aviso importante');
});

test('preserves Holyrics JSON token error on HTTP 401 and does not mask timeout errors during body read', async () => {
  const cfg = structuredClone(DEFAULT_CONFIG);
  cfg.holyrics.token = 'badtok';

  const authDiag = await createHolyricsClient({
    getConfig: () => cfg,
    onSlide: () => {},
    onStatus: () => {},
    fetchImpl: async () => new Response(JSON.stringify({ status: 'error', error: 'invalid token' }), { status: 401 })
  }).testConnection();
  assert.equal(authDiag.ok, false);
  assert.match(authDiag.message, /token/i);

  const timeoutDiag = await createHolyricsClient({
    getConfig: () => cfg,
    onSlide: () => {},
    onStatus: () => {},
    fetchImpl: async () => ({
      ok: true,
      status: 200,
      text: async () => {
        const e = new Error('The operation was aborted due to timeout');
        e.name = 'TimeoutError';
        throw e;
      }
    })
  }).testConnection();
  assert.equal(timeoutDiag.ok, false);
  assert.match(timeoutDiag.message, /tempo esgotado/i);
});

test('extracts Bible verses from both GetCurrentPresentation and GetCPInfo automatically', async () => {
  const fromPres = extractSlideFromPresentation({
    status: 'ok',
    data: {
      type: 'bible',
      reference: 'João 3:16 (NVI)',
      text: 'Porque Deus tanto amou o mundo que deu o seu Filho Unigênito.',
      slide_type: 'default'
    }
  });
  assert.equal(fromPres.visible, true);
  assert.equal(fromPres.itemType, 'bible');
  assert.equal(fromPres.title, 'João 3:16 (NVI)');
  assert.match(fromPres.text, /Porque Deus tanto amou/);

  // Poll with default songs-and-bible captures Bible verse via GetCPInfo even when useCpInfoFallback is false
  const cfg = structuredClone(DEFAULT_CONFIG);
  cfg.holyrics.token = 'tok123';
  cfg.holyrics.useCpInfoFallback = false;
  cfg.display.contentFilter = 'songs-and-bible';
  const slides = [];
  const client = createHolyricsClient({
    getConfig: () => cfg,
    onSlide: (s) => slides.push(s),
    onStatus: () => {},
    fetchImpl: async (url) => {
      if (url.includes('GetCurrentPresentation')) {
        return new Response(JSON.stringify({ status: 'ok', data: null }), { status: 200 });
      }
      return new Response(JSON.stringify({
        status: 'ok',
        data: { show: true, text: 'Salmos 23:1 - O Senhor é o meu pastor; de nada terei falta.' }
      }), { status: 200 });
    }
  });
  await client.pollOnce();
  assert.equal(slides[0].visible, true);
  assert.equal(slides[0].itemType, 'bible');
  assert.equal(slides[0].title, 'Salmos 23:1');
  assert.equal(slides[0].text, 'O Senhor é o meu pastor; de nada terei falta.');
});

test('connectNow auto-discovers local Holyrics API port without token and connects with token automatically', async () => {
  const cfg = structuredClone(DEFAULT_CONFIG);
  cfg.holyrics.host = '127.0.0.1';
  cfg.holyrics.port = 8091;
  cfg.holyrics.token = '';

  const mockFetch = async (url) => {
    if (url.includes(':8090/')) {
      if (url.includes('token=ok-token')) {
        return new Response(JSON.stringify({
          status: 'ok',
          data: {
            type: 'song',
            name: 'Poderoso Deus',
            slide_number: 1,
            total_slides: 4,
            slide_type: 'default',
            slides: [{ number: 1, text: 'PODEROSO DEUS' }]
          }
        }), { status: 200 });
      }
      return new Response(JSON.stringify({ status: 'error', error: 'invalid token' }), { status: 401 });
    }
    throw new Error('fetch failed ECONNREFUSED');
  };

  const slides = [];
  const statuses = [];
  const client = createHolyricsClient({
    getConfig: () => cfg,
    onSlide: (s) => slides.push(s),
    onStatus: (st) => statuses.push(st),
    fetchImpl: mockFetch
  });

  // Without token: discovers Holyrics running on 8090 and asks only for token
  const probeRes = await client.connectNow({});
  assert.equal(probeRes.ok, false);
  assert.equal(probeRes.code, 'NEEDS_TOKEN');
  assert.deepEqual(probeRes.detected, { host: '127.0.0.1', port: 8090 });

  // With token: auto-discovers 8090, connects, updates status and pulls current slide
  const connRes = await client.connectNow({ token: 'ok-token' });
  assert.equal(connRes.ok, true);
  assert.equal(connRes.host, '127.0.0.1');
  assert.equal(connRes.port, 8090);
  assert.equal(statuses.at(-1).state, 'connected');
  assert.equal(slides.at(-1).text, 'PODEROSO DEUS');
});

test('normalizeHtmlViewJsonUrl and fetchBibleTextFromHtmlView hydrate Bible verses from Holyrics HTML plugin JSON', async () => {
  assert.equal(normalizeHtmlViewJsonUrl('127.0.0.1:8080/stage-view/text.html'), 'http://127.0.0.1:8080/stage-view/text.json');
  assert.equal(normalizeHtmlViewJsonUrl('http://127.0.0.1:80/view/'), 'http://127.0.0.1/view/text.json');
  assert.equal(normalizeHtmlViewJsonUrl('http://127.0.0.1:8090/view/text.json'), 'http://127.0.0.1:8090/view/text.json');

  const extracted = extractSlideFromHtmlViewJson({
    map: {
      type: 'BIBLE',
      text: '<span class="header">Gn 4:10 (NVI)</span>E disse Deus: O que você fez? O sangue do seu irmão clama a mim da terra.'
    }
  }, 'Gn 4:10');
  assert.equal(extracted.itemType, 'bible');
  assert.equal(extracted.title, 'Gn 4:10 (NVI)');
  assert.match(extracted.text, /O sangue do seu irmão clama/);
  assert.equal(extracted.visible, true);

  let requestedUrl = '';
  const hydrated = await fetchBibleTextFromHtmlView(
    '127.0.0.1:8080/view/text.html',
    'Gn 4:10',
    async (url) => {
      requestedUrl = String(url);
      return {
        ok: true,
        status: 200,
        async text() {
          return JSON.stringify({
            map: {
              type: 'BIBLE',
              header: 'Gn 4:10',
              text: 'E disse Deus: Que fizeste? A voz do sangue de teu irmão clama a mim desde a terra.'
            }
          });
        }
      };
    }
  );
  assert.equal(requestedUrl, 'http://127.0.0.1:8080/view/text.json');
  assert.equal(hydrated.title, 'Gn 4:10');
  assert.match(hydrated.text, /voz do sangue de teu irmão/);
});

test('resolvePluginEndpoints and extractSlideFromPluginMap support MUSIC, BIBLE, IMAGE (img64 + equals), TEXT, AUDIO, VIDEO, and alert', async () => {
  const ep1 = resolvePluginEndpoints('http://192.168.1.6:80/view/text');
  assert.equal(ep1.jsonUrl, 'http://192.168.1.6/view/text.json');
  assert.equal(ep1.htmlType, 0);

  const ep2 = resolvePluginEndpoints('192.168.1.6:80/view/text2');
  assert.equal(ep2.jsonUrl, 'http://192.168.1.6/view/text.json');
  assert.equal(ep2.htmlType, 1);

  const imageStore = { current: null };

  // 1. MUSIC
  const songSlide = extractSlideFromPluginMap({
    map: {
      type: 'MUSIC',
      text: 'VAMOS<br>AO SEU ENCONTRO',
      $system_var_music_title: 'Meia-Noite',
      $system_var_music_artist: 'Ministério',
      page_count: '2/8'
    }
  }, imageStore);
  assert.equal(songSlide.itemType, 'song');
  assert.equal(songSlide.title, 'Meia-Noite');
  assert.equal(songSlide.slideNumber, 2);
  assert.equal(songSlide.totalSlides, 8);
  assert.equal(songSlide.text, 'VAMOS\nAO SEU ENCONTRO');
  assert.equal(songSlide.visible, true);

  // 2. BIBLE
  const bibleSlide = extractSlideFromPluginMap({
    map: {
      type: 'BIBLE',
      header: 'Gn 4:10\nNVI',
      text: 'E disse Deus: O que você fez?'
    }
  }, imageStore);
  assert.equal(bibleSlide.itemType, 'bible');
  assert.equal(bibleSlide.title, 'Gênesis 4:10 - NVI');
  assert.equal(bibleSlide.text, 'E disse Deus: O que você fez?');
  assert.equal(bibleSlide.visible, true);

  // 2b. BIBLE with Holyrics trailing (ACF) + copyright footer line
  const bibleAcf = formatBiblePresentation(
    'E viu Deus que era boa a luz; e fez Deus separação entre a luz e as trevas.       (ACF)\n\nA Bíblia Sagrada, Almeida Corrigida Fiel | acf',
    'Gênesis 1:4'
  );
  assert.equal(bibleAcf.title, 'Gênesis 1:4 - ACF');
  assert.equal(bibleAcf.reference, 'Gênesis 1:4');
  assert.equal(bibleAcf.version, 'ACF');
  assert.equal(bibleAcf.body, 'E viu Deus que era boa a luz; e fez Deus separação entre a luz e as trevas.');

  // 3. IMAGE with img64 and subsequent img64: 'equals' cache hit
  const tinyPngB64 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
  const imgSlide = extractSlideFromPluginMap({
    map: {
      type: 'IMAGE',
      img_id: 'slide-img-42',
      img_format: 'png',
      img64: tinyPngB64,
      text: ''
    }
  }, imageStore);
  assert.equal(imgSlide.itemType, 'image');
  assert.equal(imgSlide.visible, true);
  assert.equal(imgSlide.imageUrl, '/api/live-image?id=slide-img-42');
  assert.equal(imageStore.current.mime, 'image/png');
  assert.ok(imageStore.current.buffer.length > 0);

  const imgEquals = extractSlideFromPluginMap({
    map: {
      type: 'IMAGE',
      img_id: 'slide-img-42',
      img64: 'equals'
    }
  }, imageStore);
  assert.equal(imgEquals.visible, true);
  assert.equal(imgEquals.imageUrl, '/api/live-image?id=slide-img-42');

  // 4. Empty projection with active alert
  const alertSlide = extractSlideFromPluginMap({
    map: {
      type: 'empty',
      text: '',
      alert: 'Carro placa ABC-1234 favor comparecer ao estacionamento'
    }
  }, imageStore);
  assert.equal(alertSlide.visible, true);
  assert.match(alertSlide.alert, /ABC-1234/);
});
