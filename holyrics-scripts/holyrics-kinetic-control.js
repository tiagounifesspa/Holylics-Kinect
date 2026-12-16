function scriptAction(obj) {
  // =========================================================================
  // Holyrics Kinetic Studio — Botão "Controlar Kinetic" (Menu Ao Vivo)
  // =========================================================================
  // Permite trocar Cenas/Perfis, ativar/desativar Blackout e mudar Fundos
  // diretamente de dentro do Holyrics, sem alternar de janela!
  //
  // Como criar o botão no Holyrics (apenas na 1ª vez):
  // 1. Garanta que 127.0.0.1:3456 (ou o IP do servidor) esteja liberado em:
  //    Arquivo > Configurações > Avançado > JavaScript > Configurações > Requisições permitidas
  // 2. Crie um botão em Barra de Favoritos > + Novo > Script chamado "Controlar Kinetic",
  //    cole este código e salve.
  // =========================================================================
  var SERVER_BASE = 'http://127.0.0.1:3456';

  function parseJsonSafe(raw) {
    if (!raw) return null;
    if (typeof raw === 'string') {
      try {
        return JSON.parse(raw);
      } catch (e) {
        return null;
      }
    }
    if (typeof raw === 'object') {
      if (raw.config || raw.blackout !== undefined || raw.ok !== undefined) {
        return raw;
      }
      if (typeof raw.data === 'string') return parseJsonSafe(raw.data);
      if (raw.data && typeof raw.data === 'object') return raw.data;
      if (typeof raw.body === 'string') return parseJsonSafe(raw.body);
      if (raw.body && typeof raw.body === 'object') return raw.body;
      if (typeof raw.response === 'string') return parseJsonSafe(raw.response);
      if (raw.response && typeof raw.response === 'object') return raw.response;
      return raw;
    }
    return null;
  }

  function requestJson(path, method, payload) {
    var targetUrl = SERVER_BASE + path;
    var opts = {
      type: method || 'GET',
      headers: {
        'Content-Type': 'application/json'
      }
    };
    if (payload !== undefined && payload !== null) {
      opts.data = payload;
    }
    try {
      if (typeof h.apiRequest === 'function') {
        var res = h.apiRequest(targetUrl, opts);
        return { ok: true, data: parseJsonSafe(res), raw: res, error: null };
      }
      return { ok: false, data: null, raw: null, error: 'h.apiRequest indisponível nesta versão do Holyrics' };
    } catch (e) {
      return { ok: false, data: null, raw: null, error: String(e) };
    }
  }

  function postAction(path, payload, successMsg) {
    var opts = {
      type: 'POST',
      headers: {
        'Content-Type': 'application/json'
      },
      data: payload || {}
    };
    try {
      if (typeof h.apiRequestAsync === 'function') {
        h.apiRequestAsync(SERVER_BASE + path, opts, function (res, err) {
          if (err) {
            h.log('[KineticLyrics Controle] Erro ao executar ação: ' + err);
          } else {
            h.log('[KineticLyrics Controle] ' + successMsg);
          }
        });
        return 'OK - ' + successMsg;
      }
      if (typeof h.apiRequest === 'function') {
        h.apiRequest(SERVER_BASE + path, opts);
        h.log('[KineticLyrics Controle] ' + successMsg);
        return 'OK - ' + successMsg;
      }
    } catch (e) {
      h.log('[KineticLyrics Controle] Falha na requisição: ' + e);
      return 'Erro: ' + e;
    }
    return 'Erro: API HTTP indisponível';
  }

  var stateRes = requestJson('/api/state', 'GET', null);
  if (!stateRes.ok || !stateRes.data) {
    var errText = String(stateRes.error || 'sem resposta');
    if (errText.indexOf('not allowed') !== -1) {
      h.log(
        '[KineticLyrics Controle] Endereço bloqueado! Adicione "' + SERVER_BASE +
        '" em Arquivo > Configurações > Avançado > JavaScript > Configurações > Requisições permitidas.'
      );
      return 'Endereço bloqueado nas permissões de JavaScript do Holyrics.';
    }
    h.log(
      '[KineticLyrics Controle] Servidor Kinetic não encontrado em ' + SERVER_BASE +
      '. Inicie pelo atalho "Abrir Holyrics + Kinetic.bat" ou "iniciar.bat".'
    );
    return 'Servidor Kinetic offline em ' + SERVER_BASE;
  }

  var state = stateRes.data;
  var cfg = state.config || {};
  var display = cfg.display || {};
  var profiles = cfg.profiles || [];
  var activeProfileId = cfg.activeProfileId || '';
  var isBlackout = Boolean(state.blackout);
  var projMode = state.projectionMode || (isBlackout ? 'blackout' : 'live');
  var hasOverrides = Boolean(state.hasLiveOverrides) || (state.liveOverrides && Object.keys(state.liveOverrides).length > 0);

  var options = [];

  // 1. Modos de Projeção (F8 Blackout / F9 Logo / F10 Limpar Letra)
  options.push({
    label: isBlackout
      ? '▶ LIBERAR TELA (Voltar ao Culto Ao Vivo)'
      : '■ BLACKOUT REAL (F8 — Apagar Tela e Pausar Vídeo)',
    action: 'blackout',
    enabled: !isBlackout
  });

  options.push({
    label: (projMode === 'clear-text' ? '★ ' : '○ ') + 'Limpar Apenas Letra (F10 — Mantém Fundo)',
    action: 'projection-mode',
    mode: projMode === 'clear-text' ? 'live' : 'clear-text'
  });

  options.push({
    label: (projMode === 'standby-logo' ? '★ ' : '○ ') + 'Standby / Logo & Countdown (F9)',
    action: 'projection-mode',
    mode: projMode === 'standby-logo' ? 'live' : 'standby-logo'
  });

  // 2. Cenas / Perfis configurados no estúdio
  var i;
  for (i = 0; i < profiles.length; i++) {
    var prof = profiles[i];
    if (!prof || !prof.id) continue;
    var isCurrent = String(prof.id) === String(activeProfileId);
    options.push({
      label: (isCurrent ? '★ Cena Atual: ' : '✦ Cena: ') + (prof.name || prof.id),
      action: 'profile',
      profileId: prof.id,
      name: prof.name || prof.id
    });
  }

  options.push({
    label: (activeProfileId ? '○ ' : '★ ') + 'Modo Manual (Sem Cena Fixa)',
    action: 'profile',
    profileId: '',
    name: 'Modo Manual'
  });

  // 3. Troca rápida de fundo
  var currentBg = display.background || 'custom-media';
  var bgChoices = [
    { id: 'custom-media', name: 'Vídeos em Loop (Mídia Local)' },
    { id: 'eclipse-dark', name: 'Eclipse Escuro Animado' },
    { id: 'paper-light', name: 'Papel Grunge Claro' },
    { id: 'transparent', name: 'Fundo Transparente (OBS)' }
  ];
  for (i = 0; i < bgChoices.length; i++) {
    var bg = bgChoices[i];
    options.push({
      label: (currentBg === bg.id ? '● Fundo Atual: ' : '◫ Fundo: ') + bg.name,
      action: 'background',
      background: bg.id,
      name: bg.name
    });
  }

  // 4. Utilitários rápidos
  if (hasOverrides) {
    options.push({
      label: '↺ Restaurar Padrão da Cena Ativa',
      action: 'reset-overrides'
    });
  }

  options.push({
    label: '⚡ Reconectar / Sincronizar Agora',
    action: 'handshake'
  });

  if (typeof h.itemChooser !== 'function') {
    h.log('[KineticLyrics Controle] h.itemChooser não disponível nesta versão do Holyrics.');
    return 'h.itemChooser não disponível nesta versão do Holyrics.';
  }

  var picked = h.itemChooser('Holyrics Kinetic — Controle Ao Vivo', options);
  if (picked == null) {
    return 'Cancelado';
  }

  // Suporta retorno como objeto { label, action, ... } ou string de label
  var selected = picked;
  if (typeof picked === 'string') {
    for (i = 0; i < options.length; i++) {
      if (options[i].label === picked) {
        selected = options[i];
        break;
      }
    }
  }

  if (!selected || !selected.action) {
    return 'Nenhuma ação selecionada';
  }

  if (selected.action === 'blackout') {
    return postAction(
      '/api/blackout',
      { enabled: Boolean(selected.enabled) },
      selected.enabled ? 'Blackout ATIVADO (tela limpa travada).' : 'Blackout LIBERADO (projeção ativa).'
    );
  }

  if (selected.action === 'projection-mode') {
    return postAction(
      '/api/projection-mode',
      { mode: selected.mode || 'live' },
      'Modo de projeção alterado para: ' + (selected.mode || 'live')
    );
  }

  if (selected.action === 'profile') {
    return postAction(
      '/api/profiles/activate',
      { profileId: selected.profileId || '' },
      'Cena alterada para: ' + (selected.name || 'Modo Manual')
    );
  }

  if (selected.action === 'background') {
    return postAction(
      '/api/config',
      { display: { background: selected.background } },
      'Fundo alterado para: ' + selected.name
    );
  }

  if (selected.action === 'reset-overrides') {
    return postAction('/api/overrides/reset', {}, 'Ajustes manuais restaurados para o padrão da Cena.');
  }

  if (selected.action === 'handshake') {
    return postAction(
      '/api/holyrics/handshake',
      { source: 'holyrics-control-menu', connected: true },
      'Conexão com o Holyrics Kinetic confirmada!'
    );
  }

  return 'OK';
}
