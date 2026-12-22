/* ============================================================
   brunokawakami.com — cookies e consentimento (LGPD)

   Regra da casa: nada opcional carrega antes de um "sim".
   - medicao:  Google Tag Manager + Google Analytics
   - traducao: Google Tradutor
   Sem resposta vale como "não". A resposta fica só no aparelho de
   quem visita, vale 6 meses e pode ser refeita em "Cookies", no rodapé.

   Segue o guia "Cookies e proteção de dados pessoais" da ANPD:
   rejeitar, aceitar e escolher com o mesmo destaque, uma chave por
   finalidade, tudo desligado por padrão e revogação que apaga de fato.

   Ganchos no HTML: data-cookies="preferencias" | "traducao" | "apagar"
   ============================================================ */
(function () {
    'use strict';

    var GTM = 'GTM-PF3KBFBG';
    var GA = 'G-V572Y48FMQ';

    var CHAVE = 'bk-consentimento';
    // Mudou finalidade, quem recebe ou prazo? Suba a versão: todo mundo é perguntado de novo.
    var VERSAO = 1;
    var DIA = 864e5;
    var VALIDADE = 180; // dias
    var FINALIDADES = ['medicao', 'traducao'];
    var POLITICA = 'privacidade.html';

    var raiz = document.documentElement;
    var pt = /^pt/i.test(navigator.language || 'pt');

    /* ── A escolha ─────────────────────────────────────────── */
    // { v: 1, medicao: { ok: true, em: 1700000000000 }, traducao: {...} }
    var escolha = le();

    function le() {
        var d = { v: VERSAO };
        try {
            var l = JSON.parse(window.localStorage.getItem(CHAVE));
            if (l && l.v === VERSAO) {
                FINALIDADES.forEach(function (f) {
                    var r = l[f];
                    if (r && typeof r.ok === 'boolean' && Date.now() - r.em < VALIDADE * DIA) d[f] = { ok: r.ok, em: r.em };
                });
            }
        } catch (e) { /* sem armazenamento, a escolha vale só para esta visita */ }
        return d;
    }

    function permite(f) { return !!(escolha[f] && escolha[f].ok); }
    function falta() { return FINALIDADES.some(function (f) { return !escolha[f]; }); }

    function decide(respostas) {
        FINALIDADES.forEach(function (f) {
            if (f in respostas) escolha[f] = { ok: !!respostas[f], em: Date.now() };
        });
        try { window.localStorage.setItem(CHAVE, JSON.stringify(escolha)); } catch (e) { /* idem */ }
        aplica();
    }

    function aplica() {
        if (permite('medicao')) ligaMedicao(); else desligaMedicao();
        if (permite('traducao')) ligaTraducao(); else desligaTraducao();
    }

    // O Google grava no domínio mais alto que conseguir: apaga em todos os níveis
    function apagaCookies(padrao) {
        var partes = location.hostname.split('.');
        document.cookie.split(';').forEach(function (par) {
            var nome = par.split('=')[0].trim();
            if (!padrao.test(nome)) return;
            var fim = nome + '=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/';
            document.cookie = fim;
            for (var i = 0; i < partes.length; i++) document.cookie = fim + '; domain=' + partes.slice(i).join('.');
        });
    }

    function script(src, falhou) {
        var s = document.createElement('script');
        s.async = true;
        s.src = src;
        s.onerror = falhou;
        document.head.appendChild(s);
    }

    /* ── Medição: GTM + GA4 ────────────────────────────────── */
    var medindo = false;

    function gtag() { window.dataLayer.push(arguments); }

    function ligaMedicao() {
        window['ga-disable-' + GA] = false;
        if (medindo) { gtag('consent', 'update', { analytics_storage: 'granted' }); return; }
        medindo = true;
        window.dataLayer = window.dataLayer || [];
        // Só chega aqui depois do "sim" à medição, por isso ela já nasce permitida.
        // Publicidade fica negada sempre: o site não anuncia nada.
        gtag('consent', 'default', {
            ad_storage: 'denied', ad_user_data: 'denied', ad_personalization: 'denied', analytics_storage: 'granted'
        });
        gtag('set', { cookie_expires: VALIDADE * DIA / 1000 });
        gtag('js', new Date());
        script('https://www.googletagmanager.com/gtm.js?id=' + GTM, function () { medindo = false; });
    }

    function desligaMedicao() {
        window['ga-disable-' + GA] = true;
        if (medindo) gtag('consent', 'update', { analytics_storage: 'denied' });
        // também limpa o que ficou de antes de o site perguntar
        apagaCookies(/^_ga/);
    }

    /* ── Tradução: Google Tradutor ─────────────────────────── */
    var traduzindo = false;

    function mostraBotaoTraduzir(sim) {
        [].forEach.call(document.querySelectorAll('.traduzir'), function (b) { b.hidden = !sim; });
    }

    function ligaTraducao() {
        if (traduzindo || !document.getElementById('google_translate_element')) return;
        traduzindo = true;
        window.googleTranslateElementInit = function () {
            mostraBotaoTraduzir(false);
            new window.google.translate.TranslateElement({
                pageLanguage: 'pt',
                includedLanguages: 'en,es,fr,it',
                layout: window.google.translate.TranslateElement.InlineLayout.SIMPLE
            }, 'google_translate_element');
        };
        script('https://translate.google.com/translate_a/element.js?cb=googleTranslateElementInit', function () {
            traduzindo = false;
            mostraBotaoTraduzir(true);
        });
    }

    function desligaTraducao() {
        apagaCookies(/^googtrans$/);
        // a página já traduzida só volta ao original recarregando
        if (traduzindo) location.reload();
        else mostraBotaoTraduzir(true);
    }

    /* ── Interface ─────────────────────────────────────────── */
    function cria(tag, classe, html) {
        var el = document.createElement(tag);
        el.className = classe;
        el.innerHTML = html;
        return el;
    }

    // Biscoito de 14×14, na mesma mão dos itens da mochila
    var BISCOITO = (function () {
        var cores = { L: '#f3cd8f', C: '#dda25a', S: '#a9703c', B: '#4b2c1c' };
        var mapa = [
            '....LLLC...C..',
            '..LLCCCC......',
            '.LLCCBBC....C.',
            '.LCCCBBCC.....',
            'LLCCCCCCCC.CC.',
            'LCCCCCCCCCCCCC',
            'LCBBCCCCCCCCCC',
            'CCBBCCCBBCCCCS',
            'CCCCCCCBBCCCCS',
            'CCCCCCCCCCBBCS',
            '.CCBBCCCCCBBS.',
            '.CCBBCCCCCCSS.',
            '..CCCCCBBCSS..',
            '....SSSSSS....'
        ];
        var d = {};
        mapa.forEach(function (linha, y) {
            linha.split('').forEach(function (c, x) {
                if (cores[c]) d[c] = (d[c] || '') + 'M' + x + ' ' + y + 'h1v1h-1z';
            });
        });
        return '<svg class="biscoito" viewBox="0 0 14 14" shape-rendering="crispEdges" aria-hidden="true">' +
            Object.keys(d).map(function (c) { return '<path fill="' + cores[c] + '" d="' + d[c] + '"/>'; }).join('') + '</svg>';
    })();

    var BOTOES =
        '<button type="button" class="btn" data-resposta="nao" aria-label="Rejeitar os cookies não necessários">Rejeitar</button>' +
        '<button type="button" class="btn" data-resposta="sim" aria-label="Aceitar todos os cookies">Aceitar</button>';

    /* Primeiro nível: o cartão no canto */
    var aviso = null;

    function mostraAviso() {
        if (aviso) return;
        aviso = cria('section', 'aviso',
            '<h2 class="aviso-titulo px">' + BISCOITO + '<span>Aceita um cookie?</span></h2>' +
            '<p>Guardo só o necessário para o site funcionar. Se você permitir, uso também o <strong>Google ' +
            'Analytics</strong>, para contar visitas, e o <strong>Google Tradutor</strong>, para outros idiomas. ' +
            'Mude de ideia quando quiser, em “Cookies”, no rodapé. ' +
            '<a href="' + POLITICA + '">Política de privacidade e cookies</a></p>' +
            '<div class="aviso-botoes">' + BOTOES +
            '<button type="button" class="btn" data-resposta="escolher" aria-label="Escolher quais cookies aceitar">Escolher</button></div>');
        aviso.setAttribute('aria-label', 'Aviso de cookies');
        aviso.addEventListener('click', function (e) {
            var b = e.target.closest('[data-resposta]');
            if (!b) return;
            if (b.dataset.resposta === 'escolher') abrePreferencias();
            else responde(b.dataset.resposta === 'sim');
        });
        // logo depois do "pular para o conteúdo": quem navega por teclado chega nele primeiro
        var pular = document.querySelector('.skip-link');
        document.body.insertBefore(aviso, pular ? pular.nextSibling : document.body.firstChild);

        // Em tela pequena o cartão ocupa a base, onde mora o botão do BrunoBot (z-index
        // máximo). A camada superior do navegador é o único lugar acima dele.
        if (aviso.showPopover && window.matchMedia('(max-width: 1010px), (max-height: 560px)').matches) {
            aviso.setAttribute('popover', 'manual');
            aviso.showPopover();
        }
        raiz.classList.add('tem-aviso');
        mede();
        window.addEventListener('resize', mede);
    }

    // reserva o espaço do cartão, para ele nunca cobrir o fim da página nem o foco do teclado
    function mede() { if (aviso) raiz.style.setProperty('--aviso-h', aviso.offsetHeight + 'px'); }

    function escondeAviso() {
        if (!aviso) return;
        var a = aviso;
        aviso = null;
        window.removeEventListener('resize', mede);
        raiz.classList.remove('tem-aviso');
        a.classList.add('saindo');
        a.inert = true;
        setTimeout(function () { a.remove(); }, 220);
    }

    function responde(tudo) { conclui({ medicao: tudo, traducao: tudo }); }

    function conclui(respostas) {
        escondeAviso();
        decide(respostas);
        var m = permite('medicao'), t = permite('traducao');
        recado(m && t ? 'Combinado: medição e tradução ligadas.' : m ? 'Combinado: só a medição ligada.' :
            t ? 'Combinado: só a tradução ligada.' : 'Combinado: só o necessário.');
    }

    /* Confirmação curta, lida também pelo leitor de tela */
    var falando = null;

    function recado(texto) {
        var r = document.querySelector('.recado');
        if (!r) {
            r = cria('p', 'recado px', '');
            r.setAttribute('role', 'status');
            document.body.appendChild(r);
        }
        clearTimeout(falando);
        // a região precisa existir antes do texto para ser anunciada
        setTimeout(function () { r.textContent = texto; r.classList.add('visivel'); }, 60);
        falando = setTimeout(function () { r.classList.remove('visivel'); }, 4200);
    }

    /* Janelas */
    function abre(janela) {
        document.body.appendChild(janela);
        janela.addEventListener('click', function (e) {
            if (e.target === janela || e.target.closest('[data-fechar]')) janela.close();
        });
        janela.addEventListener('close', function () { janela.remove(); });
        janela.showModal();
    }

    /* Segundo nível: uma chave por finalidade */
    function finalidade(id, nome, texto, detalhes) {
        var chave = id
            ? '<label class="chave"><span class="chave-estado px" aria-hidden="true"></span>' +
              '<input type="checkbox" role="switch" name="' + id + '" aria-labelledby="cookies-' + id + '"' +
              (permite(id) ? ' checked' : '') + ' /></label>'
            : '<span class="chave px">Sempre ativos</span>';
        return '<section class="finalidade"><div class="finalidade-topo"><h3' + (id ? ' id="cookies-' + id + '"' : '') + '>' +
            nome + '</h3>' + chave + '</div><p>' + texto + '</p><details><summary>Ver detalhes</summary><dl>' +
            detalhes.map(function (d) { return '<div><dt>' + d[0] + '</dt><dd>' + d[1] + '</dd></div>'; }).join('') +
            '</dl></details></section>';
    }

    function dataBr(t) { return new Date(t).toLocaleDateString('pt-BR'); }

    function abrePreferencias() {
        if (document.querySelector('.janela')) return;
        var datas = FINALIDADES.filter(function (f) { return escolha[f]; }).map(function (f) { return escolha[f].em; });
        var janela = cria('dialog', 'janela',
            '<div class="janela-topo"><h2 id="cookies-titulo" tabindex="-1" autofocus>Preferências de cookies</h2>' +
            '<button type="button" class="janela-fechar px" data-fechar aria-label="Fechar">×</button></div>' +
            '<div class="janela-corpo">' +
            '<p>Os opcionais começam desligados e só carregam se você ligar. Rejeitar não tira nada do site além da ' +
            'tradução automática.</p>' +
            finalidade('', 'Necessários',
                'Guardam a sua escolha sobre cookies e, só se você usar, o progresso do mapa e a conversa com o BrunoBot.', [
                    ['No seu aparelho', '<code>bk-consentimento</code>, <code>rio-acima</code> (mapa) e os itens <code>ordw_</code> (BrunoBot)'],
                    ['Quem recebe', 'Ninguém, no caso da escolha e do mapa. A conversa vai para o servidor do BrunoBot.'],
                    ['Por quanto tempo', 'A escolha vale 6 meses. O mapa e a conversa ficam até você apagar.']
                ]) +
            finalidade('medicao', 'Medição',
                'Conta visitas e mostra que partes do site são lidas. Não é usada para publicidade.', [
                    ['No seu aparelho', '<code>_ga</code> e <code>_ga_V572Y48FMQ</code>'],
                    ['Quem recebe', 'Google (Google Analytics), que também trata dados fora do Brasil'],
                    ['Por quanto tempo', 'Até 6 meses depois da sua última visita']
                ]) +
            finalidade('traducao', 'Tradução',
                'Carrega o Google Tradutor, para ler o site em inglês, espanhol, francês ou italiano.', [
                    ['No seu aparelho', '<code>googtrans</code>, com o idioma escolhido'],
                    ['Quem recebe', 'Google, que recebe o texto da página e o seu endereço IP, também fora do Brasil'],
                    ['Por quanto tempo', 'Até você fechar o navegador']
                ]) +
            '<p class="janela-nota">Também dá para bloquear cookies pelo navegador: ' +
            '<a href="https://support.google.com/chrome/answer/95647?hl=pt-BR" target="_blank" rel="noopener">Chrome</a>, ' +
            '<a href="https://support.apple.com/pt-br/105082" target="_blank" rel="noopener">Safari</a>, ' +
            '<a href="https://support.mozilla.org/pt-BR/kb/protecao-aprimorada-contra-rastreamento-firefox-desktop" target="_blank" rel="noopener">Firefox</a>, ' +
            '<a href="https://support.microsoft.com/pt-br/edge/manage-cookies-in-microsoft-edge-view-allow-block-delete-and-use" target="_blank" rel="noopener">Edge</a>. ' +
            'Seus direitos e o contato estão na <a href="' + POLITICA + '">política de privacidade e cookies</a>.' +
            (datas.length ? '<br>Última escolha em ' + dataBr(Math.max.apply(null, datas)) + ', válida até ' +
                dataBr(Math.min.apply(null, datas) + VALIDADE * DIA) + '.' : '') + '</p></div>' +
            '<div class="aviso-botoes">' + BOTOES +
            '<button type="button" class="btn" data-resposta="salvar" aria-label="Salvar minha escolha">Salvar</button></div>');
        janela.setAttribute('aria-labelledby', 'cookies-titulo');
        janela.addEventListener('click', function (e) {
            var b = e.target.closest('[data-resposta]');
            if (!b) return;
            var r = {};
            FINALIDADES.forEach(function (f) {
                r[f] = b.dataset.resposta === 'salvar' ? janela.querySelector('[name="' + f + '"]').checked : b.dataset.resposta === 'sim';
            });
            janela.close();
            conclui(r);
        });
        abre(janela);
    }

    /* Tradução pedida na hora: quem clica em "Traduzir" pode não ler português */
    function pedeTraducao() {
        if (document.querySelector('.janela')) return;
        var t = pt ? {
            titulo: 'Traduzir o site',
            texto: 'A tradução é do Google Tradutor. O Google recebe o texto da página e o seu endereço IP, e guarda ' +
                'um cookie com o idioma escolhido. Você pode desligar depois, em “Cookies”, no rodapé.',
            mais: 'Política de privacidade e cookies', nao: 'Agora não', sim: 'Ativar tradução'
        } : {
            titulo: 'Translate this site',
            texto: 'Translation is provided by Google Translate. Google receives the page text and your IP address, and ' +
                'stores a cookie with the language you pick. You can turn it off later under “Cookies”, in the footer.',
            mais: 'Privacy and cookie policy (in Portuguese)', nao: 'Not now', sim: 'Turn on'
        };
        var janela = cria('dialog', 'janela janela--curta',
            '<div class="janela-corpo"><h2 id="cookies-titulo" tabindex="-1" autofocus>' + t.titulo + '</h2><p>' + t.texto + '</p>' +
            '<p><a href="' + POLITICA + '">' + t.mais + '</a></p></div>' +
            '<div class="aviso-botoes"><button type="button" class="btn" data-fechar>' + t.nao + '</button>' +
            '<button type="button" class="btn" data-ativar>' + t.sim + '</button></div>');
        janela.lang = pt ? 'pt-br' : 'en';
        janela.setAttribute('aria-labelledby', 'cookies-titulo');
        janela.querySelector('[data-ativar]').addEventListener('click', function () {
            janela.close();
            decide({ traducao: true });
        });
        abre(janela);
    }

    /* Direito de eliminação: apaga tudo o que o site guardou neste aparelho */
    function apagaTudo() {
        [window.localStorage, window.sessionStorage].forEach(function (caixa) {
            try {
                Object.keys(caixa).forEach(function (k) {
                    if (k === CHAVE || k === 'rio-acima' || k.indexOf('ordw_') === 0) caixa.removeItem(k);
                });
            } catch (e) { /* sem armazenamento, não há o que apagar */ }
        });
        escolha = { v: VERSAO };
        aplica();
        recado('Pronto: apaguei tudo o que estava guardado aqui.');
        mostraAviso();
    }

    /* ── Começo ────────────────────────────────────────────── */
    document.addEventListener('click', function (e) {
        var b = e.target.closest && e.target.closest('[data-cookies]');
        if (!b) return;
        if (b.dataset.cookies === 'preferencias') abrePreferencias();
        else if (b.dataset.cookies === 'traducao') pedeTraducao();
        else if (b.dataset.cookies === 'apagar') apagaTudo();
    });

    // a escolha feita em uma aba vale nas outras
    window.addEventListener('storage', function (e) {
        if (e.key !== CHAVE && e.key !== null) return;
        escolha = le();
        aplica();
        if (!falta()) escondeAviso();
    });

    if (!pt) [].forEach.call(document.querySelectorAll('.traduzir span'), function (s) { s.textContent = 'Translate'; });
    aplica();
    // espera o texto do hero entrar antes de perguntar
    if (falta()) setTimeout(function () { if (falta()) mostraAviso(); }, 900);
})();
