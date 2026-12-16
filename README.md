<div align="center">

# Holyrics Kinetic Lyrics

**Motor local de tipografia cinética a 60fps integrado ao Holyrics para telão presencial, transmissão ao vivo (OBS Studio / vMix) e retorno de palco.**

![Node.js >= 20](https://img.shields.io/badge/Node.js-%3E%3D20.0.0-339933?logo=node.js&logoColor=white)
![Zero Dependências](https://img.shields.io/badge/Depend%C3%AAncias-Zero%20(npm%20install%20opcional)-0ea5e9)
![100% Offline](https://img.shields.io/badge/Offline-100%25%20Fontes%20PT--BR-6366f1)
![OBS & vMix](https://img.shields.io/badge/Broadcast-OBS%20%2F%20vMix%20%2F%20Chroma-e53935)
![Mobile Ready](https://img.shields.io/badge/Mobile-Painel%20%26%20Retorno%20Responsivos-22c55e)

[Recursos](#-principais-recursos) •
[Início Rápido](#-in%C3%ADcio-r%C3%A1pido) •
[Telas e URLs](#-telas-e-urls-dispon%C3%ADveis) •
[Integração Holyrics](#-integra%C3%A7%C3%A3o-com-o-holyrics) •
[OBS & vMix](#-usando-no-obs-studio--vmix) •
[Retorno de Palco](#-retorno-de-palco) •
[Atalhos e API](#-atalhos-e-automa%C3%A7%C3%A3o-stream-deck--companion) •
[Arquitetura](#-arquitetura-do-projeto) •
[Testes](#-testes-automatizados)

</div>

---

## Sobre o Projeto

O **Holyrics Kinetic Lyrics** é um servidor local leve em **Node.js (ESM, zero dependências externas)** que recebe em tempo real as projeções do **Holyrics** (músicas, versículos bíblicos, imagens, textos e avisos) e as transforma em projeções com **tipografia cinética moderna a 60fps**.

Ele foi projetado para o ambiente real de culto: roda **100% offline** com 11 famílias de fontes PT-BR empacotadas localmente, sincroniza simultaneamente **Telão Principal**, **OBS Studio / vMix (Transparente ou Lower-Third)**, **Retorno de Palco** e **Controle Remoto no celular/tablet** via *Server-Sent Events (SSE)*.

---

## ✨ Principais Recursos

### Tipografia Cinética & Identidade Visual
- **20 Layouts / Presets** (18 cinéticos + *Editorial Limpo* + *Automático Inteligente*), incluindo *Brush Impacto*, *Tech Eclipse*, *Faixa Vermelha Rasgada*, *Editorial Misto*, *Pôster Gigante*, *Adoração Clássica*, *Moldura Neon*, *Marca-Texto*, *Cinema Widescreen*, *Duotone Editorial*, *Vidro Translúcido*, *Esmeralda Editorial*, *Foco Adoração*, *Órbita Dourada* e *Holofote de Glória*.
- **20 Estilos de Letra** + **12 Transições** (*Fade + Blur Óptico*, *Zoom Impacto*, *Deslizar*, *Glitch RGB*, *Rotação 3D*, *Revelação por Palavra*, *Deriva Editorial*, *Abertura em Cortina*, *Varredura de Íris*, etc.) + **6 Acabamentos** (*Sombra Profunda*, *Contorno Forte*, *Brilho Neon*, *Halo Suave*, *Brilho Dourado*, *Limpo*).
- **7 Temas Prontos + Editor Visual Ao Vivo:** *Adoração Profunda*, *Louvor Animado & Jovem*, *Calma & Ministração*, *Impacto / Lyric Play*, *Editorial Claro Moderno*, *Esmeralda Editorial* e *Órbita de Glória*, além de criação, duplicação e **vínculo automático por música**.
- **8 Modos de Fundo + Loops Embutidos:** vídeos em loop com crossfade suave, upload drag-and-drop de `.mp4`/`.webm`/imagens pelo painel, adaptação automática de contraste para fundos claros e suporte a **Fundo Transparente (Alpha)** e **Chroma Key (Verde / Magenta)**.
- **Auto-reflow & Bíblia:** quebra automática de linhas longas sem editar músicas antigas e layout dedicado para versículos bíblicos com referência e tradução.

### Broadcast & Operação Ao Vivo
- **Controles de Emergência (`F8 / F9 / F10`):**
  - **Blackout Real (`F8` / `B`):** apaga a tela para `#000000` e pausa vídeos de fundo.
  - **Standby com Logo & Contagem Pré-Culto (`F9`):** exibe a logo da igreja e contagem regressiva personalizável antes do início do culto.
  - **Limpar Apenas Letras (`F10` / `H`):** oculta o texto mantendo o vídeo/fundo em movimento.
- **Saídas Simultâneas:** projete no telão (`/stage`), envie letras transparentes ou *Lower-Third* para o OBS (`/stage?bg=transparent&layout=lower-third`) e exiba o retorno no palco (`/retorno`) ao mesmo tempo.
- **Repertório (Setlist) & Avisos com QR Code:** organize a ordem do culto com temas pré-vinculados e dispare avisos ou **QR Codes gerados 100% offline** diretamente no telão.
- **Produtividade & Segurança:** painel responsivo para **celular/tablet** (com QR Code de acesso rápido na rede Wi-Fi), proteção opcional por **PIN na rede LAN**, **Desfazer/Refazer** (`Ctrl+Z`/`Ctrl+Y`), **Paleta de Comandos** (`Ctrl+K`), **Modo Performance 60fps** para GPUs integradas e **Backup/Importação em JSON**.

---

## 🚀 Início Rápido

### Pré-requisitos
- **[Node.js](https://nodejs.org/) v20.0.0 ou superior**
- **Holyrics** instalado no mesmo PC ou na mesma rede local
- Nenhuma instalação de pacotes (`npm install`) é necessária

### Clonar e Iniciar

```bash
git clone https://github.com/SEU-USUARIO/SEU-REPOSITORIO.git
cd SEU-REPOSITORIO
npm start
```

> **Windows (1 clique):** dê duplo clique em `iniciar.bat` para iniciar o servidor e abrir o painel automaticamente. Para encerrar instâncias em segundo plano, utilize `Encerrar Kinetic (Segundo Plano).bat`.

Por padrão, o servidor sobe na porta **`3456`**. Para usar outra porta temporariamente:

```bash
# Linux / macOS
PORT=3457 npm start

# Windows PowerShell
$env:PORT='3457'; npm start
```

---

## 🖥️ Telas e URLs Disponíveis

| Rota | Finalidade | Dica de Uso |
| :--- | :--- | :--- |
| `/control` | **Painel do Operador** | Funciona no PC, tablet ou celular na rede local |
| `/stage` | **Telão Principal** | Pressione `F` ou dê duplo clique para Tela Cheia |
| `/stage?bg=transparent` | **OBS Studio / vMix (Alpha)** | Fundo transparente com sombra otimizada para vídeo |
| `/stage?bg=transparent&layout=lower-third` | **OBS Lower-Third (Rodapé)** | Letras compactas no terço inferior da transmissão |
| `/stage?bg=chroma-green` | **Chroma Key Verde (`#00B140`)** | Para mesas de corte HDMI / ATEM *(ou `chroma-magenta`)* |
| `/retorno` | **Retorno de Palco** | Fundo preto (`#000`) com letra branca (`#FFF`), avisos e cronômetro opcionais |
| `/docs` | **Documentação Interativa** | Guia completo offline acessível também dentro do painel |

---

## 🔌 Integração com o Holyrics

### Método Recomendado — Plugin Holyrics (2 passos)
Não requer Token de API nem scripts manuais:

1. No **Holyrics**, acesse **Ferramentas → Plugin Holyrics** e clique em **Iniciar**.
2. Copie a **URL da saída HTML** exibida pelo plugin (exemplo: `http://192.168.1.6:80/view/text`).
3. Abra `http://localhost:3456/control`, vá em **Integração Holyrics**, cole a URL e clique em **Salvar e Conectar**.

Pronto! Músicas, versículos bíblicos, imagens, textos e avisos passam a ser sincronizados automaticamente.

### Integração Avançada (Opcional — JSLib / API)
Na pasta `holyrics-scripts/` há scripts compatíveis com a engine Nashorn (ECMA 5.1) do Holyrics para automação via gatilho de slide (`holyrics-kinetic-trigger.js`), inicialização automática (`holyrics-kinetic-startup.js`) e controle rápido dentro do Holyrics (`holyrics-kinetic-control.js`).

---

## 🎥 Usando no OBS Studio / vMix

1. No OBS, adicione uma fonte **Navegador (Browser Source)**.
2. Copie a URL diretamente no menu **Telas & OBS ▾** do `/control`:
   - Mesmo PC: `http://localhost:3456/stage?bg=transparent`
   - Outro PC na rede: `http://<IP-DO-PC>:3456/stage?bg=transparent`
   - Rodapé (*Lower-Third*): adicione `&layout=lower-third`
3. Configure **Largura: `1920`**, **Altura: `1080`** e deixe o CSS customizado em branco.

### Liberação no Firewall do Windows (Rede Local)
Se o OBS em outro computador ou o celular/tablet não conseguir acessar a porta `3456`, execute no PowerShell como **Administrador**:

```powershell
New-NetFirewallRule -DisplayName "Holyrics Kinetic Lyrics" -Direction Inbound -Protocol TCP -LocalPort 3456 -Action Allow
```

---

## 🎤 Retorno de Palco

A rota `/retorno` foi desenhada para máxima legibilidade a distância em TVs, monitores de palco, tablets ou celulares:

- **Alto contraste puro:** fundo `#000000` com letra `#FFFFFF` centralizada e ajuste automático de tamanho (`auto-fit`) sem quebrar palavras no meio.
- **Avisos e Cronômetro opcionais:** no painel (`/control` → **Ao Vivo → Retorno de Palco**), o operador ativa ou oculta em tempo real:
  - **Apresentar avisos** (recados privados da mesa para cantores/pregador — nunca aparecem no telão ou OBS).
  - **Apresentar cronômetro** (contagem regressiva de sermão/louvor com pulso ao zerar).
- **Sobrescrita por URL (opcional):** se quiser duas telas de retorno com regras diferentes, use parâmetros como `/retorno?alerts=0&timer=0`.

---

## 🏷️ Tags Opcionais nas Letras e Mídias Locais

Nenhuma música precisa ser editada para funcionar. Opcionalmente, você pode coreografar um slide específico no Holyrics:

- **Destacar palavras na cor de acento:** envolva o trecho com dois asteriscos, ex.: `VAMOS **AO SEU** ENCONTRO`
- **Forçar preset na primeira linha do slide** *(a tag é ocultada automaticamente na projeção)*:

| Tag | Preset Aplicado | Tag | Preset Aplicado |
| :--- | :--- | :--- | :--- |
| `[brush]` | Brush Impacto | `[clean]` | Editorial Limpo |
| `[tech]` | Tech Eclipse | `[emerald]` | Esmeralda Editorial |
| `[minimal]` | Minimalista Espaçado | `[focus]` | Foco Adoração |
| `[ribbon]` | Faixa Vermelha Rasgada | `[orbit]` | Órbita Dourada |
| `[mixed]` | Editorial Misto | `[spotlight]` | Holofote de Glória |
| `[contrast]` | Faixa Contraste Escura | | |

**Vídeos e imagens próprios:** arraste e solte arquivos `.mp4`, `.webm`, `.jpg`, `.png` ou `.webp` na aba **Fundos e Vídeos** do `/control` ou copie diretamente para `public/backgrounds/`.

---

## ⌨️ Atalhos e Automação (Stream Deck / Companion)

### Atalhos no Painel (`/control`) e Telas (`/stage`, `/retorno`)

| Atalho | Ação |
| :--- | :--- |
| `B` | Alternar **Blackout Real (`F8`)** |
| `H` | Alternar **Limpar Apenas Letras (`F10`)** |
| `R` | Reproduzir novamente a transição do slide atual |
| `Ctrl + K` | Abrir **Paleta de Comandos** (troca rápida de temas e modos) |
| `Ctrl + Z` / `Ctrl + Y` | Desfazer / Refazer ajuste visual no Inspetor |
| `←` / `→` | Navegar slides no **Modo Simulador** |
| `F` ou duplo clique | Alternar **Tela Cheia** em `/stage` e `/retorno` |

### Endpoints HTTP Rápidos (Bitfocus Companion / Elgato Stream Deck)

```http
POST /api/quick/blackout      # Alterna Blackout Real (F8)
POST /api/quick/standby       # Alterna Standby / Logo (F9)
POST /api/quick/clear-text    # Alterna Limpar Letras (F10)
POST /api/quick/theme/:id     # Ativa um Tema pelo ID (ex.: adoracao, animada, orbita-gloria)
```

---

## 🏗️ Arquitetura do Projeto

```mermaid
flowchart LR
  H["Holyrics (Plugin HTML / API / JSLib)"] -->|Polling / Webhook| S["Servidor Node.js (server/index.js)"]
  C["Painel /control (Desktop e Mobile)"] <-->|REST + SSE| S
  S -->|SSE Tempo Real| ST["Telão /stage (60fps Cinético)"]
  S -->|SSE Tempo Real| OBS["OBS / vMix (Alpha / Lower-Third)"]
  S -->|SSE Tempo Real| RET["Retorno /retorno (Preto e Branco)"]
```

```text
├── server/                 # Servidor HTTP/SSE, parser de slides, motores de estilo/perfil e config-store
├── public/
│   ├── shared/             # Catálogo único (presets, temas, fontes, fundos) e gerador QR SVG offline
│   ├── control/            # Painel do operador responsivo (Desktop + Mobile)
│   ├── stage/              # Tela de projeção 60fps (Telão, OBS Transparente, Lower-Third, Chroma)
│   ├── retorno/            # Retorno de Palco minimalista (preto/branco + avisos/cronômetro)
│   ├── docs/               # Documentação interativa embutida (/docs)
│   ├── fonts/              # 11 famílias de fontes WOFF2 (latin + latin-ext) 100% offline
│   └── backgrounds/        # Vídeos em loop embutidos e mídias do usuário
├── holyrics-scripts/       # Scripts opcionais JSLib (ECMA 5.1) para Holyrics
├── launcher/               # Script PowerShell de inicialização, PID e rotação de logs (Windows)
├── tests/                  # Suíte de testes automatizados com node:test
├── iniciar.bat             # Inicializador 1 clique para Windows
└── package.json            # Manifesto ESM (zero dependências externas)
```

---

## 🧪 Testes Automatizados

O projeto utiliza o test runner nativo do Node.js (`node:test`), cobrindo motor de estilos, perfis, parser de slides, cliente Holyrics, segurança LAN, retorno de palco, assets e endpoints HTTP:

```bash
npm test
```

---

## 🤝 Contribuindo

Contribuições são muito bem-vindas!

1. Faça um *fork* do repositório.
2. Crie uma branch para sua melhoria (`git checkout -b feat/minha-melhoria`).
3. Mantenha o projeto com **zero dependências externas** e **100% compatível com uso offline**.
4. Execute `npm test` para validar as alterações.
5. Abra um *Pull Request* descrevendo o que foi alterado.
