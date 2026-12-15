# Holyrics Kinetic Lyrics

Módulo/plugin local integrado ao **Holyrics** para projetar letras de músicas com **tipografia cinética moderna a 60fps** — com mistura de fontes, hierarquia dinâmica por linha, faixas rasgadas de impacto, efeito *glitch* sutil e transições fluidas, funcionando tanto no **telão/projetor presencial** quanto na **transmissão ao vivo (OBS Studio / vMix)**.

---

## Principais Recursos

- **6 Presets Cinéticos + 1 Preset Limpo** (com alternância automática inteligente entre slides):
  - **Brush Impacto** — fonte *brush* urbana expressiva com linha central gigante inclinada e *zoom punch* com *motion blur*.
  - **Tech Eclipse** — fonte geométrica larga (`Unbounded`) com breve aberração cromática RGB na entrada.
  - **Minimalista Espaçado** — `Montserrat` caixa alta com *letter-spacing* animado.
  - **Faixa Vermelha Rasgada** — faixa SVG com borda rasgada na cor de destaque atrás de tipografia *brush* branca.
  - **Editorial Misto** — combina fonte *brush* nas linhas de apoio com fonte geométrica pesada na linha principal.
  - **Faixa Contraste Escura** — faixa escura rasgada com texto na cor de destaque e traços animados nos cantos.
  - **Editorial Limpo** — leitura limpa para avisos/textos longos ou override `[clean]`.
- **Predefinições de Estilos de Música (Adoração, Animada, Calma, Lyric Play, Editorial Claro + Personalizadas):**
  - Crie e edite perfis definindo conjuntos de **vídeos em loop**, **layouts cinéticos**, **estilos de letra** e **transições** para o sistema variar automaticamente a cada slide e trocar o vídeo de fundo conforme a música avança.
  - **Vínculo automático por música:** vincule músicas específicas do Holyrics (ex.: *"Poderoso Deus"* → *Adoração Profunda*) para o visual mudar sozinho no instante em que a música for aberta.
- **5 Fundos em Movimento (Vídeos em Loop Perfeito já embutidos):**
  - **Eclipse Solar & Chamas** (`eclipse-fogo.mp4`), **Aurora Adoração** (`aurora-adoracao.mp4`), **Partículas de Glória** (`particulas-ouro.mp4`), **Ondas Cinéticas Neon** (`ondas-neon.mp4`) e **Papel Grunge Claro** (`papel-grunge-loop.mp4`, com adaptação automática para texto escuro!).
  - Troca entre vídeos com **crossfade suave** sem piscar, além de suporte ilimitado para seus próprios vídeos `.mp4`/`.webm` ou imagens na pasta `public/backgrounds/`.
- **7 Opções de Transição entre Slides:** *Padrão do Preset*, *Fade + Blur Óptico*, *Zoom Impacto*, *Deslizar p/ Cima*, *Deslizar Lateral*, *Corte Glitch RGB* e *Rotação 3D Suave*.
- **8 Estilos de Letras + Caixa + Acabamento/Contorno:** *Automático do Preset*, *Brush Urbano* (`Caveat Brush`), *Geométrica Larga* (`Unbounded`), *Editorial Serifado* (`Playfair Display Italic`), *Impacto Condensado* (`Bebas Neue`), *Minimalista Clean* (`Montserrat`), *Contorno Neon* e *Gradiente Chama* — combináveis com **Caixa** (`MAIÚSCULAS`, `Normal`, `Iniciais`) e **Acabamento** (`Sombra Profunda`, `Contorno Forte`, `Brilho Neon`, `Limpo`).
- **100% Offline com Acentuação PT-BR Completa:** todas as 6 famílias de fontes já vêm empacotadas em `public/fonts/` nos subconjuntos `latin` e `latin-ext` (`Á À Â Ã É Ê Í Ó Ô Õ Ú Ç`).
- **Zero dependências externas:** roda direto com Node.js v20+ sem precisar de `npm install`.
- **Integração Dupla com o Holyrics:**
  1. **API Server (automático):** conecta em `GetCurrentPresentation` (com `include_slides: true`), reconhece `F8/F9/F10/final_slide` e usa `slide_description` (ex.: *"Refrão"*) para elevar o impacto visual.
  2. **Script de Gatilho JSLib (opcional — latência zero):** envia cada troca de slide instantaneamente via webhook.
- **Auto-reflow inteligente:** se uma música antiga do Holyrics tiver 1 linha muito longa, o motor quebra automaticamente em 2–3 linhas balanceadas sem exigir edição manual das músicas.
- **Modo Simulador embutido:** já vem com uma sequência de demonstração pronta para testar todos os estilos no `/control` mesmo sem abrir o Holyrics.

---

## Como Iniciar (1 Clique no Windows)

1. Certifique-se de ter o **Node.js v20+** instalado.
2. **Modo Transparente (Recomendado para o culto):** dê duplo clique em **`Abrir Holyrics + Kinetic.bat`** — ele sobe o servidor Kinetic **em segundo plano (sem janela preta)** e já abre o **Holyrics** automaticamente! *(Para encerrar depois do culto, use **`Encerrar Kinetic (Segundo Plano).bat`**.)*
3. **Modo Estúdio (com painel aberto):** dê duplo clique em **`iniciar.bat`** (ou rode `npm start` no terminal) para abrir o **Painel do Operador** em `http://localhost:3456/control`.
4. A **Tela de Projeção** estará disponível em:
   - **Telão / Projetor (tela cheia):** `http://localhost:3456/stage` *(pressione `F` ou dê duplo clique para Tela Cheia — ou adicione como item de **URL** no Holyrics com "Exibir na tela (Projeção)")*
   - **OBS Studio / vMix (fundo transparente):** `http://localhost:3456/stage?bg=transparent`

> **Dica:** Você pode deixar o telão aberto em `/stage` (com fundo *Eclipse Escuro* ou *Mídia Local*) e o OBS conectado em `/stage?bg=transparent` **ao mesmo tempo**!

---

## Passo a Passo: Integrar com o Holyrics (Em 2 Passos — Plugin Holyrics)

A integração funciona diretamente pela saída HTML oficial do **Plugin Holyrics**, sem precisar de Token da API nem scripts manuais:

1. No **Holyrics**, abra o menu **Ferramentas → Plugin Holyrics** e clique em **Iniciar**.
2. Copie a **URL da saída HTML** (exemplo: `http://192.168.1.6:80/view/text`).
3. No painel `http://localhost:3456/control`, abra **Integração Holyrics**, cole a URL no campo e clique em **Salvar e Conectar** (ou **Testar Conexão**).
4. **Pronto!** Todas as projeções feitas no Holyrics (**letras de músicas, versículos bíblicos, imagens, textos, avisos, áudio e vídeo**) passam a ser exibidas automaticamente no `/stage` com os estilos cinéticos configurados.

---

## Usando no OBS Studio / vMix (Mesmo PC ou Outro PC na Rede)

1. No OBS, adicione uma nova fonte do tipo **Navegador (Browser Source)**.
2. No painel `/control`, clique em **Copiar URL OBS (Local)** (se o OBS estiver no mesmo PC) ou **Copiar URL OBS (Rede)** (se o OBS estiver em outro PC na rede da igreja).
3. Cole a URL no OBS (`http://SEU-IP:3456/stage?bg=transparent`), defina **Largura `1920`**, **Altura `1080`** e deixe o CSS customizado em branco.

### Firewall do Windows (se acessar de outro PC ou tablet na rede)
Se o OBS em outro computador ou um tablet no `/control` não conseguir abrir a porta `3456`, execute este comando no PowerShell como Administrador:

```powershell
New-NetFirewallRule -DisplayName "Holyrics Kinetic Lyrics" -Direction Inbound -Protocol TCP -LocalPort 3456 -Action Allow
```

---

## Tags Opcionais nas Letras (Uso Facultativo)

Você **não precisa** editar nenhuma música para o plugin funcionar. Mas, se quiser coreografar um slide específico dentro do Holyrics, pode usar:

- **Forçar preset naquele slide** (na primeira linha do slide — a tag não aparece na tela):
  - `[brush]`, `[tech]`, `[minimal]`, `[ribbon]`, `[mixed]`, `[contrast]`, `[clean]`
- **Destacar palavras na cor de acento:**
  - Envolva o trecho com dois asteriscos, ex.: `VAMOS **AO SEU** ENCONTRO`

---

## Fundos em Vídeo ou Imagem Local

Coloque qualquer arquivo `.mp4`, `.webm`, `.jpg`, `.png` ou `.webp` na pasta:
`public/backgrounds/`

Depois, no painel `/control`, selecione o fundo **Mídia Local**, escolha o arquivo na lista e ajuste o escurecimento (*scrim*) para garantir contraste perfeito da letra.

---

## Testes Automatizados

Para rodar toda a suíte de testes unitários e de integração:

```bash
npm test
```
