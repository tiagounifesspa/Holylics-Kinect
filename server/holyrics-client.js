import { isBibleItemType } from './style-engine.js';

const REQUEST_TIMEOUT_MS = 1500;
const PROBE_TIMEOUT_MS = 750;
const DISCONNECTED_BACKOFF_MS = 2000;
const COMMON_LOCAL_PORTS = [8091, 8090, 8080];

const BIBLE_REF_LINE_RE = /^((?:[1-3]\s*)?[A-Za-zÀ-ÿ]+(?:\s+(?:de|da|do|dos|das|[A-Za-zÀ-ÿ]+)){0,3}\s+\d{1,3}\s*[:.,]\s*\d{1,3}(?:\s*[-–,]\s*\d{1,3})*(?:\s*\([A-Za-z0-9À-ÿ\- ]{2,14}\))?)\s*$/;
const BIBLE_REF_PREFIX_RE = /^((?:[1-3]\s*)?[A-Za-zÀ-ÿ]+(?:\s+(?:de|da|do|dos|das|[A-Za-zÀ-ÿ]+)){0,3}\s+\d{1,3}\s*[:]\s*\d{1,3}(?:\s*[-–,]\s*\d{1,3})*(?:\s*\([A-Za-z0-9À-ÿ\- ]{2,14}\))?)\s*(?:[-–—|:]\s+|\n+)([\s\S]+)$/;

const BIBLE_BOOK_ABBR = Object.freeze({
  gn: 'Gênesis', gen: 'Gênesis',
  ex: 'Êxodo', 'êx': 'Êxodo', exo: 'Êxodo',
  lv: 'Levítico', lev: 'Levítico',
  nm: 'Números', num: 'Números',
  dt: 'Deuteronômio', deu: 'Deuteronômio',
  js: 'Josué', jos: 'Josué',
  jz: 'Juízes', jui: 'Juízes',
  rt: 'Rute', rut: 'Rute',
  '1sm': '1 Samuel', '2sm': '2 Samuel',
  '1rs': '1 Reis', '2rs': '2 Reis',
  '1cr': '1 Crônicas', '2cr': '2 Crônicas',
  ed: 'Esdras', esd: 'Esdras',
  ne: 'Neemias', nee: 'Neemias',
  et: 'Ester', est: 'Ester',
  jo: 'João',
  sl: 'Salmos', sal: 'Salmos',
  pv: 'Provérbios', pro: 'Provérbios',
  ec: 'Eclesiastes', ecl: 'Eclesiastes',
  ct: 'Cânticos', cnt: 'Cânticos',
  is: 'Isaías', isa: 'Isaías',
  jr: 'Jeremias', jer: 'Jeremias',
  lm: 'Lamentações', lam: 'Lamentações',
  ez: 'Ezequiel', eze: 'Ezequiel',
  dn: 'Daniel', dan: 'Daniel',
  os: 'Oseias', ose: 'Oseias',
  jl: 'Joel', joe: 'Joel',
  am: 'Amós', amo: 'Amós',
  ob: 'Obadias', oba: 'Obadias',
  jn: 'Jonas', jon: 'Jonas',
  mq: 'Miqueias', miq: 'Miqueias',
  na: 'Naum', nau: 'Naum',
  hc: 'Habacuque', hab: 'Habacuque',
  sf: 'Sofonias', sof: 'Sofonias',
  ag: 'Ageu', age: 'Ageu',
  zc: 'Zacarias', zac: 'Zacarias',
  ml: 'Malaquias', mal: 'Malaquias',
  mt: 'Mateus', mat: 'Mateus',
  mc: 'Marcos', mar: 'Marcos',
  lc: 'Lucas', luc: 'Lucas',
  at: 'Atos', ato: 'Atos',
  rm: 'Romanos', rom: 'Romanos',
  '1co': '1 Coríntios', '2co': '2 Coríntios',
  gl: 'Gálatas', gal: 'Gálatas',
  ef: 'Efésios', efe: 'Efésios',
  fp: 'Filipenses', fil: 'Filipenses',
  cl: 'Colossenses', col: 'Colossenses',
  '1ts': '1 Tessalonicenses', '2ts': '2 Tessalonicenses',
  '1tm': '1 Timóteo', '2tm': '2 Timóteo',
  tt: 'Tito', tit: 'Tito',
  fm: 'Filemom', flm: 'Filemom',
  hb: 'Hebreus', heb: 'Hebreus',
  tg: 'Tiago', tia: 'Tiago',
  '1pe': '1 Pedro', '2pe': '2 Pedro',
  '1jo': '1 João', '2jo': '2 João', '3jo': '3 João',
  jd: 'Judas', jud: 'Judas',
  ap: 'Apocalipse', apo: 'Apocalipse'
});

const KNOWN_BIBLE_VERSIONS = new Set([
  'ACF', 'NVI', 'ARC', 'ARA', 'NAA', 'NTLH', 'NVT', 'KJA', 'A21', 'NBV',
  'BKJ1611', 'BKJ', 'RA', 'RC', 'TB', 'VFL', 'OL', 'BPT', 'KJV', 'NIV',
  'ESV', 'NKJV', 'NLT', 'NASB', 'CSB', 'RV', 'RVR', 'RVR60', 'LBLA', 'NBLA', 'NTV'
]);

function expandBibleBookAbbreviation(refStr) {
  if (typeof refStr !== 'string') return '';
  const trimmed = refStr.trim();
  const match = trimmed.match(/^([1-3]?\s*[A-Za-zÀ-ÿ]{2,4})\.?\s+(\d+[\s:.,\-–\d]*)$/);
  if (!match) return trimmed;
  const key = match[1].replace(/\s+/g, '').toLowerCase();
  const full = BIBLE_BOOK_ABBR[key];
  return full ? `${full} ${match[2].trim()}` : trimmed;
}

export function formatBiblePresentation(rawBody, rawHeader = '') {
  let header = typeof rawHeader === 'string' ? rawHeader.replace(/\r\n?/g, '\n').trim() : '';
  let body = typeof rawBody === 'string' ? rawBody.replace(/\r\n?/g, '\n').trim() : '';
  let version = '';

  // 1. Extract version from multiline header ("Gn 1:4\nNVI") or bullet/dash/parens ("Gênesis 1:4 (NVI)", "Gn 4:10 • NVI")
  if (header) {
    const hLines = header.split('\n').map(l => l.trim()).filter(Boolean);
    if (hLines.length >= 2) {
      const lastH = hLines[hLines.length - 1].replace(/^[(\[]|[)\]]$/g, '').trim();
      if (KNOWN_BIBLE_VERSIONS.has(lastH.toUpperCase()) || /^[A-Z0-9]{2,8}$/.test(lastH)) {
        version = lastH.toUpperCase();
        header = hLines.slice(0, -1).join(' ');
      } else {
        header = hLines.join(' ');
      }
    }
    const headerParen = header.match(/\s*\(([A-Za-z0-9]{2,10})\)\s*$/);
    if (headerParen) {
      version = version || headerParen[1].toUpperCase();
      header = header.slice(0, headerParen.index).trim();
    }
    const headerSep = header.match(/\s*(?:•|-|–|\|)\s*([A-Za-z0-9]{2,10})\s*$/);
    if (headerSep && (KNOWN_BIBLE_VERSIONS.has(headerSep[1].toUpperCase()) || /^[A-Z0-9]{2,8}$/.test(headerSep[1]))) {
      version = version || headerSep[1].toUpperCase();
      header = header.slice(0, headerSep.index).trim();
    }
  }

  // 2. Remove Holyrics Bible copyright/version footer line from body (e.g., "A Bíblia Sagrada, Almeida Corrigida Fiel | acf")
  if (body) {
    const bodyLines = body.split('\n').map(l => l.trim());
    while (bodyLines.length > 1) {
      const last = bodyLines[bodyLines.length - 1];
      if (!last) {
        bodyLines.pop();
        continue;
      }
      const pipeMatch = last.match(/\|\s*([A-Za-z0-9]{2,10})\s*$/);
      const isBibleCopyright = /b[ií]blia|almeida|sociedade b[ií]blica|nova vers[aã]o|king james|tradu[çc][aã]o|copyright|©/i.test(last);
      if (pipeMatch && (isBibleCopyright || KNOWN_BIBLE_VERSIONS.has(pipeMatch[1].toUpperCase()))) {
        if (!version) version = pipeMatch[1].toUpperCase();
        bodyLines.pop();
        continue;
      }
      if (KNOWN_BIBLE_VERSIONS.has(last.replace(/^[(\[]|[)\]]$/g, '').toUpperCase())) {
        if (!version) version = last.replace(/^[(\[]|[)\]]$/g, '').toUpperCase();
        bodyLines.pop();
        continue;
      }
      break;
    }
    body = bodyLines.join('\n').trim();
  }

  // 3. Remove trailing version tag at end of verse text (e.g., "...entre a luz e as trevas.       (ACF)")
  const trailingParen = body.match(/\s+\(([A-Za-z0-9]{2,10})\)\s*$/);
  if (trailingParen && (KNOWN_BIBLE_VERSIONS.has(trailingParen[1].toUpperCase()) || /^[A-Z0-9]{2,8}$/.test(trailingParen[1]))) {
    if (!version) version = trailingParen[1].toUpperCase();
    body = body.slice(0, trailingParen.index).trim();
  }

  // 4. Clean excessive inline spacing inside verse text
  body = body
    .split('\n')
    .map(l => l.replace(/[ \t]{2,}/g, ' ').trim())
    .filter(Boolean)
    .join('\n');

  // 5. Fallback: extract reference from body if header is empty
  if (!header && body) {
    const parsed = parseBibleText(body, '');
    if (parsed.isBible) {
      header = parsed.reference;
      body = parsed.body;
      const refParen = header.match(/\s*\(([A-Za-z0-9]{2,10})\)\s*$/);
      if (refParen) {
        if (!version) version = refParen[1].toUpperCase();
        header = header.slice(0, refParen.index).trim();
      }
    }
  }

  const reference = expandBibleBookAbbreviation(header);
  const title = reference && version
    ? `${reference} - ${version}`
    : (reference || version || '');

  return {
    reference,
    version,
    title,
    body
  };
}

export function parseBibleText(rawText, fallbackTitle = '') {
  const clean = typeof rawText === 'string'
    ? rawText.replace(/\r\n?/g, '\n').replace(/<br\s*\/?>/gi, '\n').replace(/<\/?[^>]+>/g, '').trim()
    : '';
  if (!clean) {
    return { isBible: false, reference: fallbackTitle || '', body: '' };
  }

  // Case 1: "João 3:16 - Porque Deus amou..." or "João 3:16\nPorque Deus amou..."
  const prefixMatch = clean.match(BIBLE_REF_PREFIX_RE);
  if (prefixMatch && prefixMatch[2].trim().length >= 8) {
    return {
      isBible: true,
      reference: prefixMatch[1].trim(),
      body: prefixMatch[2].trim()
    };
  }

  // Case 2: Reference on the last line ("Porque Deus amou...\nJoão 3:16 (NVI)")
  const lines = clean.split('\n').map(l => l.trim()).filter(Boolean);
  if (lines.length >= 2) {
    const firstMatch = lines[0].match(BIBLE_REF_LINE_RE);
    if (firstMatch) {
      return {
        isBible: true,
        reference: firstMatch[1].trim(),
        body: lines.slice(1).join('\n').trim()
      };
    }
    const lastMatch = lines[lines.length - 1].match(BIBLE_REF_LINE_RE);
    if (lastMatch) {
      return {
        isBible: true,
        reference: lastMatch[1].trim(),
        body: lines.slice(0, -1).join('\n').trim()
      };
    }
  }

  return {
    isBible: false,
    reference: fallbackTitle || '',
    body: clean
  };
}

export function extractSlideFromPresentation(apiResponse) {
  const data = apiResponse?.data;
  if (!data || typeof data !== 'object') {
    return {
      text: '',
      title: '',
      slideNumber: 0,
      totalSlides: 0,
      slideDescription: '',
      itemType: 'song',
      visible: false
    };
  }

  let itemType = typeof data.type === 'string' && data.type.trim() ? data.type.trim().toLowerCase() : 'song';
  const rawTitle = typeof data.reference === 'string' && data.reference.trim()
    ? data.reference.trim()
    : (typeof data.name === 'string' ? data.name : (typeof data.title === 'string' ? data.title : ''));
  const slideType = typeof data.slide_type === 'string' ? data.slide_type.toLowerCase() : 'default';
  const slideNumber = Number.isFinite(Number(data.slide_number)) ? Number(data.slide_number) : 0;
  const totalSlides = Number.isFinite(Number(data.total_slides)) ? Number(data.total_slides) : 0;

  if (slideType && slideType !== 'default') {
    return {
      text: '',
      title: rawTitle,
      slideNumber,
      totalSlides,
      slideDescription: '',
      itemType,
      visible: false
    };
  }

  const slides = Array.isArray(data.slides) ? data.slides : [];
  let activeSlide = slides.find(s => Number(s?.number) === slideNumber);
  let activeIndex = activeSlide ? slides.indexOf(activeSlide) : -1;
  if (!activeSlide && slideNumber > 0 && slides[slideNumber - 1]) {
    activeSlide = slides[slideNumber - 1];
    activeIndex = slideNumber - 1;
  }
  if (!activeSlide && slides.length === 1) {
    activeSlide = slides[0];
    activeIndex = 0;
  }

  let nextSlideObj = null;
  if (slides.length > 1) {
    if (slideNumber > 0) {
      nextSlideObj = slides.find(s => Number(s?.number) === slideNumber + 1) || null;
    }
    if (!nextSlideObj && activeIndex >= 0 && slides[activeIndex + 1]) {
      nextSlideObj = slides[activeIndex + 1];
    }
  }
  const nextSlideText = typeof nextSlideObj?.text === 'string' ? nextSlideObj.text.trim() : '';
  const nextSlideDescription = typeof nextSlideObj?.slide_description === 'string' ? nextSlideObj.slide_description.trim() : '';

  const directText = typeof activeSlide?.text === 'string' && activeSlide.text.trim()
    ? activeSlide.text
    : (typeof data.text === 'string' && data.text.trim()
      ? data.text
      : (typeof data.verse_text === 'string' && data.verse_text.trim()
        ? data.verse_text
        : (typeof data.content === 'string' ? data.content : '')));

  const slideDescription = typeof activeSlide?.slide_description === 'string' ? activeSlide.slide_description : '';
  const hasBibleFields = Boolean(data.reference || data.book || data.verse || activeSlide?.reference);
  if (hasBibleFields && !isBibleItemType(itemType)) {
    itemType = 'bible';
  }

  let text = directText;
  let title = rawTitle || (typeof activeSlide?.reference === 'string' ? activeSlide.reference : '');

  if (isBibleItemType(itemType)) {
    itemType = 'bible';
    const parsedBible = parseBibleText(directText, title);
    if (parsedBible.isBible) {
      text = parsedBible.body;
      title = title || parsedBible.reference;
    }
  }

  const visible = text.trim().length > 0;

  return {
    text,
    title,
    slideNumber,
    totalSlides,
    slideDescription,
    nextSlideText,
    nextSlideDescription,
    itemType,
    visible
  };
}

export function resolvePluginEndpoints(rawUrl) {
  if (typeof rawUrl !== 'string') return null;
  let trimmed = rawUrl.trim();
  if (!trimmed) return null;
  if (!/^https?:\/\//i.test(trimmed)) {
    trimmed = `http://${trimmed}`;
  }
  try {
    const u = new URL(trimmed);
    const rawPath = u.pathname || '/';
    let htmlType = 0;

    const numMatch = rawPath.match(/\/text(\d+)(?:\.html?)?$/i);
    if (numMatch) {
      const idx = Number.parseInt(numMatch[1], 10);
      if (Number.isFinite(idx) && idx >= 1) {
        htmlType = idx - 1;
      }
    }
    const queryHtmlType = u.searchParams.get('html_type');
    if (queryHtmlType !== null && Number.isFinite(Number(queryHtmlType))) {
      htmlType = Math.max(0, Number.parseInt(queryHtmlType, 10));
    }

    const jsonUrlObj = new URL(u.origin);
    if (/\.json$/i.test(rawPath)) {
      jsonUrlObj.pathname = rawPath;
    } else if (/\/text\d*(?:\.html?)?$/i.test(rawPath)) {
      jsonUrlObj.pathname = rawPath.replace(/\/text\d*(?:\.html?)?$/i, '/text.json');
    } else if (/\.html?$/i.test(rawPath)) {
      jsonUrlObj.pathname = rawPath.replace(/\.html?$/i, '.json');
    } else if (/\/(stage-view|view)\/?$/i.test(rawPath)) {
      jsonUrlObj.pathname = rawPath.replace(/\/?$/, '/text.json');
    } else if (rawPath === '/' || rawPath === '') {
      jsonUrlObj.pathname = '/view/text.json';
    } else {
      jsonUrlObj.pathname = `${rawPath.replace(/\/+$/, '')}/text.json`;
    }

    return {
      inputUrl: u.toString(),
      jsonUrl: jsonUrlObj.toString(),
      htmlType
    };
  } catch {
    return null;
  }
}

export function normalizeHtmlViewJsonUrl(rawUrl) {
  const resolved = resolvePluginEndpoints(rawUrl);
  return resolved ? resolved.jsonUrl : '';
}

function parsePluginPageCount(rawPageCount) {
  if (typeof rawPageCount !== 'string' || !rawPageCount.trim()) {
    return { slideNumber: 0, totalSlides: 0 };
  }
  const clean = rawPageCount.trim();
  const slashMatch = clean.match(/(\d+)\s*\/\s*(\d+)/);
  if (slashMatch) {
    return {
      slideNumber: Number.parseInt(slashMatch[1], 10) || 0,
      totalSlides: Number.parseInt(slashMatch[2], 10) || 0
    };
  }
  const semiParts = clean.split(';').map(s => Number.parseInt(s.trim(), 10)).filter(n => Number.isFinite(n));
  if (semiParts.length >= 2) {
    return {
      slideNumber: semiParts[0] || 0,
      totalSlides: semiParts[1] || 0
    };
  }
  return { slideNumber: 0, totalSlides: 0 };
}

function mapPluginType(rawType) {
  const upper = typeof rawType === 'string' ? rawType.trim().toUpperCase() : '';
  switch (upper) {
    case 'MUSIC':
    case 'SONG':
    case 'LYRIC':
      return 'song';
    case 'BIBLE':
    case 'VERSE':
      return 'bible';
    case 'TEXT':
      return 'text';
    case 'ANNOUNCEMENT':
      return 'announcement';
    case 'IMAGE':
      return 'image';
    case 'VIDEO':
      return 'video';
    case 'AUDIO':
      return 'audio';
    case 'CP':
      return 'cp';
    case 'EMPTY':
    case '':
      return 'empty';
    default:
      return upper.toLowerCase();
  }
}

function formatPluginTypeLabel(itemType) {
  switch (itemType) {
    case 'song': return 'Música';
    case 'bible': return 'Bíblia';
    case 'image': return 'Imagem';
    case 'text': return 'Texto';
    case 'announcement': return 'Aviso';
    case 'video': return 'Vídeo';
    case 'audio': return 'Áudio';
    case 'cp': return 'Painel de Comunicação';
    default: return 'Projeção';
  }
}

function normalizeImageMime(imgFormat) {
  const fmt = typeof imgFormat === 'string' ? imgFormat.trim().toLowerCase() : 'jpeg';
  if (fmt === 'png') return { ext: 'png', mime: 'image/png' };
  if (fmt === 'gif') return { ext: 'gif', mime: 'image/gif' };
  if (fmt === 'webp') return { ext: 'webp', mime: 'image/webp' };
  return { ext: 'jpeg', mime: 'image/jpeg' };
}

export function extractSlideFromPluginMap(payload, imageStore = null) {
  if (!payload || typeof payload !== 'object') return null;
  const map = (payload.map && typeof payload.map === 'object') ? payload.map : payload;
  if (!map || typeof map !== 'object') return null;

  const itemType = mapPluginType(map.type);
  const rawHeader = typeof map.header === 'string' ? stripHtmlKeepBreaks(map.header) : '';
  const musicTitle = typeof map.$system_var_music_title === 'string' ? map.$system_var_music_title.trim() : '';
  const musicArtist = typeof map.$system_var_music_artist === 'string' ? map.$system_var_music_artist.trim() : '';
  const textTitle = typeof map.$system_var_text_title === 'string' ? map.$system_var_text_title.trim() : '';
  const alertText = typeof map.alert === 'string' ? stripHtmlKeepBreaks(map.alert) : '';

  const rawTextStr = typeof map.text === 'string' ? map.text : '';
  let extractedHeader = rawHeader;
  let bodyHtml = rawTextStr;
  const headerTagMatch = rawTextStr.match(/<span[^>]*class=["'][^"']*header[^"']*["'][^>]*>([\s\S]*?)<\/span>/i);
  if (headerTagMatch) {
    if (!extractedHeader) {
      extractedHeader = stripHtmlKeepBreaks(headerTagMatch[1]);
    }
    bodyHtml = rawTextStr.replace(headerTagMatch[0], '');
  }

  const formattedHeader = extractedHeader
    ? extractedHeader.split('\n').map(s => s.trim()).filter(Boolean).join(' • ')
    : '';

  let cleanText = stripHtmlKeepBreaks(bodyHtml);
  let title = '';
  if (itemType === 'song') {
    title = musicTitle || formattedHeader || '';
  } else if (itemType === 'bible') {
    const formattedBible = formatBiblePresentation(cleanText, extractedHeader);
    cleanText = formattedBible.body;
    title = formattedBible.title;
  } else if (itemType === 'text') {
    title = textTitle || formattedHeader || '';
  } else if (itemType === 'audio') {
    title = musicTitle || formattedHeader || 'Áudio';
  } else if (itemType === 'video') {
    title = formattedHeader || textTitle || 'Vídeo';
  } else if (itemType === 'image') {
    title = formattedHeader || textTitle || 'Imagem';
  } else {
    title = formattedHeader || textTitle || musicTitle || '';
  }

  let imageUrl = '';
  let imageId = '';
  const rawImg64 = typeof map.img64 === 'string' ? map.img64.trim() : '';
  const rawImgId = map.img_id !== undefined && map.img_id !== null ? String(map.img_id).trim() : '';

  if (rawImg64 === 'equals' && imageStore?.current?.id) {
    imageId = imageStore.current.id;
    imageUrl = `/api/live-image?id=${encodeURIComponent(imageId)}`;
  } else if (rawImg64 && rawImg64 !== 'equals') {
    const { mime } = normalizeImageMime(map.img_format);
    const id = rawImgId || `img-${Date.now()}-${rawImg64.length}`;
    if (imageStore) {
      try {
        imageStore.current = {
          id,
          mime,
          buffer: Buffer.from(rawImg64, 'base64')
        };
      } catch {
        imageStore.current = null;
      }
    }
    imageId = id;
    imageUrl = `/api/live-image?id=${encodeURIComponent(id)}`;
  } else if (imageStore && itemType === 'empty') {
    imageStore.current = null;
  }

  const { slideNumber, totalSlides } = parsePluginPageCount(map.page_count);
  const effectiveType = (itemType === 'empty' && !imageUrl && !cleanText && alertText)
    ? 'announcement'
    : (itemType === 'empty' ? 'song' : itemType);

  const visible = (itemType !== 'empty' && (Boolean(cleanText) || Boolean(imageUrl))) || Boolean(alertText);

  const rawNextText = typeof map.next_text === 'string'
    ? stripHtmlKeepBreaks(map.next_text)
    : (typeof map.next_slide === 'string' ? stripHtmlKeepBreaks(map.next_slide) : '');

  return {
    text: cleanText,
    title,
    artist: musicArtist,
    slideNumber,
    totalSlides,
    slideDescription: typeof map.custom_class === 'string' ? map.custom_class.trim() : '',
    nextSlideText: rawNextText,
    nextSlideDescription: '',
    itemType: effectiveType,
    imageUrl,
    imageId,
    alert: alertText,
    visible,
    _pluginRawType: itemType
  };
}

function stripHtmlKeepBreaks(html) {
  if (typeof html !== 'string') return '';
  return html
    .replace(/\r\n?/g, '\n')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|span|h[1-6])>/gi, '\n')
    .replace(/<\/?[^>]+>/g, '')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export function extractSlideFromHtmlViewJson(payload, fallbackTitle = '') {
  if (!payload || typeof payload !== 'object') return null;
  const src = (payload.map && typeof payload.map === 'object') ? payload.map : payload;
  const rawType = typeof src.type === 'string' && src.type.trim()
    ? src.type.trim().toLowerCase()
    : (typeof payload.type === 'string' ? payload.type.trim().toLowerCase() : '');

  const rawHtml = typeof src.text === 'string'
    ? src.text
    : (typeof payload.text === 'string' ? payload.text : '');

  // Extract optional <span class="header">...</span> used by Holyrics HTML output for Bible references
  let extractedHeader = typeof src.header === 'string' && src.header.trim()
    ? stripHtmlKeepBreaks(src.header)
    : (typeof src.reference === 'string' && src.reference.trim() ? stripHtmlKeepBreaks(src.reference) : '');

  let bodyHtml = rawHtml;
  const headerTagMatch = rawHtml.match(/<span[^>]*class=["'][^"']*header[^"']*["'][^>]*>([\s\S]*?)<\/span>/i);
  if (headerTagMatch) {
    if (!extractedHeader) {
      extractedHeader = stripHtmlKeepBreaks(headerTagMatch[1]);
    }
    bodyHtml = rawHtml.replace(headerTagMatch[0], '');
  }

  let cleanBody = stripHtmlKeepBreaks(bodyHtml);
  if (!cleanBody) return null;

  let title = extractedHeader || fallbackTitle || '';
  const isBible = !rawType || isBibleItemType(rawType);
  if (isBible) {
    const parsedBible = parseBibleText(cleanBody, title);
    if (parsedBible.isBible) {
      cleanBody = parsedBible.body;
      title = title || parsedBible.reference;
    }
  }

  if (!cleanBody.trim()) return null;
  return {
    text: cleanBody.trim(),
    title,
    itemType: isBible ? 'bible' : rawType,
    visible: true
  };
}

export async function fetchBibleTextFromHtmlView(rawUrl, fallbackTitle = '', fetchImpl = fetch) {
  const targetUrl = normalizeHtmlViewJsonUrl(rawUrl);
  if (!targetUrl) return null;
  try {
    const res = await fetchImpl(targetUrl, {
      method: 'GET',
      headers: { Accept: 'application/json, text/plain, */*' },
      signal: AbortSignal.timeout(1200)
    });
    if (!res.ok) return null;
    const raw = await res.text();
    if (!raw || !raw.trim()) return null;
    let parsed;
    try {
      parsed = JSON.parse(raw);
    } catch {
      return null;
    }
    return extractSlideFromHtmlViewJson(parsed, fallbackTitle);
  } catch {
    return null;
  }
}

function buildActionUrl(hCfg, action) {
  const host = (hCfg.host || '127.0.0.1').trim();
  const port = hCfg.port || 8091;
  const token = encodeURIComponent(hCfg.token || '');
  return `http://${host}:${port}/api/${action}?token=${token}`;
}

async function postAction(fetchImpl, hCfg, action, body) {
  const url = buildActionUrl(hCfg, action);
  const res = await fetchImpl(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS)
  });

  let rawText;
  try {
    rawText = await res.text();
  } catch (err) {
    if (err?.name === 'AbortError' || err?.name === 'TimeoutError' || /timeout|aborted/i.test(String(err?.message || ''))) {
      throw err;
    }
    throw new Error(`Falha ao ler resposta do Holyrics: ${err?.message || err}`);
  }

  let json = null;
  if (rawText && rawText.trim()) {
    try {
      json = JSON.parse(rawText);
    } catch {
      json = null;
    }
  }

  if (json?.status === 'error') {
    const errMsg = String(json.error || `HTTP ${res.status}`);
    const err = new Error(errMsg);
    err.holyricsError = errMsg;
    throw err;
  }

  if (!res.ok) {
    throw new Error(`HTTP ${res.status}`);
  }

  if (!json || typeof json !== 'object') {
    throw new Error('Resposta inválida (não-JSON) do servidor Holyrics');
  }

  return json;
}

function formatDiagnosticError(err) {
  const msg = String(err?.holyricsError || err?.message || err || '');
  const lower = msg.toLowerCase();
  if (lower.includes('token') || lower.includes('unauthorized') || lower.includes('permission')) {
    return `Token inválido ou sem permissão para GetCurrentPresentation (${msg}). Verifique Arquivo > Configurações > API Server > Gerenciar Permissões no Holyrics.`;
  }
  if (lower.includes('timeout') || lower.includes('aborted')) {
    return 'Tempo esgotado ao conectar no Holyrics. Verifique se o API Server está ativo e o IP/porta estão corretos.';
  }
  if (lower.includes('econnrefused') || lower.includes('fetch failed') || lower.includes('network')) {
    return 'Não foi possível conectar ao Holyrics API Server. Confira se o Holyrics está aberto e o API Server está ligado na porta configurada.';
  }
  return `Erro ao consultar o Holyrics: ${msg}`;
}

function isLocalHost(host) {
  const h = String(host || '').trim().toLowerCase();
  return !h || h === '127.0.0.1' || h === 'localhost' || h === '::1';
}

async function probeEndpoint(fetchImpl, host, port) {
  const cleanHost = (host || '127.0.0.1').trim();
  const cleanPort = Number(port) || 8091;
  const url = `http://${cleanHost}:${cleanPort}/api/GetCurrentPresentation?token=__probe__`;
  try {
    const res = await fetchImpl(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ include_slides: false }),
      signal: AbortSignal.timeout(PROBE_TIMEOUT_MS)
    });
    const raw = await res.text().catch(() => '');
    let json = null;
    try {
      json = raw ? JSON.parse(raw) : null;
    } catch {
      json = null;
    }
    const looksLikeHolyrics = Boolean(
      (json && typeof json === 'object' && ('status' in json || 'error' in json || 'data' in json)) ||
      res.status === 401 ||
      res.status === 403
    );
    return {
      reachable: looksLikeHolyrics,
      host: cleanHost,
      port: cleanPort,
      status: res.status
    };
  } catch {
    return { reachable: false, host: cleanHost, port: cleanPort };
  }
}

function classifyConnectionError(err) {
  const msg = String(err?.holyricsError || err?.message || err || '');
  const lower = msg.toLowerCase();
  if (lower.includes('token') || lower.includes('unauthorized') || lower.includes('permission')) {
    return 'INVALID_TOKEN';
  }
  if (lower.includes('timeout') || lower.includes('aborted')) {
    return 'TIMEOUT';
  }
  if (lower.includes('econnrefused') || lower.includes('fetch failed') || lower.includes('network')) {
    return 'NOT_REACHABLE';
  }
  return 'ERROR';
}

export function createHolyricsClient({ getConfig, onSlide, onStatus, fetchImpl = fetch }) {
  let running = false;
  let timer = null;
  let connected = false;
  const imageStore = { current: null };

  function getLiveImage() {
    return imageStore.current || null;
  }

  async function fetchPluginJson(rawPluginUrl, { useImgCache = true } = {}) {
    const endpoints = resolvePluginEndpoints(rawPluginUrl);
    if (!endpoints) {
      throw new Error('URL do Plugin Holyrics inválida. Exemplo: http://192.168.1.6:80/view/text');
    }
    const urlObj = new URL(endpoints.jsonUrl);
    urlObj.searchParams.set('html_type', String(endpoints.htmlType));
    urlObj.searchParams.set('img_id', useImgCache && imageStore.current?.id ? imageStore.current.id : '');

    const res = await fetchImpl(urlObj.toString(), {
      method: 'GET',
      headers: { Accept: 'application/json, text/plain, */*' },
      signal: AbortSignal.timeout(3000)
    });

    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`);
    }

    const raw = await res.text();
    let parsed = null;
    try {
      parsed = raw ? JSON.parse(raw) : null;
    } catch {
      parsed = null;
    }

    if (!parsed || typeof parsed !== 'object' || !parsed.map || typeof parsed.map !== 'object') {
      throw new Error('A URL informada não retornou o JSON do Plugin Holyrics (verifique se o endereço é da saída HTML /view/text).');
    }

    return { endpoints, json: parsed };
  }

  function formatPluginError(err, rawUrl) {
    const msg = String(err?.message || err || '');
    const lower = msg.toLowerCase();
    if (lower.includes('timeout') || lower.includes('aborted')) {
      return `Tempo esgotado ao acessar o Plugin Holyrics (${rawUrl}). Verifique se o Plugin Holyrics está iniciado em Ferramentas → Plugin Holyrics.`;
    }
    if (lower.includes('econnrefused') || lower.includes('fetch failed') || lower.includes('network')) {
      return `Não foi possível acessar o Plugin Holyrics em ${rawUrl}. Confira se o servidor foi iniciado em Ferramentas → Plugin Holyrics.`;
    }
    return `Erro ao conectar no Plugin Holyrics: ${msg}`;
  }

  async function pollPluginOnce(pluginUrl) {
    try {
      const { json } = await fetchPluginJson(pluginUrl, { useImgCache: true });
      const slide = extractSlideFromPluginMap(json, imageStore);
      connected = true;

      const label = slide.visible
        ? `${formatPluginTypeLabel(slide.itemType)}${slide.title ? ` • ${slide.title}` : ''}`
        : 'Tela livre (aguardando projeção)';

      onStatus?.({
        state: 'connected',
        mode: 'plugin',
        message: `Conectado ao Plugin Holyrics • ${label}`,
        lastSuccessAt: Date.now()
      });

      onSlide?.(slide);
      return { ok: true, mode: 'plugin', slide };
    } catch (err) {
      connected = false;
      onStatus?.({
        state: 'error',
        mode: 'plugin',
        reason: classifyConnectionError(err),
        message: formatPluginError(err, pluginUrl)
      });
      return { ok: false, error: err };
    }
  }

  async function discoverLocalApiServer(preferredHost = '127.0.0.1', preferredPort = 8091) {
    const host = (preferredHost || '127.0.0.1').trim();
    const port = Number(preferredPort) || 8091;

    const first = await probeEndpoint(fetchImpl, host, port);
    if (first.reachable) return first;

    if (!isLocalHost(host)) {
      return null;
    }

    const otherPorts = COMMON_LOCAL_PORTS.filter((p) => p !== port);
    const probes = await Promise.all(otherPorts.map((p) => probeEndpoint(fetchImpl, '127.0.0.1', p)));
    return probes.find((p) => p.reachable) || null;
  }

  async function pollOnce() {
    const cfg = getConfig();
    const hCfg = cfg.holyrics;

    if (!hCfg.enabled) {
      connected = false;
      onStatus?.({
        state: 'disconnected',
        reason: 'disabled',
        message: 'Integração com Holyrics desativada'
      });
      return { ok: false, disabled: true };
    }

    const activePluginUrl = (hCfg.pluginUrl || hCfg.htmlViewUrl || '').trim();
    if (activePluginUrl) {
      return pollPluginOnce(activePluginUrl);
    }

    if (!hCfg.token) {
      connected = false;
      onStatus?.({
        state: 'disconnected',
        reason: 'missing-url',
        message: 'Cole a URL da saída HTML do Plugin Holyrics (Ferramentas → Plugin Holyrics) para conectar'
      });
      return { ok: false, missingToken: true };
    }

    try {
      const presJson = await postAction(fetchImpl, hCfg, 'GetCurrentPresentation', {
        include_slides: true,
        include_slide_comment: false
      });

      connected = true;
      onStatus?.({
        state: 'connected',
        mode: 'api',
        message: presJson?.data?.name
          ? `Conectado ao Holyrics • ${presJson.data.name}`
          : 'Conectado ao Holyrics',
        lastSuccessAt: Date.now()
      });

      let slide = extractSlideFromPresentation(presJson);

      if (!slide.visible && isBibleItemType(slide.itemType) && slide.title && hCfg.htmlViewUrl) {
        const hydrated = await fetchBibleTextFromHtmlView(hCfg.htmlViewUrl, slide.title, fetchImpl);
        if (hydrated?.text) {
          slide = {
            ...slide,
            text: hydrated.text,
            title: hydrated.title || slide.title,
            itemType: 'bible',
            visible: true
          };
        }
      }

      const shouldCheckCpInfo = !slide.visible && (
        hCfg.useCpInfoFallback || cfg.display?.contentFilter !== 'songs-only'
      );
      if (shouldCheckCpInfo) {
        try {
          const cpJson = await postAction(fetchImpl, hCfg, 'GetCPInfo', {});
          const cpData = cpJson?.data;
          if (cpData?.show && typeof cpData.text === 'string' && cpData.text.trim()) {
            const cpType = typeof cpData.type === 'string' ? cpData.type.trim().toLowerCase() : '';
            const parsedBible = parseBibleText(cpData.text, cpData.reference || cpData.title || '');
            const looksLikeBible = isBibleItemType(cpType) || parsedBible.isBible;
            if (looksLikeBible) {
              slide = {
                text: parsedBible.body || cpData.text,
                title: parsedBible.reference || cpData.reference || cpData.title || 'Bíblia',
                slideNumber: 1,
                totalSlides: 1,
                slideDescription: '',
                itemType: 'bible',
                fromCpInfo: false,
                visible: true
              };
            } else if (hCfg.useCpInfoFallback || cfg.display?.contentFilter === 'songs-and-text') {
              slide = {
                text: cpData.text,
                title: cpData.title || 'Painel de Comunicação',
                slideNumber: 1,
                totalSlides: 1,
                slideDescription: '',
                itemType: 'announcement',
                fromCpInfo: true,
                visible: true
              };
            }
          }
        } catch {
          // Ignore optional GetCPInfo permission/network errors when primary call succeeded
        }
      }

      onSlide?.(slide);
      return { ok: true, slide };
    } catch (err) {
      connected = false;
      onStatus?.({
        state: 'error',
        reason: classifyConnectionError(err),
        message: formatDiagnosticError(err)
      });
      return { ok: false, error: err };
    }
  }

  async function testConnection(overrideHolyricsConfig = null) {
    const baseCfg = getConfig().holyrics;
    const hCfg = overrideHolyricsConfig
      ? {
          ...baseCfg,
          ...overrideHolyricsConfig,
          token: overrideHolyricsConfig.token?.trim() ? overrideHolyricsConfig.token.trim() : baseCfg.token
        }
      : baseCfg;

    const candidatePluginUrl = (
      overrideHolyricsConfig?.pluginUrl !== undefined
        ? overrideHolyricsConfig.pluginUrl
        : (overrideHolyricsConfig?.htmlViewUrl !== undefined
          ? overrideHolyricsConfig.htmlViewUrl
          : (hCfg.pluginUrl || hCfg.htmlViewUrl || ''))
    ).trim();

    if (candidatePluginUrl) {
      try {
        const { endpoints, json } = await fetchPluginJson(candidatePluginUrl, { useImgCache: false });
        const slide = extractSlideFromPluginMap(json, imageStore);
        const detail = slide.visible
          ? ` Projeção ativa: ${formatPluginTypeLabel(slide.itemType)}${slide.title ? ` ("${slide.title}")` : ''}.`
          : ' Nenhuma projeção ativa no momento (pronto para receber músicas, Bíblia, imagens, textos e mídias).';
        return {
          ok: true,
          mode: 'plugin',
          pluginUrl: endpoints.inputUrl,
          jsonUrl: endpoints.jsonUrl,
          message: `Conectado ao Plugin Holyrics com sucesso!${detail}`,
          slide
        };
      } catch (err) {
        return {
          ok: false,
          mode: 'plugin',
          code: classifyConnectionError(err),
          message: formatPluginError(err, candidatePluginUrl)
        };
      }
    }

    if (!hCfg.token) {
      return {
        ok: false,
        code: 'NEEDS_PLUGIN_URL',
        message: 'Informe a URL da saída HTML do Plugin Holyrics (ex.: http://192.168.1.6:80/view/text) antes de testar.'
      };
    }

    try {
      const presJson = await postAction(fetchImpl, hCfg, 'GetCurrentPresentation', {
        include_slides: true,
        include_slide_comment: false
      });
      const slide = extractSlideFromPresentation(presJson);
      const detail = presJson?.data?.name
        ? ` Apresentação ativa: "${presJson.data.name}" (slide ${slide.slideNumber}/${slide.totalSlides || '?'}).`
        : ' Nenhuma apresentação aberta no momento (pronto para receber letras).';
      return {
        ok: true,
        host: hCfg.host,
        port: hCfg.port,
        message: `Conexão estabelecida com sucesso no Holyrics (${hCfg.host}:${hCfg.port})!${detail}`,
        presentation: presJson?.data || null,
        slide
      };
    } catch (err) {
      return {
        ok: false,
        code: classifyConnectionError(err),
        message: formatDiagnosticError(err)
      };
    }
  }

  async function connectNow(overrideHolyricsConfig = null) {
    const baseCfg = getConfig().holyrics;
    const candidatePluginUrl = (
      overrideHolyricsConfig?.pluginUrl !== undefined
        ? overrideHolyricsConfig.pluginUrl
        : (overrideHolyricsConfig?.htmlViewUrl !== undefined
          ? overrideHolyricsConfig.htmlViewUrl
          : (baseCfg.pluginUrl || baseCfg.htmlViewUrl || ''))
    ).trim();

    if (candidatePluginUrl) {
      const attempt = await testConnection({ pluginUrl: candidatePluginUrl });
      if (attempt.ok) {
        connected = true;
        const label = attempt.slide?.visible
          ? `${formatPluginTypeLabel(attempt.slide.itemType)}${attempt.slide.title ? ` • ${attempt.slide.title}` : ''}`
          : 'Tela livre (aguardando projeção)';
        onStatus?.({
          state: 'connected',
          mode: 'plugin',
          message: `Conectado ao Plugin Holyrics • ${label}`,
          lastSuccessAt: Date.now()
        });
        if (attempt.slide) {
          onSlide?.(attempt.slide);
        }
        return {
          ok: true,
          mode: 'plugin',
          pluginUrl: attempt.pluginUrl,
          message: attempt.message,
          slide: attempt.slide
        };
      }
      return {
        ok: false,
        mode: 'plugin',
        code: attempt.code || 'NOT_REACHABLE',
        message: attempt.message
      };
    }

    const hCfg = {
      ...baseCfg,
      ...(overrideHolyricsConfig && typeof overrideHolyricsConfig === 'object' ? overrideHolyricsConfig : {}),
      host: (overrideHolyricsConfig?.host || baseCfg.host || '127.0.0.1').trim() || '127.0.0.1',
      port: Number(overrideHolyricsConfig?.port || baseCfg.port || 8091) || 8091,
      token: overrideHolyricsConfig?.token?.trim() ? overrideHolyricsConfig.token.trim() : baseCfg.token
    };

    // Case 1: No token yet — auto-detect if Holyrics API Server is running locally
    if (!hCfg.token) {
      const detected = await discoverLocalApiServer(hCfg.host, hCfg.port);
      if (detected) {
        return {
          ok: false,
          code: 'NEEDS_TOKEN',
          detected: { host: detected.host, port: detected.port },
          message: `Holyrics encontrado em ${detected.host}:${detected.port}! Cole o Token da API abaixo e clique em Conectar — ou use o Botão "Conectar Kinetic" dentro do Holyrics (sem precisar de token).`
        };
      }
      return {
        ok: false,
        code: 'NOT_REACHABLE',
        detected: null,
        message: 'Não encontramos o Holyrics aberto neste computador. Abra o Holyrics e ative o API Server, ou clique no botão "Conectar Kinetic" dentro do Holyrics.'
      };
    }

    // Case 2: Token is available — try configured host:port first
    let attempt = await testConnection(hCfg);
    let finalHost = hCfg.host;
    let finalPort = hCfg.port;

    // If unreachable on configured local port, scan common local Holyrics ports automatically
    if (!attempt.ok && (attempt.code === 'NOT_REACHABLE' || attempt.code === 'TIMEOUT') && isLocalHost(hCfg.host)) {
      const detected = await discoverLocalApiServer(hCfg.host, hCfg.port);
      if (detected && (detected.host !== hCfg.host || detected.port !== hCfg.port)) {
        finalHost = detected.host;
        finalPort = detected.port;
        attempt = await testConnection({ ...hCfg, host: finalHost, port: finalPort });
      }
    }

    if (attempt.ok) {
      connected = true;
      onStatus?.({
        state: 'connected',
        mode: 'api',
        message: attempt.presentation?.name
          ? `Conectado ao Holyrics • ${attempt.presentation.name}`
          : 'Conectado ao Holyrics',
        lastSuccessAt: Date.now()
      });
      if (attempt.slide) {
        onSlide?.(attempt.slide);
      }
      return {
        ok: true,
        mode: 'api',
        host: finalHost,
        port: finalPort,
        message: attempt.message,
        presentation: attempt.presentation,
        slide: attempt.slide
      };
    }

    if (attempt.code === 'INVALID_TOKEN') {
      return {
        ok: false,
        code: 'INVALID_TOKEN',
        detected: { host: finalHost, port: finalPort },
        message: `Holyrics encontrado em ${finalHost}:${finalPort}, mas o Token informado não foi aceito. Confira o Token em Arquivo → Configurações → API Server → Gerenciar Permissões (permissão GetCurrentPresentation).`
      };
    }

    return {
      ok: false,
      code: attempt.code || 'NOT_REACHABLE',
      detected: null,
      message: attempt.message
    };
  }

  function scheduleNext() {
    if (!running) return;
    const cfg = getConfig();
    const delay = connected ? Math.max(100, cfg.holyrics.pollIntervalMs || 250) : DISCONNECTED_BACKOFF_MS;
    timer = setTimeout(async () => {
      if (!running) return;
      await pollOnce();
      scheduleNext();
    }, delay);
  }

  function start() {
    if (running) return;
    running = true;
    pollOnce().finally(() => scheduleNext());
  }

  function stop() {
    running = false;
    connected = false;
    if (timer) {
      clearTimeout(timer);
      timer = null;
    }
  }

  function restart() {
    stop();
    start();
  }

  return { start, stop, restart, pollOnce, testConnection, connectNow, discoverLocalApiServer, getLiveImage };
}
