function scriptAction(obj) {
  // =========================================================================
  // Holyrics Kinetic Studio — Botão "Conectar Kinetic" (Conexão em 1 Clique)
  // =========================================================================
  // Como criar o botão no Holyrics (apenas na 1ª vez):
  // 1. Em Holyrics v2.23.0+, abra:
  //    Arquivo > Configurações > Avançado > JavaScript > Configurações > Requisições permitidas
  //    e adicione estas linhas (uma por linha):
  //      http://127.0.0.1:3456
  //      127.0.0.1:3456
  //      127.0.0.1
  // 2. Crie um Script (ou botão na Barra de Favoritos > Script) chamado "Conectar Kinetic",
  //    cole este código e salve.
  // 3. Sempre que quiser conectar, basta clicar no botão "Conectar Kinetic"!
  //    (Não precisa configurar API Server nem criar Token.)
  // =========================================================================
  var SERVER_BASE = 'http://127.0.0.1:3456';
  var HANDSHAKE_TARGET = SERVER_BASE + '/api/holyrics/handshake';
  var RECEIVER_TARGET = SERVER_BASE + '/api/webhook/slide';

  function postToKinetic(targetUrl, payload, onDone) {
    try {
      var reqOpts = {
        type: 'POST',
        headers: {
          'Content-Type': 'application/json'
        },
        data: payload
      };
      if (typeof h.apiRequestAsync === 'function') {
        h.apiRequestAsync(targetUrl, reqOpts, function (response, error) {
          if (typeof onDone === 'function') {
            onDone(response, error);
          } else if (error) {
            h.log('[KineticLyrics] Aviso ao enviar dados: ' + error);
          }
        });
      } else if (typeof h.apiRequest === 'function') {
        var res = h.apiRequest(targetUrl, reqOpts);
        if (typeof onDone === 'function') {
          onDone(res, null);
        }
      }
    } catch (e) {
      if (typeof onDone === 'function') {
        onDone(null, e);
      } else {
        h.log('[KineticLyrics] Erro no envio HTTP: ' + e);
      }
    }
  }

  function sendToKinetic(payload) {
    postToKinetic(RECEIVER_TARGET, payload);
  }

  function sendHandshake() {
    postToKinetic(HANDSHAKE_TARGET, {
      source: 'holyrics-button',
      connected: true
    }, function (response, error) {
      if (error) {
        var errStr = String(error);
        if (errStr.indexOf('not allowed') !== -1) {
          h.log(
            '[KineticLyrics] Endereço bloqueado pelo Holyrics! Vá em Arquivo > Configurações > Avançado > JavaScript > Configurações > Requisições permitidas, adicione "' +
            SERVER_BASE + '" (e "' + SERVER_BASE.replace(/^https?:\/\//, '') + '"), salve e clique no botão novamente.'
          );
        } else {
          h.log(
            '[KineticLyrics] Não foi possível conectar em ' + SERVER_BASE +
            '. Verifique se o iniciar.bat está aberto. Detalhe: ' + errStr
          );
        }
      } else {
        h.log('[KineticLyrics] Conectado ao Holyrics Kinetic Studio! Letras e versículos sincronizando ao vivo.');
      }
    });
  }

  function getListLength(list) {
    if (!list) return 0;
    try {
      if (typeof list.size === 'function') return Number(list.size()) || 0;
      if (typeof list.length === 'number') return list.length;
    } catch (e) {
      return 0;
    }
    return 0;
  }

  function getListItem(list, idx) {
    var len = getListLength(list);
    var n = Math.floor(Number(idx));
    if (isNaN(n) || n < 0 || n >= len) return null;
    try {
      if (typeof list.get === 'function') return list.get(n);
      return list[n];
    } catch (e) {
      return null;
    }
  }

  function pushFromCpInfo(fallbackType, ev, fallbackTitle) {
    var cp = null;
    try {
      cp = h.hly('GetCPInfo', {});
    } catch (e) {
      cp = null;
    }
    if (cp && cp.status === 'ok' && cp.data && cp.data.show && cp.data.text && String(cp.data.text).trim().length > 0) {
      sendToKinetic({
        text: String(cp.data.text),
        title: cp.data.reference || cp.data.title || fallbackTitle || (fallbackType === 'bible' ? 'Bíblia' : ''),
        slideNumber: 1,
        totalSlides: 1,
        slideDescription: '',
        itemType: cp.data.type || fallbackType || 'bible',
        visible: true
      });
      return true;
    }
    if (ev && typeof ev === 'object') {
      var evText = ev.text || ev.verse_text || ev.verse || ev.content || (ev.slide && ev.slide.text) || '';
      if (evText && String(evText).trim().length > 0) {
        sendToKinetic({
          text: String(evText),
          title: ev.reference || ev.title || ev.description || fallbackTitle || (fallbackType === 'bible' ? 'Bíblia' : ''),
          slideNumber: 1,
          totalSlides: 1,
          slideDescription: '',
          itemType: fallbackType || 'bible',
          visible: true
        });
        return true;
      }
    }
    return false;
  }

  function pushCurrentPresentation(forceType, ev) {
    try {
      var res = h.hly('GetCurrentPresentation', {
        include_slides: true,
        include_slide_comment: false
      });

      if (!res || res.status !== 'ok' || !res.data) {
        if (pushFromCpInfo(forceType, ev, '')) return;
        sendToKinetic({ text: '', visible: false });
        return;
      }

      var data = res.data;
      var resolvedTitle = data.reference || data.name || data.title || '';
      var slideType = data.slide_type ? String(data.slide_type).toLowerCase() : 'default';
      if (slideType !== 'default') {
        sendToKinetic({
          text: '',
          title: resolvedTitle,
          itemType: forceType || data.type || 'song',
          visible: false
        });
        return;
      }

      var slides = data.slides;
      var slideCount = getListLength(slides);
      var slideNum = Math.floor(Number(data.slide_number)) || 0;
      var activeSlide = null;
      var activeIndex = -1;
      var i;
      for (i = 0; i < slideCount; i++) {
        var candidate = getListItem(slides, i);
        if (candidate && Number(candidate.number) === slideNum) {
          activeSlide = candidate;
          activeIndex = i;
          break;
        }
      }
      if (!activeSlide && slideNum > 0 && slideNum <= slideCount) {
        activeSlide = getListItem(slides, slideNum - 1);
        activeIndex = slideNum - 1;
      }
      if (!activeSlide && slideCount === 1) {
        activeSlide = getListItem(slides, 0);
        activeIndex = 0;
      }

      var nextSlide = null;
      if (slideCount > 1) {
        for (i = 0; i < slideCount; i++) {
          var nextCand = getListItem(slides, i);
          if (nextCand && Number(nextCand.number) === slideNum + 1) {
            nextSlide = nextCand;
            break;
          }
        }
        if (!nextSlide && activeIndex >= 0 && activeIndex + 1 < slideCount) {
          nextSlide = getListItem(slides, activeIndex + 1);
        }
      }

      var text = activeSlide && activeSlide.text
        ? String(activeSlide.text)
        : (data.text
          ? String(data.text)
          : (data.verse_text
            ? String(data.verse_text)
            : (data.content ? String(data.content) : '')));

      if (!text || text.trim().length === 0) {
        if (pushFromCpInfo(forceType || data.type, ev, resolvedTitle)) return;
      }

      sendToKinetic({
        text: text,
        title: resolvedTitle,
        slideNumber: slideNum,
        totalSlides: Number(data.total_slides) || 0,
        slideDescription: activeSlide && activeSlide.slide_description ? String(activeSlide.slide_description) : '',
        nextSlideText: nextSlide && nextSlide.text ? String(nextSlide.text) : '',
        nextSlideDescription: nextSlide && nextSlide.slide_description ? String(nextSlide.slide_description) : '',
        itemType: forceType || data.type || 'song',
        visible: text.trim().length > 0
      });
    } catch (e) {
      h.log('[KineticLyrics] Erro ao ler apresentação atual: ' + e);
    }
  }

  function pushHide() {
    try {
      sendToKinetic({ text: '', visible: false });
    } catch (e) {
      h.log('[KineticLyrics] Erro ao ocultar slide: ' + e);
    }
  }

  function registerListener(id, when, item, action) {
    try {
      h.removeTriggerListener(id);
    } catch (e) {
      // Ignora se ainda não existia
    }
    try {
      h.addTriggerListener({
        id: id,
        when: when,
        item: item,
        action: function (ev) {
          try {
            action(ev);
          } catch (err) {
            h.log('[KineticLyrics] Erro no gatilho (' + id + '): ' + err);
          }
        }
      });
    } catch (e) {
      h.log('[KineticLyrics] Gatilho ignorado (' + item + '): ' + e);
    }
  }

  // 1. Registra automaticamente todos os gatilhos de letras, bíblia e encerramento
  registerListener('hkl_song_slide', 'displaying', 'any_song_slide', function () {
    pushCurrentPresentation();
  });

  registerListener('hkl_text_slide', 'displaying', 'any_text_slide', function () {
    pushCurrentPresentation();
  });

  registerListener('hkl_verse_display', 'displaying', 'any_verse', function (ev) {
    pushCurrentPresentation('bible', ev);
  });

  registerListener('hkl_song_close', 'closing', 'any_song', function () {
    pushHide();
  });

  registerListener('hkl_text_close', 'closing', 'any_text', function () {
    pushHide();
  });

  registerListener('hkl_verse_close', 'closing', 'any_verse', function () {
    pushHide();
  });

  function pushProjectionMode(mode) {
    try {
      sendToKinetic({ text: '', visible: false, projectionMode: mode });
    } catch (e) {
      h.log('[KineticLyrics] Erro ao alterar modo de projeção: ' + e);
    }
  }

  registerListener('hkl_f8', 'displaying', 'f8', function () {
    pushProjectionMode('blackout');
  });

  registerListener('hkl_f8_close', 'closing', 'f8', function () {
    pushProjectionMode('live');
    pushCurrentPresentation();
  });

  registerListener('hkl_f9', 'displaying', 'f9', function () {
    pushProjectionMode('standby-logo');
  });

  registerListener('hkl_f9_close', 'closing', 'f9', function () {
    pushProjectionMode('live');
    pushCurrentPresentation();
  });

  registerListener('hkl_f10', 'displaying', 'f10', function () {
    pushProjectionMode('clear-text');
  });

  registerListener('hkl_f10_close', 'closing', 'f10', function () {
    pushProjectionMode('live');
    pushCurrentPresentation();
  });

  // 2. Realiza o handshake de conexão (ativa o status verde e desliga o Simulador)
  sendHandshake();

  // 3. Sincroniza imediatamente caso já exista uma letra ou versículo aberto
  pushCurrentPresentation();

  h.log('[KineticLyrics] Botão Conectar executado! Destino: ' + SERVER_BASE);
  return 'OK - Conectado ao Holyrics Kinetic Studio!';
}
