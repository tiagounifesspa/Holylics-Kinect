# Design: Holyrics Kinetic Lyrics (Plugin/Módulo de Letras Animadas)

**Data:** 2026-12-08
**Status:** Pronto para aprovação do usuário (revisado via Builder Check + specs oficiais do Holyrics)
**Referência visual:** `exemplo1.mp4`

---

## 1. Intenção e Motivação

Igrejas que utilizam o **Holyrics** para projeção de louvor querem entregar uma estética moderna de *lyric video* — com tipografia cinética expressiva, mistura de fontes, faixas de destaque e animações de impacto — sem precisar pré-renderizar vídeos no After Effects para cada música.

O **Holyrics Kinetic Lyrics** é um módulo local integrado ao Holyrics que recebe o slide projetado em tempo real (via **API Server** e/ou **Gatilho JS do Holyrics**) e renderiza a letra a 60fps em uma tela web de projeção (`/stage`), controlada por um painel leve em português (`/control`). O operador continua conduzindo o culto normalmente dentro do Holyrics.

---

## 2. Objetivos, Não-Objetivos e Anti-Objetivos

### Objetivos
- Reproduzir fielmente a linguagem visual do `exemplo1.mp4`: tipografia cinética com mistura de fontes, hierarquia dinâmica entre linhas, faixas rasgadas de impacto, *glitch*/aberração cromática sutil, rabiscos/traços de apoio e transições energéticas.
- Integrar diretamente com o Holyrics (alvo: **Holyrics v2.21.0+**, com suporte total a Gatilho HTTP direto em **v2.23.0+**) de duas formas complementares:
  1. **Polling na API Server do Holyrics** (`POST /api/GetCurrentPresentation` com `{"include_slides": true}` + fallback opcional para `GetCPInfo`), exigindo apenas ativar a API e informar o token.
  2. **Webhook instantâneo** (`POST /api/webhook/slide`) acompanhado de um script pronto para o ambiente `JSLib` (`h.addTriggerListener` + `h.hly` + `h.apiRequestAsync`) do Holyrics, reduzindo a latência para milissegundos.
- Funcionar tanto para **telão/projetor presencial** (janela em tela cheia com fundos animados, textura clara ou vídeo/imagem local) quanto para **transmissão ao vivo no OBS/vMix** (modo de fundo transparente via *Browser Source*, na mesma máquina ou em outro PC na rede local).
- Operar **100% offline** durante o culto (fontes bundled localmente em `public/fonts/`, sem dependência de internet).
- Suportar integralmente acentuação do **português (PT-BR)**: `Á À Â Ã É Ê Í Ó Ô Õ Ú Ç`.
- Incluir **modo simulador** embutido no painel `/control` com trechos inspirados no `exemplo1.mp4` para teste e demonstração imediatos, mesmo sem o Holyrics aberto.

### Não-Objetivos (fora do escopo da v1)
- Substituir o banco de músicas, bíblia ou gerenciamento de playlists do Holyrics.
- Detecção automática de BPM/batida por microfone ou análise de áudio.
- Exportação de arquivos de vídeo (`.mp4`) pré-renderizados.
- Hospedagem em nuvem ou controle remoto pela internet pública (escopo é mesma máquina / rede local da igreja).

### Anti-Objetivos (o que seria um fracasso mesmo funcionando tecnicamente)
- Fontes sem acentuação em português que quebram letras como `É`, `Ã`, `Ç` para uma fonte padrão feia.
- Quebrar ou travar se o Holyrics for fechado, reiniciado ou perder conexão temporariamente (deve reconectar silenciosamente).
- Exigir internet ativa no computador da igreja para carregar fontes ou bibliotecas.
- Engasgos visuais, animações disparadas em duplicidade (conflito polling/webhook) ou cortes secos na transição entre slides.
- Obrigar o operador a editar cada música do banco do Holyrics antes do culto para que a tipografia fique boa.

---

## 3. Abordagens Consideradas

| Abordagem | Descrição | Trade-offs |
|---|---|---|
| **1. Módulo Integrado Local (API + Gatilho + Motor Web 60fps)** *(Escolhida)* | Servidor local Node.js conectado à API Server do Holyrics e a um Webhook de Gatilho JS, servindo `/stage` (projeção/OBS) e `/control` (painel). | **Prós:** Fidelidade real ao `exemplo1.mp4`, 60fps, funciona no telão e no OBS, lógica inteligente de estilos por slide, funciona offline. **Contras:** Precisa iniciar o módulo local (via `iniciar.bat`) junto com o Holyrics. |
| **2. Apenas CSS Customizado no Plugin HTML do Holyrics** | Injetar CSS no Plugin HTTP nativo do Holyrics / OBS sem servidor externo. | **Prós:** Zero processo extra. **Contras:** HTML fixo do Holyrics impede mistura de fontes por linha, faixas rasgadas dinâmicas, alternância inteligente de presets e simulador. |
| **3. Script Interno + Temas Nativos do Holyrics** | Manipular temas nativos via `Holyrics Script` e `custom_theme`. | **Prós:** Projeção 100% na janela nativa. **Contras:** Motor gráfico nativo não suporta animações cinéticas avançadas (*motion blur*, *glitch*, faixas rasgadas animadas, *tracking* animado). |

**Decisão:** O usuário escolheu a **Abordagem 1**.

---

## 4. Arquitetura Técnica e Rede

### Stack e Decisões de Engenharia *(definições do agente)*
- **Runtime:** Node.js v20+ (já instalado no ambiente: `v20.18.3`).
- **Zero dependências externas no servidor:** Uso exclusivo de módulos nativos (`node:http`, `node:fs`, `node:path`, `node:os`, `node:url`, `fetch` nativo) para inicialização instantânea e zero risco de falhas de instalação em PCs de igreja.
- **Sincronização em tempo real:** **Server-Sent Events (SSE)** em `GET /api/events` para empurrar atualizações de slide, status e configurações para todas as instâncias de `/stage` e `/control` abertas, com reconexão automática nativa do navegador/OBS.
- **Topologia de Rede e Segurança Local *(definição do agente)*:**
  - O servidor escuta em `0.0.0.0:3456` (porta configurável via `PORT` ou `config.json`), permitindo acesso tanto local (`http://localhost:3456`) quanto por outros dispositivos na rede local da igreja (ex.: PC separado de transmissão com OBS ou tablet do operador usando o IP LAN detectado via `os.networkInterfaces()`).
  - **Redação de token:** `GET /api/state` **nunca** devolve o token da API do Holyrics em texto puro — retorna apenas `hasToken: boolean` e `tokenHint` mascarado (ex.: `••••ef12`). `POST /api/config` só substitui o token salvo se receber um novo valor não vazio (ou flag explícita `clearToken: true`).
  - O `README.md` incluirá o passo rápido para liberar a porta `3456` no Firewall do Windows caso use em rede local.
- **Persistência:** Arquivo local `config.json` (criado automaticamente com defaults na primeira execução).
- **Inicializador Windows:** Arquivo `iniciar.bat` na raiz do projeto que sobe o servidor e abre `/control` no navegador padrão.

### Estrutura de Pastas Proposta
```text
Holylics/
├── iniciar.bat                          # Atalho de 1 clique para iniciar no Windows
├── package.json                         # Metadados e scripts (start, test)
├── config.json                          # Config salva (criada automaticamente; com defaults)
├── README.md                            # Guia completo em PT-BR (API, Gatilho, Telão, OBS e LAN)
├── server/
│   ├── index.js                         # Servidor HTTP (0.0.0.0), rotas estáticas, API REST e hub SSE
│   ├── state-manager.js                 # Máquina de estados: Blackout travado, precedência Webhook vs Polling, deduplicação
│   ├── config-store.js                  # Leitura/escrita segura de config.json com defaults e redação de token
│   ├── holyrics-client.js               # Poller resiliente para Holyrics API Server (v2.21.0+)
│   ├── slide-parser.js                  # Sanitização de tags HTML/Holyrics, auto-reflow de linhas longas, tags opcionais
│   └── style-engine.js                  # Seleção determinística e inteligente de presets por slide + detecção de refrão
├── public/
│   ├── stage/
│   │   ├── index.html                   # Tela de projeção / OBS Browser Source
│   │   ├── stage.css                    # Estilos dos 6 presets cinéticos + preset clean-editorial, fundos, SVG ribbons, keyframes
│   │   └── stage.js                     # Cliente SSE, renderização cinética, auto-fit anti-overflow, transições enter/exit, fullscreen
│   ├── control/
│   │   ├── index.html                   # Painel do operador em PT-BR
│   │   ├── control.css                  # Interface dark mode limpa e responsiva
│   │   └── control.js                   # Config Holyrics, live overrides, preview, blackout travado, simulador, URLs LAN/Local
│   ├── fonts/                           # Fontes open-source locais (.woff2) com suporte PT-BR completo
│   └── backgrounds/                     # Pasta para vídeos (.mp4/.webm) e imagens locais do usuário
├── holyrics-scripts/
│   └── holyrics-kinetic-trigger.js      # Script JSLib pronto para o Holyrics (h.addTriggerListener + h.apiRequestAsync)
└── tests/                               # Testes automatizados (node:test) para parser, style engine, state manager, client e HTTP API
```

---

## 5. Integração Exata com o Holyrics

### 5.1. Contrato da API Server do Holyrics (`v2.21.0+`)
Baseado na documentação oficial de `holyrics/API-Server`:
- **Requisição principal:**
  - `POST http://{host}:{port}/api/GetCurrentPresentation?token={token}`
  - Headers: `Content-Type: application/json`
  - Body obrigatório para receber os textos dos slides:
    ```json
    {
      "include_slides": true,
      "include_slide_comment": false
    }
    ```
- **Estrutura de resposta oficial tratada por `holyrics-client.js`:**
  ```json
  {
    "status": "ok",
    "data": {
      "id": "abc123",
      "type": "song",
      "name": "Nome da Música",
      "slide_number": 1,
      "total_slides": 8,
      "slide_type": "default",
      "slides": [
        {
          "number": 1,
          "text": "VAMOS\nAO SEU\nENCONTRO",
          "theme_id": "...",
          "slide_description": "Refrão"
        }
      ]
    }
  }
  ```
- **Regras de leitura:**
  - Se `data === null` ou `data === undefined`: nenhuma apresentação aberta → `visible: false`.
  - Se `data.slide_type` for diferente de `"default"` (valores oficiais: `"wallpaper"` [F8], `"blank"` [F9], `"black"` [F10], `"final_slide"`): ocultar projeção → `visible: false`.
  - Localizar o slide atual em `data.slides` por `s.number === data.slide_number` (com fallback seguro para `data.slides[data.slide_number - 1]`).
  - Extrair `slide.text` (sanitizando eventual marcação HTML/RTF/tags de estilo do Holyrics como `<b>`, `<color=...>`), `slide.slide_description` (ex.: `"Refrão"`, `"Coro"`, `"Chorus"`, `"Ponte"`) e `data.name`.
  - **Fallback `GetCPInfo`** *(opcional, ativável em `/control` para capturar avisos do Painel de Comunicação)*: `POST /api/GetCPInfo?token={token}` com `{}`; quando `data.show === true` e `data.text` não vazio, pode exibir o texto do painel de comunicação no layout limpo.
- **Resiliência:** timeout de `1500ms`; intervalo normal configurável (padrão `250ms`), reduzindo automaticamente para `2000ms` quando desconectado para não sobrecarregar a rede.

### 5.2. Tratamento de Conteúdos que Não São Música *(definição do agente)*
Na API oficial do Holyrics, `data.type` pode ser `song`, `verse`, `text`, `audio`, `image`, `announcement`, `automatic_presentation` ou `quick_presentation` — e `include_slides` **não está disponível para `verse` (versículos)**.
- **Padrão (`contentFilter: "songs-only"`):** Apenas `type === "song"` ativa os presets cinéticos; ao abrir versículo, imagem, áudio ou anúncio, `/stage` limpa a tela suavemente (`visible: false`) para não competir com o que está sendo exibido na transmissão/telão.
- **Opção no `/control` (`contentFilter: "songs-and-text"`):** Permite exibir também `text`, `announcement` e `quick_presentation` usando automaticamente o preset **`clean-editorial`** (tipografia moderna limpa, sem inclinação, sem glitch e sem faixa rasgada, focada em legibilidade).

### 5.3. Script de Gatilho (Trigger) para o Holyrics (`holyrics-scripts/holyrics-kinetic-trigger.js`)
Escrito especificamente para o ambiente real **`JSLib` (`h`)** do Holyrics (não usa `fetch` de navegador):
- Registra ouvintes com `h.addTriggerListener` (IDs fixos para evitar duplicação ao recarregar o script):
  - `when: 'displaying'`, `item: 'any_song_slide'` (e `any_text_slide`) → lê o estado atual via `h.hly('GetCurrentPresentation', { include_slides: true })` e envia `POST` assíncrono para o módulo local via `h.apiRequestAsync(WEBHOOK_URL, { type: 'POST', headers: { 'Content-Type': 'application/json' }, data: payload })`.
  - `when: 'closing'`, `item: 'any_song'` / `any_text` e `when: 'displaying'`, `item: 'f8'` / `'f9'` / `'f10'` → envia `{ visible: false }` imediatamente.
- Compatibilidade:
  - Em **Holyrics v2.23.0+**: funciona direto com a URL `http://127.0.0.1:3456/api/webhook/slide` adicionada em *Arquivo > Configurações > Avançado > JavaScript > Requisições permitidas*.
  - Em versões anteriores: o script inclui uma constante `RECEIVER_TARGET` comentada para informar o ID de um Receptor HTTP criado no Holyrics.

### 5.4. Precedência de Estado: Blackout e Conciliação Polling vs. Webhook *(definições do agente)*
Centralizado em `server/state-manager.js`:
1. **Blackout (`Limpar Tela`) é uma trava (*latched toggle*):**
   - Ao clicar em **Limpar Tela**, `blackout: true` trava `/stage` oculto (`visible: false`) até o operador clicar novamente para liberar — evitando que uma troca acidental de slide no Holyrics faça a letra reaparecer durante uma oração ou ministração.
   - Enquanto `blackout: true`, o servidor continua recebendo e atualizando o `pendingSlide` vindo do Holyrics (mostrando no `/control` qual slide está pronto em espera); ao desativar o Blackout, o slide atual entra suavemente.
2. **Conciliação Polling vs. Webhook (zero animação duplicada):**
   - Cada slide recebe uma assinatura normalizada (`normalizedText + visible + itemType`).
   - Quando um evento chega via **Webhook**, ele é aplicado imediatamente e abre uma janela de supressão de **`1500ms`** contra respostas de polling com texto diferente (evitando que uma resposta atrasada de polling "volte" para o slide anterior).
   - **Exceção de segurança:** se o polling detectar `visible: false` (apresentação encerrada ou F8/F9/F10), ele limpa a tela imediatamente mesmo dentro da janela de `1500ms` (garantindo que nunca fique letra presa na tela se algum gatilho de fechamento não disparar).
   - Se o Webhook enviou um `preset` explícito, esse preset permanece ativo enquanto o texto normalizado do slide não mudar.
3. **Modo Simulador:**
   - Enquanto o Modo Simulador estiver ativo no `/control`, atualizações do poller do Holyrics são ignoradas na saída ao vivo (o status de conexão continua sendo exibido normalmente) até o operador desativar o Simulador.

---

## 6. Parser de Letras, Motor Visual e Presets Cinéticos

### 6.1. Estratégia de Quebra de Linhas para Bancos de Músicas Não Editados *(definição do agente)*
Músicas já cadastradas no Holyrics muitas vezes têm 1 linha longa contínua em vez de 2–3 linhas curtas como no `exemplo1.mp4`. O `slide-parser.js` resolve isso sem exigir edição prévia das músicas:
1. Remove tags HTML/estilo residuais do Holyrics (ex.: `<b>`, `<i>`, `<color=...>`, `\r`).
2. Extrai tags opcionais de preset no início do slide (`[brush]`, `[tech]`, `[minimal]`, `[ribbon]`, `[mixed]`, `[contrast]`, `[clean]`).
3. Remove linhas isoladas de rótulo estrutural entre colchetes (ex.: `[Refrão]`, `[Coro]`, `[Verso 1]`, `[Ponte]`, `[Pré-Refrão]`), aproveitando rótulos de refrão/coro como dica de impacto para o `style-engine.js`, mas preservando texto cantado e marcações como `(2x)`.
4. **Preservação + Auto-reflow inteligente:**
   - Se o slide já possui **2 ou mais linhas** (`\n`), preserva as quebras originais do Holyrics.
   - Se o slide possui **apenas 1 linha longa** (> 22 caracteres e ≥ 4 palavras), divide automaticamente em **2 ou 3 linhas balanceadas** em limites de palavras, evitando deixar preposições/artigos curtos isolados no fim da linha (`e`, `a`, `o`, `de`, `do`, `da`, `em`, `no`, `na`, `com`, `que`).
5. Reconhece destaque inline opcional `**palavra**` para aplicar cor de acento sem quebrar a animação.

### 6.2. Tipografia Offline com Suporte Completo a PT-BR
Todas as fontes serão baixadas e hospedadas localmente em `public/fonts/` (`.woff2`) com verificação automatizada/visual dos acentos PT-BR (`ÁÀÂÃÉÊÍÓÔÕÚÇ`):
- **Brush / Expressiva Urbana:** fonte pincel/manuscrita de alto impacto (ex.: `Caveat Brush` / `Rubik Marker Hatch` / `Kaushan Script` — escolhida pela proximidade ao traço forte do `exemplo1.mp4` com cobertura 100% Latin-Extended).
- **Geométrica Larga / Tech Display:** `Unbounded` (700/900) ou `Syne` (800).
- **Clean Wide-Tracked Sans:** `Montserrat` (600/700/800).
- **Display Pesada:** `Anton` ou `Oswald` (700).

### 6.3. Os 6 Presets Cinéticos (+ 1 Preset Limpo)
1. **`brush-impact`** *(Ref: "VAMOS / AO SEU / ENCONTRO")*: Fonte brush caixa alta; linha focal central ~1.8x maior e inclinada (`-4deg`), linhas de apoio menores; entrada com *zoom punch* + *motion blur* e leve flutuação contínua.
2. **`tech-eclipse`** *(Ref: "QUANDO A / MEIA-NOITE / CHEGAR")*: Fonte geométrica larga caixa alta; linha principal ampliada; entrada com breve *RGB chromatic split* (ciano/vermelho convergindo em 350ms) + *scale settle*.
3. **`wide-minimal`** *(Ref: "É NECESSÁRIO / ESTAR" / "SERÁ QUE / ENCONTRARÁ")*: `Montserrat` Bold caixa alta com espaçamento largo (`0.26em`–`0.38em`); animação de expansão/contração de *letter-spacing* + *blur-to-sharp fade*.
4. **`ribbon-red`** *(Ref: "COM A CHAMA" / "ACESA")*: Faixa SVG de pincel com bordas rasgadas na cor de destaque (padrão `#E5192D`), inclinada (`-3deg`), atrás de fonte brush branca; faixa rasga lateralmente + texto entra em *stamp punch*.
5. **`mixed-editorial`** *(Ref: "O FILHO / DO HOMEM / VIRÁ")*: Mistura de fontes no mesmo slide — topo e base em brush expressiva, linha central em geométrica pesada de alto contraste; entrada escalonada (*stagger* de `90ms`) com *slide-up* e *blur*.
6. **`ribbon-contrast`** *(Ref: "FÉ NA TERRA?")*: Faixa escura rasgada (`#111216`) com texto brush na cor de destaque + leve aberração cromática e traços/rabiscos SVG sutis nos cantos; entrada em *punch-in* rápido.
7. **`clean-editorial`** *(para avisos/textos longos ou override `[clean]`)*: Tipografia moderna limpa, centralizada, sem inclinação ou glitch, priorizando leitura rápida.

### 6.4. Seleção Automática de Presets (`style-engine.js`)
No modo `auto` (padrão), seleciona presets de forma determinística evitando repetir o mesmo preset em slides seguidos:
- **Slide de refrão/coro** (via `slide_description` do Holyrics ou rótulo `[Refrão]`/`[Coro]`) com 1–2 linhas curtas → prioriza alto impacto (`ribbon-red`, `ribbon-contrast`, `brush-impact`).
- **1 linha curta** (≤ 22 caracteres) → alterna entre `ribbon-red` e `ribbon-contrast`.
- **3 linhas** → alterna entre `mixed-editorial`, `brush-impact` e `tech-eclipse`.
- **2 linhas** → alterna entre `tech-eclipse`, `wide-minimal`, `brush-impact` e `ribbon-red`.
- **4+ linhas (slides densos)** → auto-fit de fonte garante área segura (margem mínima de 6%) e prioriza `wide-minimal`, `tech-eclipse` e `mixed-editorial`.

### 6.5. Modos de Fundo no `/stage`
Selecionáveis no `/control` ou fixados via query string (ex.: `/stage?bg=transparent` mantém o OBS transparente mesmo enquanto o telão presencial usa `eclipse-dark`):
- **`transparent`**: Fundo 100% alfa transparente (OBS/vMix *Browser Source*).
- **`eclipse-dark`**: Fundo escuro atmosférico animado inspirado no eclipse do `exemplo1.mp4` (halo luminoso, granulação fina, partículas lentas e traços sutis).
- **`paper-light`**: Textura clara estilo papel/grunge com texto escuro e rabiscos sutis azul/preto (como o início do `exemplo1.mp4`), adaptando automaticamente o contraste de todos os presets.
- **`custom-media`**: Reproduz em loop silencioso qualquer vídeo (`.mp4`/`.webm`) ou imagem (`.jpg`/`.png`/`.webp`) colocada em `public/backgrounds/`, com camada ajustável de escurecimento (*scrim*).

---

## 7. Painel de Controle (`/control`) e Rotas HTTP

### Rotas da API Local
- `GET /stage` — Tela de projeção (suporta `?bg=...&preset=...&safe=1`).
- `GET /control` — Painel do operador em PT-BR.
- `GET /api/state` — Estado completo (slide atual, slide em espera se blackout ativo, configurações com token redigido, status Holyrics, URLs local/LAN, fundos disponíveis).
- `GET /api/events` — Stream SSE (`state`, `slide`, `config`, `status`).
- `POST /api/config` — Atualiza e persiste configurações em `config.json`.
- `POST /api/blackout` — Liga/desliga a trava de Blackout (`{ enabled: boolean }`).
- `POST /api/holyrics/test` — Testa conectividade e permissão de `GetCurrentPresentation` contra o Holyrics API Server e retorna diagnóstico claro em PT-BR.
- `POST /api/webhook/slide` — Recebe push instantâneo do Gatilho do Holyrics ou integrações externas.
- `POST /api/simulator/mode` & `POST /api/simulator/slide` — Liga/desliga modo simulador e envia slides de teste.
- `GET /api/backgrounds` — Lista mídias locais de `public/backgrounds/`.

---

## 8. O que Fica a Critério do Implementador
- Seleção final das fontes open-source exatas a empacotar em `public/fonts/`, desde que atendam aos 4 papéis tipográficos e passem em teste de cobertura PT-BR (`ÁÀÂÃÉÊÍÓÔÕÚÇ`).
- Curvas de bezier exatas, *keyframes* CSS/WAAPI, paths SVG das faixas rasgadas e partículas do fundo `eclipse-dark`.
- Algoritmo exato de auto-fit de fonte para slides longos (garantindo que nunca vaze da margem segura de 6%).
- Organização detalhada das suítes de teste com `node:test`.
