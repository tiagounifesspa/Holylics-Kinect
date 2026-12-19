// =========================================================================
// Holyrics Kinetic Lyrics — Catálogo Único Compartilhado (Server + Browser)
// =========================================================================

export const PRESET_CATALOG = Object.freeze([
  { id: 'auto', label: 'Automático (Inteligente)', desc: 'Escolhe o melhor layout para cada slide', sample: 'AUTO MIX', miniClass: 'mini-auto', kinetic: false },
  { id: 'brush-impact', label: 'Brush Impacto', desc: 'Pincel urbano com linha principal destacada', sample: 'ENCONTRO', miniClass: 'mini-brush-impact', kinetic: true },
  { id: 'tech-eclipse', label: 'Tech Eclipse (Glitch)', desc: 'Tipografia larga com aberração cromática', sample: 'MEIA-NOITE', miniClass: 'mini-tech-eclipse', kinetic: true },
  { id: 'wide-minimal', label: 'Minimalista Espaçado', desc: 'Espaçamento amplo e entrada cinematográfica', sample: 'NECESSÁRIO', miniClass: 'mini-wide-minimal', kinetic: true },
  { id: 'ribbon-red', label: 'Faixa Vermelha Rasgada', desc: 'Faixa rasgada na cor destaque de alto impacto', sample: 'CHAMA ACESA', miniClass: 'mini-ribbon-red', kinetic: true },
  { id: 'mixed-editorial', label: 'Editorial Misto', desc: 'Mistura pincel expressivo com fonte geométrica', sample: 'O Filho Virá', miniClass: 'mini-mixed-editorial', kinetic: true },
  { id: 'ribbon-contrast', label: 'Faixa Contraste Escura', desc: 'Faixa escura rasgada com borda e faíscas', sample: 'FÉ NA TERRA', miniClass: 'mini-ribbon-contrast', kinetic: true },
  { id: 'clean-editorial', label: 'Editorial Limpo', desc: 'Cartão fosco legível para leitura e avisos', sample: 'ADORAÇÃO', miniClass: 'mini-clean-editorial', kinetic: false },
  { id: 'kinetic-poster', label: 'Pôster Gigante', desc: 'Condensado de telão alternando sólido e contorno', sample: 'PODEROSO', miniClass: 'mini-kinetic-poster', kinetic: true },
  { id: 'worship-serif', label: 'Adoração Clássica', desc: 'Serifado elegante com ornamentos sutis', sample: 'Tua Graça', miniClass: 'mini-worship-serif', kinetic: true },
  { id: 'neon-frame', label: 'Moldura Neon (HUD)', desc: 'Cantoneiras luminosas envolvendo a letra', sample: 'GLÓRIA', miniClass: 'mini-neon-frame', kinetic: true },
  { id: 'highlight-marker', label: 'Marca-Texto', desc: 'Blocos inclinados estilo lyric video moderno', sample: 'SANTO É', miniClass: 'mini-highlight-marker', kinetic: true },
  { id: 'staircase-flow', label: 'Cascata Diagonal', desc: 'Linhas em degraus com barra lateral luminosa', sample: 'EXALTADO', miniClass: 'mini-staircase-flow', kinetic: true },
  { id: 'cinema-bars', label: 'Cinema Widescreen', desc: 'Linhas cinematográficas com itálico dramático', sample: 'Rei dos Reis', miniClass: 'mini-cinema-bars', kinetic: true },
  { id: 'split-duotone', label: 'Duotone Editorial', desc: 'Contraste gigante em duas cores estilo capa', sample: 'ALELUIA', miniClass: 'mini-split-duotone', kinetic: true },
  { id: 'glass-card', label: 'Vidro Translúcido', desc: 'Cartão glassmorphism com brilho no topo', sample: 'EM TUA LUZ', miniClass: 'mini-glass-card', kinetic: true },
  // Amostra 1 & Amostra 2 — Cinematográficos
  { id: 'emerald-editorial', label: 'Esmeralda Editorial', desc: 'Alternância sans + serif itálico com respiração editorial', sample: 'Tua Presença', miniClass: 'mini-emerald-editorial', kinetic: true },
  { id: 'worship-focus', label: 'Foco Adoração', desc: 'Palavra central luminosa em halo esmeralda suave', sample: 'EM TEU NOME', miniClass: 'mini-worship-focus', kinetic: true },
  { id: 'golden-orbit', label: 'Órbita Dourada', desc: 'Palavra focal gigante em ouro champanhe estendido', sample: 'GLÓRIA', miniClass: 'mini-golden-orbit', kinetic: true },
  { id: 'glory-spotlight', label: 'Holofote de Glória', desc: 'Feixe luminoso dourado com destaque majestoso', sample: 'REI ETERNO', miniClass: 'mini-glory-spotlight', kinetic: true },
  // Coleção Lyric Pro — Jovem, Cromo, Neon Líquido & Carimbo
  { id: 'jovem-karaoke', label: 'Jovem (Tarja Dinâmica)', desc: 'Destaque móvel elástico acompanhando palavra por palavra', sample: 'SILÊNCIO', miniClass: 'mini-jovem-karaoke', kinetic: true },
  { id: 'cromo-scan', label: 'Cromo (Varredura)', desc: 'Linha de scanner luminosa revelando título largo monumental', sample: 'ESCURIDÃO', miniClass: 'mini-cromo-scan', kinetic: true },
  { id: 'cromo-y2k', label: 'Cromo Y2K (Metálico)', desc: 'Caligrafia fluida + palavra cromada com reflexo especular a 105°', sample: 'TUA VOZ', miniClass: 'mini-cromo-y2k', kinetic: true },
  { id: 'neon-liquido', label: 'Neon Líquido (RGB)', desc: 'Contraste ultra-espaçado + palavra-chave com aberração RGB viva', sample: 'INTEIRO', miniClass: 'mini-neon-liquido', kinetic: true },
  { id: 'carimbo-stamp', label: 'Carimbo (Selo Sólido)', desc: 'Palavra-chave em bloco retangular chapado com batida de carimbo', sample: 'GLÓRIA', miniClass: 'mini-carimbo-stamp', kinetic: true }
]);

export const KINETIC_PRESETS = Object.freeze(
  PRESET_CATALOG.filter(p => p.kinetic).map(p => p.id)
);

export const ALL_PRESETS = Object.freeze(
  PRESET_CATALOG.filter(p => p.id !== 'auto').map(p => p.id)
);

export const VALID_PRESETS = Object.freeze(
  PRESET_CATALOG.map(p => p.id)
);

export const BACKGROUND_CATALOG = Object.freeze([
  { id: 'custom-media', label: 'Vídeos em Loop', desc: 'Reproduz o vídeo selecionado acima', badge: 'LOOP', previewText: 'MP4 LOOP', static: false },
  { id: 'eclipse-dark', label: 'Eclipse Animado', desc: 'Halo solar escuro em CSS 60fps', badge: 'CSS', previewText: 'ECLIPSE', static: true },
  { id: 'paper-light', label: 'Papel Grunge Claro', desc: 'Textura clara com texto escuro', badge: 'CLARO', previewText: 'EDITORIAL', static: true },
  { id: 'emerald-mist', label: 'Névoa Esmeralda', desc: 'Atmosfera cinematográfica esmeralda em CSS', badge: 'CSS', previewText: 'ESMERALDA', static: true },
  { id: 'golden-orbit', label: 'Órbita de Glória', desc: 'Vórtice dourado com holofotes em CSS', badge: 'CSS', previewText: 'ÓRBITA', static: true },
  { id: 'transparent', label: 'Transparente (OBS)', desc: 'Fundo alfa para OBS / vMix', badge: 'OBS', previewText: 'ALPHA', static: true },
  { id: 'chroma-green', label: 'Chroma Key Verde', desc: 'Fundo verde #00B140 para mesas HDMI / ATEM', badge: 'CHROMA', previewText: 'GREEN KEY', static: true },
  { id: 'chroma-magenta', label: 'Chroma Key Magenta', desc: 'Fundo magenta #FF00FF para chroma alternativo', badge: 'CHROMA', previewText: 'MAGENTA', static: true }
]);

export const VALID_BACKGROUNDS = Object.freeze(
  BACKGROUND_CATALOG.map(b => b.id)
);

export const VALID_STATIC_BACKGROUNDS = Object.freeze(
  BACKGROUND_CATALOG.filter(b => b.static).map(b => b.id)
);

export const TRANSITION_CATALOG = Object.freeze([
  { id: 'preset', label: 'Padrão do Preset', desc: 'Cada layout usa sua coreografia cinética nativa.' },
  { id: 'fade-blur', label: 'Fade + Blur Óptico', desc: 'Fusão cinematográfica com desfoque suave.' },
  { id: 'zoom-punch', label: 'Zoom Impacto', desc: 'Entrada forte com escala e batida de lyric video.' },
  { id: 'slide-up', label: 'Deslizar p/ Cima', desc: 'Subida vertical limpa, ideal para adoração e OBS.' },
  { id: 'slide-side', label: 'Deslizar Lateral', desc: 'Movimento horizontal ágil com leve inclinação.' },
  { id: 'glitch-cut', label: 'Corte Glitch RGB', desc: 'Corte energético com separação ciano e vermelho.' },
  { id: 'flip-3d', label: 'Rotação 3D Suave', desc: 'Giro em perspectiva 3D no eixo horizontal.' },
  // Amostra 1 & Amostra 2 — Cinematográficas
  { id: 'word-blur', label: 'Revelação por Palavra', desc: 'Cada palavra surge em cascata suave com foco óptico.' },
  { id: 'drift-editorial', label: 'Deriva Editorial', desc: 'Deslize lateral suave e elegante em baixa velocidade.' },
  { id: 'zoom-dissolve', label: 'Zoom Dissolve', desc: 'Aproximação contínua cinematográfica com fade.' },
  { id: 'curtain-wipe', label: 'Abertura em Cortina', desc: 'Revelação horizontal simétrica de impacto majestoso.' },
  { id: 'iris-sweep', label: 'Varredura de Íris', desc: 'Abertura radial luminosa a partir do centro.' },
  // Coleção Lyric Pro — Transições
  { id: 'jovem-rise', label: 'Subida Jovem (Rise)', desc: 'Cada palavra sobe do desfoque em cascata ágil de louvor jovem.' },
  { id: 'cromo-scan', label: 'Varredura Cromo (Scan)', desc: 'Revelação vertical progressiva com convergência de espaçamento.' },
  { id: 'liquid-zoom', label: 'Zoom Elástico (Líquido)', desc: 'Expansão do centro com leve overshoot elástico estilo neon líquido.' },
  { id: 'carimbo-slam', label: 'Batida de Carimbo (Slam)', desc: 'Impacto pesado de escala grande para normal com quique de selo.' },
  { id: 'shutter-flash', label: 'Fresta de Luz (Shutter)', desc: 'Abertura vertical em fresta cinematográfica com flash luminoso.' }
]);

export const VALID_TRANSITIONS = Object.freeze(
  TRANSITION_CATALOG.map(t => t.id)
);

export const LETTER_STYLE_CATALOG = Object.freeze([
  { id: 'preset', label: 'Automático do Preset', desc: 'Usa a fonte nativa de cada layout', sample: 'AUTO MIX', sampleClass: 'sample-clean-modern' },
  { id: 'brush-urban', label: 'Brush Urbano', desc: 'Caveat Brush • traço de pincel', sample: 'AO ENCONTRO', sampleClass: 'sample-brush-urban' },
  { id: 'tech-wide', label: 'Geométrica Larga', desc: 'Unbounded • moderna e larga', sample: 'MEIA-NOITE', sampleClass: 'sample-tech-wide' },
  { id: 'editorial-serif', label: 'Editorial Serifado', desc: 'Playfair Display • itálico clássico', sample: 'Graça e Glória', sampleClass: 'sample-editorial-serif' },
  { id: 'condensed-impact', label: 'Impacto Condensado', desc: 'Bebas Neue • alta presença', sample: 'SANTO É O SENHOR', sampleClass: 'sample-condensed-impact' },
  { id: 'clean-modern', label: 'Minimalista Clean', desc: 'Montserrat • limpa e versátil', sample: 'É NECESSÁRIO', sampleClass: 'sample-clean-modern' },
  { id: 'outline-neon', label: 'Contorno Neon', desc: 'Vazado luminoso com brilho neon', sample: 'CHAMA ACESA', sampleClass: 'sample-outline-neon' },
  { id: 'gradient-chrome', label: 'Gradiente Chama', desc: 'Cromado metálico na cor destaque', sample: 'FÉ NA TERRA', sampleClass: 'sample-gradient-chrome' },
  { id: 'gold-majestic', label: 'Ouro Majestoso', desc: 'Cinzel • textura dourada real', sample: 'REI DOS REIS', sampleClass: 'sample-gold-majestic' },
  { id: 'worship-script', label: 'Caligrafia Adoração', desc: 'Dancing Script • escrita fluida', sample: 'Tua Graça', sampleClass: 'sample-worship-script' },
  { id: 'cyber-hud', label: 'Cyber Futurista', desc: 'Chakra Petch • brilho cromático', sample: 'ALTA VOLTAGEM', sampleClass: 'sample-cyber-hud' },
  { id: 'syne-art', label: 'Arte Contemporânea', desc: 'Syne • design editorial moderno', sample: 'GLÓRIA ETERNA', sampleClass: 'sample-syne-art' },
  { id: 'retro-3d', label: 'Relevo 3D Sólido', desc: 'Anton • extrusão em camadas 3D', sample: 'CELEBRAÇÃO', sampleClass: 'sample-retro-3d' },
  { id: 'ice-crystal', label: 'Cristal & Prata', desc: 'Oswald • metálico gelo e prata', sample: 'LUZ DO MUNDO', sampleClass: 'sample-ice-crystal' },
  { id: 'fire-ember', label: 'Fogo & Brasa', desc: 'Gradiente incandescente de chama', sample: 'FOGO DO CÉU', sampleClass: 'sample-fire-ember' },
  { id: 'double-stroke', label: 'Duplo Contorno', desc: 'Oswald vazado + sombra sólida', sample: 'SANTO NOME', sampleClass: 'sample-double-stroke' },
  // Amostra 1 & Amostra 2 — Cinematográficos
  { id: 'emerald-italic', label: 'Esmeralda Itálico', desc: 'Playfair Display • brilho jade editorial', sample: 'Tua Presença', sampleClass: 'sample-emerald-italic' },
  { id: 'jade-clean', label: 'Jade Minimalista', desc: 'Montserrat • limpo com nuance esmeralda', sample: 'PAZ PROFUNDA', sampleClass: 'sample-jade-clean' },
  { id: 'champagne-wide', label: 'Champanhe Estendido', desc: 'Unbounded • ouro champanhe luminoso', sample: 'GLÓRIA REAL', sampleClass: 'sample-champagne-wide' },
  { id: 'liquid-gold', label: 'Ouro Líquido', desc: 'Cinzel • gradiente ouro brilhante', sample: 'SANTO REI', sampleClass: 'sample-liquid-gold' },
  // Coleção Lyric Pro — Estilos de Letra
  { id: 'jovem-block', label: 'Jovem Block', desc: 'Montserrat Black • caixa alta urbana com brilho teal', sample: 'MEU LUGAR', sampleClass: 'sample-jovem-block' },
  { id: 'cromo-y2k', label: 'Cromo Y2K Metálico', desc: 'Unbounded • gradiente cromado 5 tons com brilho vivo', sample: 'CROMO Y2K', sampleClass: 'sample-cromo-y2k' },
  { id: 'cromo-ice', label: 'Cromo Gelo & Prata', desc: 'Unbounded • branco gelo azulado cinematográfico', sample: 'TUA VOZ', sampleClass: 'sample-cromo-ice' },
  { id: 'neon-liquido', label: 'Neon Líquido RGB', desc: 'Montserrat Black • aberração cromática RGB animada', sample: 'NEON RGB', sampleClass: 'sample-neon-liquido' },
  { id: 'carimbo-ink', label: 'Carimbo Editorial', desc: 'Anton • selo gráfico chapado de alto contraste', sample: 'CARIMBO', sampleClass: 'sample-carimbo-ink' }
]);

export const VALID_LETTER_STYLES = Object.freeze(
  LETTER_STYLE_CATALOG.map(l => l.id)
);

export const VALID_SPEEDS = Object.freeze(['slow', 'normal', 'intense']);
export const VALID_CONTENT_FILTERS = Object.freeze(['all', 'songs-and-bible', 'songs-and-text', 'songs-only']);
export const VALID_TEXT_CASES = Object.freeze(['uppercase', 'normal', 'capitalize']);
export const VALID_TEXT_EFFECTS = Object.freeze(['shadow', 'outline', 'glow', 'none', 'soft-halo', 'gold-bloom']);
export const VALID_VERTICAL_ALIGNS = Object.freeze(['top', 'center', 'bottom']);
export const VALID_PROJECTION_MODES = Object.freeze(['live', 'clear-text', 'standby-logo', 'blackout']);
export const VALID_IMAGE_FIT_MODES = Object.freeze(['framed', 'full-bleed']);

export const BUILTIN_BACKGROUND_CATALOG = Object.freeze({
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
  },
  'nevoa-esmeralda.mp4': {
    label: 'Névoa Esmeralda',
    category: 'Loop Embutido • Cinematográfico',
    isLight: false
  },
  'orbita-gloria.mp4': {
    label: 'Órbita de Glória',
    category: 'Loop Embutido • Cinematográfico',
    isLight: false
  },
  'nebula-safira.mp4': {
    label: 'Nébula Safira',
    category: 'Loop Embutido • Adoração',
    isLight: false
  },
  'veludo-rubi.mp4': {
    label: 'Veludo Rubi',
    category: 'Loop Embutido • Adoração',
    isLight: false
  }
});

export const BUILTIN_PROFILES = Object.freeze([
  Object.freeze({
    id: 'adoracao',
    name: 'Adoração Profunda',
    description: 'Ideal para músicas de adoração (ex.: Poderoso Deus). Vídeos suaves, fontes elegantes e transições fluidas.',
    accentColor: '#F5A623',
    animationSpeed: 'slow',
    textCase: 'uppercase',
    textEffect: 'shadow',
    scrimOpacity: 0.35,
    fontScale: 100,
    backgrounds: ['custom-media:aurora-adoracao.mp4', 'custom-media:particulas-ouro.mp4'],
    presets: ['wide-minimal', 'mixed-editorial', 'tech-eclipse'],
    letterStyles: ['editorial-serif', 'clean-modern', 'gradient-chrome'],
    transitions: ['fade-blur', 'slide-up', 'flip-3d'],
    varyOnSlide: true,
    varyBgOnSong: true,
    varyBgEveryNSlides: 4,
    builtin: true
  }),
  Object.freeze({
    id: 'animada',
    name: 'Louvor Animado & Jovem',
    description: 'Energia alta para músicas rápidas e celebração. Variação intensa de neon, faixas rasgadas e zoom/glitch.',
    accentColor: '#E5192D',
    animationSpeed: 'intense',
    textCase: 'uppercase',
    textEffect: 'glow',
    scrimOpacity: 0.25,
    fontScale: 105,
    backgrounds: ['custom-media:ondas-neon.mp4', 'custom-media:eclipse-fogo.mp4'],
    presets: ['ribbon-red', 'brush-impact', 'tech-eclipse', 'ribbon-contrast'],
    letterStyles: ['brush-urban', 'tech-wide', 'condensed-impact', 'outline-neon'],
    transitions: ['zoom-punch', 'glitch-cut', 'slide-side'],
    varyOnSlide: true,
    varyBgOnSong: true,
    varyBgEveryNSlides: 3,
    builtin: true
  }),
  Object.freeze({
    id: 'calma',
    name: 'Calma, Oração & Ministração',
    description: 'Visual sereno e contemplativo com bokeh dourado, tipografia limpa e entradas suaves sem cortes bruscos.',
    accentColor: '#38BDF8',
    animationSpeed: 'slow',
    textCase: 'normal',
    textEffect: 'shadow',
    scrimOpacity: 0.45,
    fontScale: 95,
    backgrounds: ['custom-media:particulas-ouro.mp4', 'custom-media:aurora-adoracao.mp4'],
    presets: ['wide-minimal', 'clean-editorial'],
    letterStyles: ['editorial-serif', 'clean-modern'],
    transitions: ['fade-blur', 'slide-up'],
    varyOnSlide: true,
    varyBgOnSong: true,
    varyBgEveryNSlides: 0,
    builtin: true
  }),
  Object.freeze({
    id: 'lyric-play',
    name: 'Impacto / Lyric Play',
    description: 'Estilo completo do exemplo1.mp4 alternando vídeos escuros e papel claro, mistura de fontes e faixas de impacto.',
    accentColor: '#E5192D',
    animationSpeed: 'normal',
    textCase: 'uppercase',
    textEffect: 'shadow',
    scrimOpacity: 0.3,
    fontScale: 100,
    backgrounds: ['custom-media:eclipse-fogo.mp4', 'custom-media:papel-grunge-loop.mp4', 'custom-media:ondas-neon.mp4'],
    presets: ['brush-impact', 'tech-eclipse', 'wide-minimal', 'ribbon-red', 'mixed-editorial', 'ribbon-contrast'],
    letterStyles: ['preset', 'brush-urban', 'tech-wide'],
    transitions: ['preset', 'zoom-punch', 'glitch-cut'],
    varyOnSlide: true,
    varyBgOnSong: true,
    varyBgEveryNSlides: 3,
    builtin: true
  }),
  Object.freeze({
    id: 'editorial-claro',
    name: 'Editorial Claro Moderno',
    description: 'Estética contemporânea clara com papel texturizado, tinta escura e destaques em azul/vermelho.',
    accentColor: '#2563EB',
    animationSpeed: 'normal',
    textCase: 'uppercase',
    textEffect: 'none',
    scrimOpacity: 0.15,
    fontScale: 100,
    backgrounds: ['custom-media:papel-grunge-loop.mp4', 'paper-light'],
    presets: ['brush-impact', 'mixed-editorial', 'wide-minimal', 'ribbon-contrast'],
    letterStyles: ['brush-urban', 'editorial-serif', 'condensed-impact'],
    transitions: ['fade-blur', 'slide-up', 'zoom-punch'],
    varyOnSlide: true,
    varyBgOnSong: true,
    varyBgEveryNSlides: 0,
    builtin: true
  }),
  Object.freeze({
    id: 'esmeralda-editorial',
    name: 'Esmeralda Editorial (Amostra 1)',
    description: 'Névoa esmeralda cinematográfica, contraste sans + serif itálico com alinhamento alternado e revelação palavra por palavra.',
    accentColor: '#34D399',
    animationSpeed: 'normal',
    textCase: 'normal',
    textEffect: 'soft-halo',
    scrimOpacity: 0.22,
    fontScale: 105,
    backgrounds: ['custom-media:nevoa-esmeralda.mp4', 'emerald-mist'],
    presets: ['emerald-editorial', 'worship-focus', 'worship-serif'],
    letterStyles: ['preset', 'emerald-italic', 'jade-clean'],
    transitions: ['word-blur', 'drift-editorial', 'zoom-dissolve'],
    varyOnSlide: true,
    varyBgOnSong: true,
    varyBgEveryNSlides: 0,
    builtin: true
  }),
  Object.freeze({
    id: 'orbita-gloria',
    name: 'Órbita de Glória (Amostra 2)',
    description: 'Vórtice orbital dourado com holofotes, palavra-chave gigante em ouro champanhe estendido e revelação em cortina.',
    accentColor: '#F5D08A',
    animationSpeed: 'normal',
    textCase: 'uppercase',
    textEffect: 'gold-bloom',
    scrimOpacity: 0.2,
    fontScale: 105,
    backgrounds: ['custom-media:orbita-gloria.mp4', 'golden-orbit', 'custom-media:particulas-ouro.mp4'],
    presets: ['golden-orbit', 'glory-spotlight', 'tech-eclipse'],
    letterStyles: ['preset', 'champagne-wide', 'liquid-gold'],
    transitions: ['curtain-wipe', 'iris-sweep', 'zoom-dissolve'],
    varyOnSlide: true,
    varyBgOnSong: true,
    varyBgEveryNSlides: 0,
    builtin: true
  })
]);
