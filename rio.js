/* ============================================================
   Rio Acima — a camada 8-bit de brunokawakami.com

   Kawakami (川上) quer dizer "rio acima". A trajetória vira um mapa
   jogável: a foz é 2018, a nascente é hoje. Cada parada tem uma
   lanterna; acender as seis devolve a cor ao rio.

   Desenho, mapa, personagens e textos são originais. A melodia é de
   J. S. Bach (BWV 147, domínio público), um pedaço por parada.

   Este arquivo não tem dependências: tudo é desenhado pixel a pixel
   em buffers pequenos e ampliado sem suavização.
   ============================================================ */
(function () {
    'use strict';

    var reduceMotion = window.matchMedia &&
        window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    // ── Utilidades ───────────────────────────────────────────
    function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
    function lerp(a, b, t) { return a + (b - a) * t; }

    // Ruído determinístico: o mapa nasce igual em toda visita.
    function hash2(x, y) {
        var h = Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) | 0;
        h = Math.imul(h ^ (h >>> 13), 1274126177);
        return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
    }
    function vnoise(x, y) {
        var xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
        var u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
        return lerp(lerp(hash2(xi, yi), hash2(xi + 1, yi), u),
            lerp(hash2(xi, yi + 1), hash2(xi + 1, yi + 1), u), v);
    }
    function fbm(x, y) { return vnoise(x, y) * 0.62 + vnoise(x * 2.1 + 17, y * 2.1 + 9) * 0.38; }

    // Matriz de Bayer 4×4: toda transição de luz do site é feita com ela.
    var BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
    function bayer(x, y) { return (BAYER[((y & 3) << 2) | (x & 3)] + 0.5) / 16; }

    function rgb(hex) { return parseInt(hex.slice(1), 16); }
    function pal(list) { return list.split(' ').map(rgb); }

    // ── Paleta ───────────────────────────────────────────────
    var P = {
        grama: pal('#10272e #15343a #1c4546 #286054 #3f7d63 #67a077'),
        serra: pal('#1a2440 #22325a #2f466f #45628a #6484a3 #93adbd'),
        areia: pal('#7a5f6b #a07f78 #c6a183 #e3c593 #f6e3b4'),
        terra: pal('#4b3a50 #6a5062 #8b6b70 #ad8a80 #cbab93'),
        agua: pal('#0d2f5c #11467c #175f9b #2481b6 #45a8cd #83d3e2 #dbf8f3'),
        pedra: pal('#23253d #3a4062 #5a6386 #838db0 #b3bdd3 #e4eaf2'),
        madeira: pal('#2f1c2c #55303a #80483e #ac6c48 #d69a5d #f0c786'),
        coral: pal('#4a1836 #7f2847 #b93e4e #e36552 #f99a6b #ffd0a0'),
        ipeRosa: pal('#4b1d52 #7a2f70 #b04a8d #dd76a6 #f6a8bf #ffdadd'),
        ipeAmarelo: pal('#5b3324 #93561f #cf8a1f #f3b92e #ffdd63 #fff4ae'),
        mata: pal('#0c2430 #11363f #17504b #246c55 #459064 #83b97a'),
        palma: pal('#17403d #1f6350 #34885a #63ad60 #a4d072 #dcee9c'),
        roxo: pal('#241a47 #3b2a6b #574195 #7b63bd #a893dc #d9ccf5'),
        cal: pal('#4c5677 #7b89a8 #aab9cd #d4dee6 #f4f7f4 #ffffff'),
        ouro: pal('#5a2f1c #94541c #d08522 #f7b538 #ffd970 #fff6c4'),
        azul: pal('#142a55 #1d437c #2c65a5 #4a90c6 #82bfe0 #cbeaf5'),
        breu: rgb('#0b0f22')
    };

    var LUME = rgb('#ffb648');

    /* ========================================================
       O mundo
       ======================================================== */
    var WW = 336, WH = 912, CELL = 8;
    var GW = WW / CELL, GH = WH / CELL;

    var col, dep, wat, blk;         // cor, profundidade, fase da água, bloqueio
    var cur = 0;                    // profundidade do objeto que está sendo pintado

    function put(x, y, c) {
        x |= 0; y |= 0;
        if (x < 0 || y < 0 || x >= WW || y >= WH) return;
        var i = y * WW + x;
        col[i] = c; dep[i] = cur; wat[i] = 0;
    }
    function rect(x, y, w, h, c) {
        for (var j = 0; j < h; j++) for (var i = 0; i < w; i++) put(x + i, y + j, c);
    }
    function mix(a, b, t) {
        var r = lerp((a >> 16) & 255, (b >> 16) & 255, t) | 0;
        var g = lerp((a >> 8) & 255, (b >> 8) & 255, t) | 0;
        var l = lerp(a & 255, b & 255, t) | 0;
        return (r << 16) | (g << 8) | l;
    }
    function darken(x, y, f) {
        x |= 0; y |= 0;
        if (x < 0 || y < 0 || x >= WW || y >= WH) return;
        var i = y * WW + x;
        if (wat[i]) return;
        col[i] = mix(col[i], P.breu, f);
    }
    // sombra no chão: elipse pontilhada
    function shadow(cx, cy, rx, ry) {
        for (var y = -ry; y <= ry; y++) for (var x = -rx; x <= rx; x++) {
            var d = (x * x) / (rx * rx) + (y * y) / (ry * ry);
            if (d < 0.55 || (d < 1 && bayer(cx + x, cy + y) > 0.45)) darken(cx + x, cy + y, 0.42);
        }
    }
    function block(x, y, w, h) {
        for (var gy = Math.floor(y / CELL); gy < (y + h) / CELL; gy++)
            for (var gx = Math.floor(x / CELL); gx < (x + w) / CELL; gx++)
                if (gx >= 0 && gy >= 0 && gx < GW && gy < GH) blk[gy * GW + gx] = 1;
    }

    // ── O curso do rio: x do centro e meia-largura para cada y ──
    var RIO = [
        [0, 168, 11], [40, 168, 11], [66, 168, 12], [84, 168, 29], [108, 170, 19], [150, 160, 14], [196, 158, 14], [258, 176, 15],
        [330, 150, 16], [384, 164, 16], [440, 180, 17], [500, 154, 18], [540, 162, 18], [590, 184, 19], [622, 180, 20],
        [690, 158, 31], [736, 170, 22], [790, 176, 27], [836, 166, 44], [870, 168, 130], [911, 168, 260]
    ];
    var rioX = new Float32Array(WH), rioW = new Float32Array(WH), rioS = new Float32Array(WH), rioK = new Float32Array(WH);
    (function () {
        var k = 0;
        for (var y = 0; y < WH; y++) {
            while (k < RIO.length - 2 && y > RIO[k + 1][0]) k++;
            var a = RIO[Math.max(0, k - 1)], b = RIO[k], c = RIO[k + 1], d = RIO[Math.min(RIO.length - 1, k + 2)];
            var t = clamp((y - b[0]) / (c[0] - b[0]), 0, 1);
            var cat = function (n) {
                return 0.5 * (2 * b[n] + (c[n] - a[n]) * t + (2 * a[n] - 5 * b[n] + 4 * c[n] - d[n]) * t * t +
                    (3 * b[n] - a[n] - 3 * c[n] + d[n]) * t * t * t);
            };
            rioX[y] = cat(1);
            rioW[y] = Math.max(8, cat(2));
        }
        var s = 0;
        for (y = 0; y < WH; y++) {
            var dx = rioX[Math.min(WH - 1, y + 1)] - rioX[Math.max(0, y - 1)];
            var g = Math.sqrt(1 + dx * dx / 4);
            rioK[y] = 1 / g;
            s += g;
            rioS[y] = s;
        }
    })();

    // ── As seis paradas, da foz à nascente ───────────────────
    // (px, py) é onde o Bruno para; (lx, ly) é o pé da lanterna.
    var PARADAS = [
        { id: 'dasa', px: 76, py: 776, lx: 102, ly: 790 },
        { id: 'sodexo', px: 262, py: 692, lx: 290, ly: 708 },
        { id: 'drconsulta', px: 66, py: 604, lx: 38, ly: 618 },
        { id: 'd4sign', px: 262, py: 424, lx: 294, ly: 438 },
        { id: 'mandic', px: 72, py: 320, lx: 44, ly: 334 },
        { id: 'bf', px: 232, py: 214, lx: 204, ly: 230 }
    ];
    var NASCENTE = { px: 206, py: 100 };
    var INICIO = { px: 92, py: 838 };

    // Pontes: [y, x inicial, x final]
    var PONTES = [[736, 138, 204], [622, 150, 210], [540, 134, 190], [384, 138, 190], [258, 152, 200]];

    var ESTRADA = [
        [90, 846], [96, 824], [94, 800], [76, 778], [112, 764], [122, 736], [212, 736], [250, 722], [262, 694],
        [228, 690], [216, 660], [214, 622], [140, 622], [100, 620], [66, 604], [122, 598], [128, 566], [130, 540], [200, 540],
        [240, 548], [262, 536], [262, 424], [222, 418], [206, 402], [200, 384], [130, 384], [92, 358], [72, 321],
        [122, 314], [132, 282], [142, 258], [208, 258], [228, 242], [232, 214], [270, 208], [280, 168], [244, 128], [208, 102]
    ];

    // ── Vegetação ────────────────────────────────────────────
    // Copa feita de bolas iluminadas do alto à esquerda, quantizada na paleta.
    function copa(blobs, tons, seed, folha) {
        var x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9, b;
        for (var i = 0; i < blobs.length; i++) {
            b = blobs[i];
            x0 = Math.min(x0, b[0] - b[2]); x1 = Math.max(x1, b[0] + b[2]);
            y0 = Math.min(y0, b[1] - b[2]); y1 = Math.max(y1, b[1] + b[2]);
        }
        x0 = Math.floor(x0); y0 = Math.floor(y0);
        for (var y = y0; y <= y1; y++) for (var x = x0; x <= x1; x++) {
            var best = -1, nx = 0, ny = 0, nz = 0;
            for (i = 0; i < blobs.length; i++) {
                b = blobs[i];
                var dx = (x - b[0]) / b[2], dy = (y - b[1]) / (b[2] * (b[3] || 1));
                var q = dx * dx + dy * dy;
                if (q >= 1) continue;
                var z = Math.sqrt(1 - q);
                if (z * b[2] + i * 0.4 > best) { best = z * b[2] + i * 0.4; nx = dx; ny = dy; nz = z; }
            }
            if (best < 0) continue;
            var l = -nx * 0.5 - ny * 0.72 + nz * 0.42;
            l += (hash2((x >> 1) + seed, (y >> 1) - seed) - 0.5) * folha;
            var t = (l * 0.5 + 0.5) * (tons.length - 0.4) + (bayer(x, y) - 0.5) * 0.7;
            put(x, y, tons[clamp(Math.floor(t), 0, tons.length - 1)]);
        }
    }

    function tronco(x, y, h, w) {
        for (var j = 0; j < h; j++) for (var i = 0; i < w; i++) {
            put(x + i, y - j, i === 0 ? P.madeira[3] : i === w - 1 ? P.madeira[1] : P.madeira[2]);
        }
    }

    function ipe(x, y, tons, seed, k) {
        k = k || 1;
        cur = 0;
        shadow(x + 3, y, Math.round(13 * k), Math.round(5 * k));
        // flores caídas em volta do tronco
        for (var f = 0; f < 22 * k; f++) {
            var a = hash2(seed, f) * 6.283, r = 5 + hash2(f, seed) * 13 * k;
            var fx = x + Math.cos(a) * r, fy = y + 1 + Math.sin(a) * r * 0.45;
            var ii = (fy | 0) * WW + (fx | 0);
            if (wat[ii] || dep[ii]) continue;
            put(fx, fy, tons[f % 3 ? 3 : 4]);
        }
        cur = y;
        tronco(x - 1, y, Math.round(12 * k), 3);
        put(x - 3, y - Math.round(11 * k), P.madeira[2]); put(x - 2, y - Math.round(10 * k), P.madeira[2]);
        put(x + 3, y - Math.round(12 * k), P.madeira[1]); put(x + 2, y - Math.round(11 * k), P.madeira[1]);
        var cy = y - Math.round(20 * k), bl = [];
        for (var i = 0; i < 7; i++) {
            var an = i / 7 * 6.283 + seed;
            bl.push([x + Math.cos(an) * 8 * k, cy + Math.sin(an) * 5 * k, (6 + hash2(seed, i + 30) * 2.6) * k, 0.86]);
        }
        bl.push([x - 1, cy - 2 * k, 9 * k, 0.86]);
        copa(bl, tons, seed, 0.55);
        block(x - 3, y - 4, 6, 5);
    }

    function arbusto(x, y, tons, seed) {
        cur = 0; shadow(x + 1, y, 7, 2);
        cur = y;
        copa([[x - 4, y - 3, 4.2, 0.9], [x + 4, y - 3, 4, 0.9], [x, y - 5, 5.2, 0.9]], tons, seed, 0.6);
    }

    // Araucária: o candelabro da serra
    function araucaria(x, y, seed, k) {
        k = k || 1;
        var t = P.mata, h = Math.round(34 * k);
        cur = 0; shadow(x + 3, y, 11, 4);
        cur = y;
        tronco(x - 1, y, h, 3);
        var g = [[-13, -27, 5], [13, -27, 5], [-8, -22, 4], [8, -23, 4], [-9, -33, 5], [9, -33, 5], [-3, -36, 5.4], [4, -37, 5.4], [0, -31, 6]];
        for (var i = 0; i < g.length; i++) {
            var gx = x + g[i][0] * k, gy = y + g[i][1] * k, n = 10;
            for (var s = 0; s <= n; s++) { // galho subindo em curva
                var q = s / n;
                put(lerp(x, gx, q), lerp(y - h * 0.55, gy + 2, q * q * 0.7 + q * 0.3), P.madeira[1]);
            }
        }
        for (i = 0; i < g.length; i++) copa([[x + g[i][0] * k, y + g[i][1] * k, g[i][2] * k, 0.52]], t, seed + i, 0.5);
        block(x - 3, y - 4, 6, 5);
    }

    function coqueiro(x, y, seed, dir) {
        cur = 0; shadow(x + 4, y, 11, 3);
        cur = y;
        var tx = x + dir * 9, ty = y - 31;
        for (var s = 0; s <= 31; s++) {
            var q = s / 31, px = lerp(x, tx, q * q), py = lerp(y, ty, q);
            put(px, py, s % 4 === 0 ? P.madeira[2] : P.madeira[4]);
            put(px + 1, py, s % 4 === 0 ? P.madeira[1] : P.madeira[3]);
            put(px + 2, py, s < 8 || s % 4 ? P.madeira[1] : P.madeira[0]);
        }
        // folhas de trás primeiro, as da frente por cima
        var f = [[-14, 1, 1], [15, 2, 1], [-3, -13, 1], [-18, -5, 2], [18, -4, 2], [-10, -12, 3], [10, -12, 3], [-13, 9, 3], [13, 10, 3], [1, 9, 2]];
        for (var i = 0; i < f.length; i++) {
            var ex = f[i][0], ey = f[i][1], base = f[i][2], n = 22;
            for (s = 0; s <= n; s++) {
                q = s / n;
                var lx = tx + 1 + ex * q, ly = ty + ey * q - Math.sin(q * 3.14) * 4.5 + q * q * 4;
                var th = 2.6 * Math.sin(Math.min(1, q * 1.05 + 0.12) * 3.1) + 0.5;
                for (var j = -th; j <= th; j++) {
                    if (j > th - 1.2 && (s & 1)) continue;          // borda desfiada
                    var tom = base + (j < -th * 0.3 ? 2 : j < th * 0.4 ? 1 : 0);
                    put(lx, ly + j, P.palma[clamp(tom, 0, 5)]);
                }
            }
        }
        put(tx, ty + 2, P.madeira[3]); put(tx + 1, ty + 3, P.madeira[1]); put(tx + 2, ty + 2, P.madeira[2]); put(tx + 3, ty + 3, P.madeira[1]);
        block(x - 3, y - 4, 6, 5);
    }

    function pedra(x, y, r, seed) {
        cur = 0; shadow(x + 1, y, r + 1, Math.max(1, r * 0.4 | 0));
        cur = y;
        copa([[x, y - r * 0.55, r, 0.72], [x + r * 0.5, y - r * 0.35, r * 0.7, 0.7]], P.pedra.slice(0, 5), seed, 0.22);
    }

    // ── Construções: peças em comum ──────────────────────────
    function parede(x, y, w, h, t, tijolo) {
        for (var j = 0; j < h; j++) for (var i = 0; i < w; i++) {
            var c = t[3];
            if (i < 2) c = t[4]; else if (i > w - 4) c = t[2];
            if (j < 3) c = t[1];                       // sombra do beiral
            if (j === h - 1) c = t[1];
            if (tijolo && j > 3 && j < h - 1) {
                var fila = j >> 2;
                if (j % 4 === 3 || (i + (fila & 1) * 4) % 8 === 0) c = c === t[4] ? t[3] : t[2];
            }
            put(x + i, y + j, c);
        }
    }
    // telhado de duas águas visto de frente, com fiadas de telha
    function telhado(x, y, w, h, t, aba) {
        for (var j = 0; j < h; j++) {
            var rec = Math.round((h - 1 - j) * (aba === undefined ? 0.55 : aba));
            for (var i = rec; i < w - rec; i++) {
                var f = j % 4, c = f === 3 ? t[1] : f === 0 ? t[4] : t[3];
                if ((i + (j >> 2) * 3) % 6 === 0 && f !== 0) c = t[2];
                if (i > w - rec - 4) c = t[f === 3 ? 0 : 2];
                if (j === 0) c = t[5];
                if (j === h - 1) c = t[0];
                put(x + i, y + j, c);
            }
        }
    }
    function janela(x, y, w, h) {
        rect(x - 1, y - 1, w + 2, h + 2, P.breu);
        for (var j = 0; j < h; j++) for (var i = 0; i < w; i++) put(x + i, y + j, j < h / 2 ? P.ouro[4] : P.ouro[3]);
        put(x, y, P.ouro[5]);
        if (w > 4) for (j = 0; j < h; j++) put(x + (w >> 1), y + j, P.ouro[1]);
    }
    function porta(x, y, w, h, t) {
        rect(x - 1, y - 1, w + 2, h + 1, P.breu);
        for (var j = 0; j < h; j++) for (var i = 0; i < w; i++) put(x + i, y + j, i % 3 === 2 ? t[1] : t[2]);
        put(x + w - 2, y + (h >> 1), P.ouro[4]);
    }
    function mapa(x, y, linhas, cores) {
        for (var j = 0; j < linhas.length; j++) for (var i = 0; i < linhas[j].length; i++) {
            var c = cores[linhas[j].charAt(i)];
            if (c !== undefined) put(x + i, y + j, c);
        }
    }
    function bandeira(x, y, t) {
        for (var j = 0; j < 14; j++) put(x, y - j, P.pedra[4]);
        for (j = 0; j < 6; j++) for (var i = 1; i < 10 - (j === 2 || j === 3 ? 2 : 0); i++) put(x + i, y - 13 + j, t[j > 3 ? 2 : 3]);
    }
    function poste(x, y) {
        // poste de três globos, como os da Liberdade, em São Paulo
        cur = 0; shadow(x + 2, y, 6, 2);
        cur = y;
        rect(x - 2, y - 2, 6, 3, P.pedra[3]); rect(x - 2, y - 2, 6, 1, P.pedra[5]); rect(x + 3, y - 2, 1, 3, P.pedra[1]);
        for (var j = 3; j < 27; j++) { put(x, y - j, P.coral[4]); put(x + 1, y - j, P.coral[2]); }
        rect(x - 6, y - 25, 14, 1, P.coral[3]); rect(x - 5, y - 26, 12, 1, P.coral[4]);
        rect(x - 7, y - 24, 1, 2, P.coral[3]); rect(x + 8, y - 24, 1, 2, P.coral[2]);
        globo(x - 7, y - 19, P.pedra); globo(x + 8, y - 19, P.pedra); globo(x + 0.5, y - 30, P.pedra);
    }

    function globo(cx, cy, t) {
        for (var y = -3; y <= 3; y++) for (var x = -3; x <= 3; x++) {
            var q = x * x + y * y;
            if (q > 10.5) continue;
            put(cx + x, cy + y, q > 7 ? t[1] : x + y < -2 ? t[5] : x + y > 2 ? t[3] : t[4]);
        }
    }
    function jangada(x, y) {
        cur = 0; shadow(x + 2, y + 1, 20, 3);
        cur = y;
        for (var j = 0; j < 5; j++) for (var i = j; i < 36 - j; i++) put(x - 18 + i, y - 5 + j, P.madeira[j === 0 ? 5 : j % 2 ? 3 : 1]);
        for (j = 0; j < 34; j++) { put(x - 4, y - 5 - j, P.madeira[4]); put(x - 3, y - 5 - j, P.madeira[1]); }
        for (j = 0; j < 28; j++) {
            var w = Math.round((j / 27) * 17 - Math.sin(j / 27 * 3.14) * 2.5);
            for (i = 0; i <= w; i++) put(x - 2 + i, y - 36 + j, j > 15 && j < 20 ? P.ouro[i > w - 4 ? 2 : 3] : i > w - 4 ? P.cal[2] : P.cal[4]);
        }
        block(x - 18, y - 6, 36, 6);
    }
    function vitoria(x, y, r) {
        cur = 0;
        for (var j = -r; j <= r; j++) for (var i = -r * 1.5 | 0; i <= r * 1.5; i++) {
            var q = (i * i) / (r * r * 2.25) + (j * j) / (r * r);
            if (q > 1 || (i > 0 && Math.abs(j) < i * 0.25)) continue;
            put(x + i, y + j, q > 0.66 ? P.palma[4] : P.palma[j < 0 ? 3 : 2]);
        }
    }

    // ── As seis paradas ──────────────────────────────────────
    // 1. Laboratório à beira-mar (diagnóstico, multi-cloud)
    function pintaDasa(bx, by) {
        cur = 0; shadow(bx + 5, by, 38, 6);
        cur = by;
        parede(bx - 32, by - 26, 64, 26, P.cal);
        // platibanda azul e torre de análise
        rect(bx - 34, by - 32, 68, 7, P.azul[3]);
        rect(bx - 34, by - 32, 68, 1, P.azul[5]);
        rect(bx - 34, by - 26, 68, 1, P.azul[1]);
        parede(bx - 28, by - 50, 22, 19, P.cal);
        rect(bx - 30, by - 54, 26, 5, P.azul[3]); rect(bx - 30, by - 54, 26, 1, P.azul[5]); rect(bx - 30, by - 50, 26, 1, P.azul[1]);
        janela(bx - 23, by - 44, 4, 5); janela(bx - 15, by - 44, 4, 5);
        // antenas no telhado: uma para cada nuvem
        for (var a = 0; a < 3; a++) {
            var ax = bx + 4 + a * 11;
            rect(ax, by - 41 - a, 1, 9 + a, P.pedra[3]);
            rect(ax - 2, by - 42 - a, 5, 1, P.pedra[4]); rect(ax - 1, by - 41 - a, 3, 1, P.pedra[2]);
        }
        janela(bx - 26, by - 18, 9, 7); janela(bx + 17, by - 18, 9, 7);
        porta(bx - 5, by - 14, 11, 14, P.azul);
        // placa: tubo de ensaio
        rect(bx - 7, by - 25, 15, 9, P.breu);
        mapa(bx - 4, by - 24, ['..AAAA...', '...AA....', '...AA....', '..A..A...', '..BBBB...', '.BBBBBB..', '.BBBBBB..'],
            { A: P.cal[5], B: P.azul[4] });
        block(bx - 34, by - 26, 68, 25);
    }

    // 2. Porto e feira (pagamentos e benefícios, operação internacional)
    function barraca(x, y, t) {
        cur = y;
        rect(x + 1, y - 12, 2, 12, P.madeira[2]); rect(x + 21, y - 12, 2, 12, P.madeira[1]);
        rect(x + 1, y - 8, 22, 8, P.madeira[3]); rect(x + 1, y - 8, 22, 1, P.madeira[5]); rect(x + 1, y - 1, 22, 1, P.madeira[1]);
        for (var i = 0; i < 24; i++) for (var j = 0; j < 9; j++) {
            var faixa = (i >> 2) & 1, c = faixa ? P.cal[4] : t[3];
            if (j < 2) c = faixa ? P.cal[5] : t[4];
            if (j === 7) c = faixa ? P.cal[2] : t[1];
            if (j === 8 && (i & 3) > 1) continue;
            if (j === 8) c = faixa ? P.cal[1] : t[1];
            put(x + i, y - 21 + j, c);
        }
    }
    function pintaSodexo(bx, by) {
        cur = 0; shadow(bx + 4, by, 40, 5);
        barraca(bx - 38, by, P.coral); barraca(bx - 12, by, P.azul); barraca(bx + 14, by, P.ouro);
        cur = by;
        // mercadoria: moedas, vales e caixas
        for (var i = 0; i < 6; i++) { put(bx - 34 + i * 3, by - 10, P.ouro[4]); put(bx - 34 + i * 3, by - 9, P.ouro[3]); }
        for (i = 0; i < 4; i++) { rect(bx - 8 + i * 5, by - 11, 3, 3, P.cal[4]); put(bx - 7 + i * 5, by - 10, P.coral[3]); }
        for (i = 0; i < 3; i++) { rect(bx + 18 + i * 6, by - 12, 4, 4, P.mata[4]); put(bx + 19 + i * 6, by - 12, P.mata[5]); }
        caixa(bx + 42, by + 3); caixa(bx + 42, by - 6);
        block(bx - 40, by - 8, 88, 9);
    }
    function caixa(x, y) {
        cur = y;
        rect(x, y - 8, 9, 9, P.madeira[3]); rect(x, y - 8, 9, 1, P.madeira[5]); rect(x, y, 9, 1, P.madeira[1]);
        rect(x + 8, y - 8, 1, 9, P.madeira[1]); rect(x, y - 4, 9, 1, P.madeira[2]);
        for (var k = 0; k < 8; k++) put(x + k, y - 7 + k, P.madeira[4]);
    }
    function pier(x0, x1, y) {
        cur = 0;
        for (var x = x0; x <= x1; x++) for (var j = 0; j < 10; j++) {
            var c = x % 4 === 0 ? P.madeira[1] : j === 0 ? P.madeira[5] : j > 7 ? P.madeira[1] : P.madeira[(x >> 2) % 3 ? 3 : 4];
            put(x, y + j, c);
        }
        for (x = x0 + 2; x < x1; x += 14) { cur = y + 13; rect(x, y + 6, 3, 8, P.madeira[2]); put(x, y + 6, P.madeira[4]); }
    }
    function barco(x, y) {
        cur = y;
        // casco
        for (var j = 0; j < 9; j++) for (var i = j; i < 34 - j; i++) {
            var c = j === 0 ? P.madeira[5] : j === 3 ? P.coral[3] : j > 6 ? P.madeira[0] : P.madeira[i > 26 - j ? 1 : 2];
            put(x - 17 + i, y - 9 + j, c);
        }
        for (i = -14; i < 15; i++) { var w = (y + 0) * WW + x + i; if (wat[w]) { wat[w] = 0; col[w] = P.agua[5]; } }
        rect(x - 1, y - 45, 2, 37, P.madeira[4]); rect(x, y - 45, 1, 37, P.madeira[1]);
        // vela quadrada, cheia de vento
        for (j = 0; j < 23; j++) {
            var b = Math.round(Math.sin(j / 22 * 3.14) * 3);
            for (i = -12 - b; i < 12 + b; i++) {
                c = j < 2 ? P.cal[5] : i > 7 ? P.cal[2] : P.cal[4];
                if (j > 8 && j < 14) c = i > 7 ? P.coral[1] : P.coral[3];
                if (j === 22) c = P.cal[1];
                put(x + i, y - 40 + j, c);
            }
        }
        rect(x - 14, y - 41, 28, 1, P.madeira[4]);
        for (j = 0; j < 5; j++) for (i = 0; i < 9 - Math.abs(j - 2) * 3; i++) put(x + 1 + i, y - 49 + j, P.coral[j > 2 ? 2 : 4]);
        rect(x, y - 50, 1, 6, P.madeira[4]);
    }

    // 3. Clínica murada (segurança da informação, dados de pacientes)
    function pintaConsulta(bx, by) {
        var w = 96, x0 = bx - 48, i, j;
        cur = 0; shadow(bx + 4, by, 52, 5);
        // pátio calçado
        for (j = by - 58; j < by; j++) for (i = x0 + 4; i < x0 + w - 4; i++) {
            var linha = j % 8 === 0 || (i + ((j >> 3) & 1) * 6) % 12 === 0;
            put(i, j, linha ? P.areia[1] : P.areia[(hash2(i / 6 | 0, j >> 3) * 1.6 | 0) + 2]);
        }
        // muro do fundo
        cur = by - 56;
        parede(x0, by - 74, w, 16, P.pedra, true); ameia(x0, by - 74, w);
        shadowRect(x0 + 4, by - 58, w - 8, 5);
        // clínica
        cur = by - 16;
        parede(bx - 24, by - 42, 48, 26, P.cal);
        telhado(bx - 28, by - 60, 56, 19, P.mata.slice(1).concat(rgb('#c4e3a4')), 0.4);
        janela(bx - 18, by - 33, 8, 7); janela(bx + 11, by - 33, 8, 7);
        porta(bx - 5, by - 32, 11, 16, P.madeira);
        shadowRect(bx - 24, by - 16, 50, 4);
        // coração na fachada
        rect(bx - 7, by - 55, 15, 12, P.breu);
        mapa(bx - 4, by - 53, ['.AA...AA.', 'ABBA.ABBA', 'ABBBABBBA', 'ABBBBBBBA', '.ABBBBBA.', '..ABBBA..', '...ABA...', '....A....'],
            { A: P.coral[4], B: P.coral[3] });
        // jardineiras
        arbusto(bx - 34, by - 18, P.mata, 3); arbusto(bx + 35, by - 18, P.ipeRosa, 5);
        // muros laterais, frente e portão com escudo
        for (var s = 0; s < 2; s++) {
            var sx = s ? x0 + w - 7 : x0;
            for (j = 0; j < 60; j++) {
                cur = by - 58 + j;
                for (i = 0; i < 7; i++) put(sx + i, by - 76 + j, i === 0 ? P.pedra[5] : i > 5 ? P.pedra[1] : P.pedra[j % 7 === 6 ? 2 : 4]);
            }
        }
        cur = by;
        parede(x0, by - 14, 38, 14, P.pedra, true); parede(bx + 10, by - 14, 38, 14, P.pedra, true);
        ameia(x0, by - 14, 38); ameia(bx + 10, by - 14, 38);
        torre(x0 - 4, by + 1, 13, 27); torre(x0 + w - 9, by + 1, 13, 27);
        torre(bx - 18, by + 1, 10, 23); torre(bx + 9, by + 1, 10, 23);
        mapa(bx + 24, by - 12, ['AAAAAAA', 'ABBCCCA', 'ABBCCCA', 'ABBCCCA', '.ABCCA.', '..ACA..', '...A...'],
            { A: P.cal[4], B: P.azul[4], C: P.azul[2] });
        block(x0 - 4, by - 72, w + 8, 72);
    }
    function shadowRect(x, y, w, h) {
        for (var j = 0; j < h; j++) for (var i = 0; i < w; i++) if (bayer(x + i, y + j) > j / h * 0.7) darken(x + i, y + j, 0.35);
    }
    function ameia(x, y, w) {
        for (var i = 0; i < w; i++) if ((i >> 2) % 2 === 0) { put(x + i, y - 1, P.pedra[3]); put(x + i, y - 2, P.pedra[4]); }
    }
    function torre(x, by, w, h) {
        for (var j = 0; j < h; j++) for (var i = 0; i < w; i++) {
            var c = i < 2 ? P.pedra[5] : i > w - 4 ? P.pedra[2] : P.pedra[4];
            if (j % 5 === 4 && i > 1) c = P.pedra[i > w - 4 ? 1 : 3];
            if (j === 5) c = P.pedra[1];
            put(x + i, by - h + j, c);
        }
        for (i = -1; i <= w; i++) for (j = 0; j < 5; j++) put(x + i, by - h + j, j === 0 ? P.pedra[5] : j === 4 ? P.pedra[2] : i > w - 3 ? P.pedra[2] : P.pedra[4]);
        for (i = -1; i <= w; i++) if (((i + 1) >> 1) % 2 === 0) { put(x + i, by - h - 1, P.pedra[5]); put(x + i, by - h - 2, P.pedra[5]); }
    }

    // 4. A casa das assinaturas, no fim de três portões
    function cone(x, y, w, h, t) {
        for (var j = 0; j < h; j++) {
            var m = (j + 1) / h * w / 2;
            for (var i = Math.ceil(-m); i < m; i++) {
                var q = i / m, c = j % 4 === 3 ? t[1] : q < -0.3 ? t[4] : q > 0.4 ? t[2] : t[3];
                put(x + i, y + j, c);
            }
        }
    }
    function pintaD4(bx, by) {
        cur = 0; shadow(bx + 5, by, 48, 6);
        cur = by - 4;
        parede(bx - 26, by - 46, 52, 44, P.pedra.slice(1).concat(rgb('#ffffff')), true);
        telhado(bx - 30, by - 64, 60, 19, P.coral, 0.62);
        cur = by;
        // torres
        for (var s = 0; s < 2; s++) {
            var tx = s ? bx + 24 : bx - 42;
            for (var j = 0; j < 52; j++) for (var i = 0; i < 18; i++) {
                var c = i < 3 ? P.pedra[5] : i > 13 ? P.pedra[2] : P.pedra[4];
                if ((j % 6 === 5) || (i + ((j / 6) | 0) * 4) % 9 === 0) c = i > 13 ? P.pedra[1] : P.pedra[3];
                if (j < 3) c = P.pedra[1];
                put(tx + i, by - 52 + j, c);
            }
            cone(tx + 9, by - 74, 25, 23, P.coral);
            bandeira(tx + 9, by - 73, P.ouro);
            janela(tx + 7, by - 42, 4, 8); janela(tx + 7, by - 24, 4, 6);
        }
        // rosácea com a pena de assinar
        rect(bx - 10, by - 42, 21, 15, P.breu); rect(bx - 9, by - 41, 19, 13, P.cal[4]);
        mapa(bx - 8, by - 40, ['............AA..', '..........AAB...', '.........AAB....', '........AAB.....', '.......CAB......',
            '......C.........', '.....D..........', 'D..DD.DD..DD.DDD', '.DD.....DD..D...'], { A: P.coral[3], B: P.coral[1], C: P.ouro[2], D: P.breu });
        // portal
        rect(bx - 9, by - 21, 19, 21, P.breu);
        for (j = 0; j < 18; j++) for (i = -7; i <= 7; i++) {
            if (j < 4 && Math.abs(i) > 3 + j) continue;
            put(bx + i, by - 18 + j, i === 0 ? P.madeira[0] : Math.abs(i) % 3 === 0 ? P.madeira[1] : P.madeira[3]);
        }
        put(bx - 2, by - 8, P.ouro[4]); put(bx + 2, by - 8, P.ouro[4]);
        block(bx - 42, by - 46, 84, 45);
    }
    // portão em arco: o caminho passa por baixo
    function portao(x, y, n) {
        cur = 0; shadowRect(x - 36, y, 74, 5);
        cur = y;
        parede(x - 36, y - 16, 20, 16, P.pedra, true); ameia(x - 36, y - 16, 20);
        parede(x + 16, y - 16, 20, 16, P.pedra, true); ameia(x + 16, y - 16, 20);
        // arco sobre o caminho
        for (var j = 0; j < 10; j++) for (var i = -12; i <= 12; i++) {
            if (j > 4 && Math.abs(i) < 11 - (j - 5) * 1.6) continue;
            var c = j === 0 ? P.pedra[5] : j > 4 ? P.pedra[1] : (i + 40) % 6 === 0 ? P.pedra[2] : P.pedra[4];
            put(x + i, y - 27 + j, c);
        }
        torre(x - 20, y + 1, 10, 26); torre(x + 11, y + 1, 10, 26);
        for (i = 0; i < n; i++) {
            var px = x - (n - 1) * 3 + i * 6;
            rect(px - 1, y - 26, 3, 3, P.ouro[3]); put(px - 1, y - 26, P.ouro[5]);
        }
        block(x - 36, y - 7, 25, 8); block(x + 11, y - 7, 25, 8);
    }

    // 5. A academia (medicina e odontologia)
    function pintaMandic(bx, by) {
        var i, j;
        cur = 0; shadow(bx + 5, by, 46, 6);
        cur = by;
        // cúpula
        for (var y = -18; y <= 0; y++) for (var x = -16; x <= 16; x++) {
            var q = (x * x) / 256 + (y * y) / 324;
            if (q > 1) continue;
            var l = -x / 16 * 0.55 - y / 18 * 0.5 + Math.sqrt(1 - q) * 0.4;
            put(bx + x, by - 54 + y, P.roxo[clamp(Math.floor((l * 0.5 + 0.45) * 5.6 + (bayer(x + 40, y + 40) - 0.5) * 0.7), 0, 5)]);
        }
        rect(bx - 1, by - 80, 3, 8, P.ouro[3]); put(bx, by - 82, P.ouro[5]); put(bx, by - 81, P.ouro[4]);
        rect(bx - 18, by - 54, 37, 4, P.cal[3]); rect(bx - 18, by - 51, 37, 1, P.cal[1]);
        // alas
        parede(bx - 42, by - 33, 84, 31, P.cal);
        telhado(bx - 44, by - 43, 88, 11, P.roxo, 0.5);
        janela(bx - 37, by - 22, 8, 9); janela(bx + 30, by - 22, 8, 9);
        // frontão com a placa: um dente, que aqui também se forma dentista
        for (j = 0; j < 16; j++) for (i = -j * 2 - 1; i <= j * 2 + 1; i++) {
            var borda = Math.abs(i) > j * 2 - 2 || j > 13;
            put(bx + i, by - 52 + j, borda ? P.cal[5] : P.cal[2]);
        }
        rect(bx - 6, by - 47, 13, 9, P.roxo[0]);
        mapa(bx - 3, by - 46, ['.AA.AA.', 'AAAAAAB', 'AAAAAAB', '.AAAAB.', '.AA.AB.', '.A...B.'], { A: P.cal[5], B: P.cal[3] });
        rect(bx - 31, by - 37, 63, 3, P.cal[4]); rect(bx - 31, by - 35, 63, 1, P.cal[1]);
        // colunata
        rect(bx - 28, by - 34, 57, 29, P.roxo[0]);
        porta(bx - 5, by - 22, 11, 18, P.madeira);
        [-27, -18, -11, 8, 15, 24].forEach(function (k) { coluna(bx + k, by - 34, 29); });
        rect(bx - 30, by - 5, 61, 2, P.cal[4]); rect(bx - 32, by - 3, 65, 2, P.cal[3]); rect(bx - 34, by - 1, 69, 2, P.cal[1]);
        block(bx - 44, by - 32, 88, 30);
    }
    function coluna(x, y, h) {
        for (var j = 0; j < h; j++) { put(x, y + j, P.cal[5]); put(x + 1, y + j, P.cal[4]); put(x + 2, y + j, P.cal[3]); put(x + 3, y + j, P.cal[1]); }
        rect(x - 1, y, 6, 2, P.cal[4]); rect(x - 1, y + h - 2, 6, 2, P.cal[3]);
    }

    // 6. O moinho que cunha moeda, na nascente (infraestrutura financeira)
    function pintaBF(bx, by) {
        var t = P.madeira.slice(0, 1).concat(P.areia);
        cur = 0; shadow(bx + 5, by, 42, 6);
        cur = by;
        // torre de cunhagem, atrás do telhado
        parede(bx + 7, by - 66, 22, 24, P.areia.slice(0, 1).concat(P.areia), true);
        cone(bx + 18, by - 88, 30, 23, P.ouro);
        put(bx + 18, by - 90, P.ouro[5]); put(bx + 18, by - 89, P.ouro[4]);
        janela(bx + 15, by - 60, 6, 8);
        parede(bx - 31, by - 31, 64, 31, t, true);
        telhado(bx - 35, by - 50, 72, 20, P.ouro, 0.5);
        janela(bx - 25, by - 21, 9, 8); janela(bx + 19, by - 21, 9, 8);
        porta(bx - 6, by - 18, 13, 18, P.madeira);
        // placa: moeda
        rect(bx - 6, by - 33, 13, 12, P.breu);
        mapa(bx - 5, by - 32, ['...AAAA....', '..ABBBBA...', '.ABBCCBBA..', '.ABCBBBBA..', '.ABBCCBBA..', '.ABBBBCBA..', '.ABBCCBBA..', '..ABBBBA...', '...AAAA....'],
            { A: P.ouro[2], B: P.ouro[4], C: P.ouro[1] });
        // eixo da roda d'água
        rect(bx - 48, by - 13, 18, 3, P.madeira[2]); rect(bx - 48, by - 13, 18, 1, P.madeira[4]);
        block(bx - 34, by - 34, 68, 33); block(bx - 60, by - 20, 26, 18);
    }

    // ── Pintura do terreno ───────────────────────────────────
    function costa(x) { return 858 + fbm(x / 34, 3) * 16 + Math.sin(x / 41) * 4; }
    function pe(x) { return 62 + fbm(x / 22, 77) * 20; }     // pé do paredão da serra

    function pintaTerreno(y0, y1) {
        cur = 0;
        for (var y = y0; y < y1; y++) for (var x = 0; x < WW; x++) {
            var i = y * WW + x, b = bayer(x, y);
            var n = fbm(x / 40, y / 40) * 0.72 + fbm(x / 8 + 50, y / 8) * 0.28;
            var c;

            // paredão da serra, ao fundo
            var p = pe(x), topo = 10 + fbm(x / 30, 200) * 12;
            if (y < p) {
                if (y < topo) {
                    c = P.serra[clamp(Math.floor(1 + n * 2.6 + (b - 0.5)), 0, 3)];
                } else {
                    var v = fbm(x / 5.5, y / 34) * 0.7 + vnoise(x / 2.2, y / 7) * 0.3;
                    var tom = 1.1 + v * 4.6 - (y - topo) / (p - topo) * 1.5 + (b - 0.5) * 0.9;
                    if (y - topo < 2) tom = 5;
                    if (p - y < 3) tom = 0;
                    c = P.pedra[clamp(Math.floor(tom), 0, 5)];
                }
                col[i] = c;
                continue;
            }

            // grama; na serra ela puxa para o azul, na praia vira areia
            var g = clamp(Math.floor(0.62 + n * 4.3 + (b - 0.5) * 0.62), 0, 4);
            var alt = clamp((170 - y) / 110, 0, 1);
            c = P.grama[g];
            if (alt > b * 0.95 + 0.02) c = P.serra[clamp(g, 0, 4)];
            var praia = y - (costa(x) - 46 - n * 14);
            if (praia > 0) {
                var pr = clamp(praia / 13, 0, 1);
                if (pr > b) c = P.areia[clamp(Math.floor(1.6 + n * 2.2 + (b - 0.5) * 0.9), 1, 4)];
            }
            col[i] = c;
        }
    }

    function pintaTufos() {
        cur = 0;
        for (var cy = 0; cy < WH / 7; cy++) for (var cx = 0; cx < WW / 8; cx++) {
            var r = hash2(cx + 91, cy + 17), x = cx * 8 + (hash2(cx, cy) * 7 | 0), y = cy * 7 + (hash2(cy, cx) * 6 | 0);
            if (y < pe(x) + 3 || y > costa(x) - 46) continue;
            var t = y < 120 ? P.serra : P.grama;
            if (r < 0.34) {
                put(x, y, t[4]); put(x + 2, y - 1, t[5]); put(x + 2, y, t[4]); put(x + 4, y, t[4]); put(x + 1, y + 1, t[1]); put(x + 3, y + 1, t[1]);
            } else if (r > 0.93) {
                var f = [P.ipeRosa, P.ouro, P.cal, P.coral][(r * 997 | 0) % 4];
                put(x, y, f[4]); put(x + 1, y, f[3]); put(x, y - 1, f[5]); put(x - 1, y, f[4]); put(x, y + 1, t[4]);
            }
        }
    }

    // A água guarda uma "fase" por pixel; girar a paleta faz o rio correr.
    function pintaAgua(y0, y1) {
        cur = 0;
        for (var y = y0; y < y1; y++) {
            var c = rioX[y], w = rioW[y], k = rioK[y];
            for (var x = 0; x < WW; x++) {
                var i = y * WW + x;
                var mar = y - costa(x);
                if (mar > 0) { // mar: ondas paralelas à praia
                    var f = mar * 3.1 + fbm(x / 19, y / 30) * 34 + vnoise(x / 5, y / 3) * 6;
                    wat[i] = 1 + ((f % 64 + 64) % 64 | 0) + (mar < 3 ? 192 : 64);
                    col[i] = P.agua[mar > 22 ? 1 : 2];
                    continue;
                }
                if (y < 70) { // cachoeira: fios verticais que despencam
                    var topo = 10 + fbm(x / 30, 200) * 12;
                    var larg = w + (vnoise(x / 3, y / 13) - 0.5) * 3.4;
                    if (Math.abs(x - c) > larg) continue;
                    if (y < topo - 3) { wat[i] = 1 + (((hash2((x / 3) | 0, 5) * 64 - y * 2) % 64 + 640) % 64 | 0) + 64; continue; }
                    var fio = hash2((x / 1.6) | 0, 9) * 64 + vnoise(x / 2, y / 17) * 16;
                    wat[i] = 1 + (((fio - y * 1.15) % 64 + 640) % 64 | 0) + 128;
                    continue;
                }
                var d = Math.abs(x - c) * k + (fbm(x / 7, y / 7) - 0.5) * 5;
                if (d < w) {
                    var u = (x - c) / w;
                    var raia = Math.floor((u + 1) * w / 2.4);
                    var fase = hash2(raia, 31) * 64 - rioS[y] * 1.15 + vnoise(x / 9, y / 9) * 14;
                    var beira = w - d;
                    var zona = beira < 2.2 ? 192 : beira < 6 ? 64 : 0;
                    if (y < 80 && Math.abs(x - c) < 15 && bayer(x, y) > (y - 70) / 11) zona = 192;   // espuma da queda
                    wat[i] = 1 + (((fase % 64) + 640) % 64 | 0) + zona;
                    col[i] = P.agua[2];
                } else if (d < w + 4) {
                    // barranco: areia clara no alto, linha escura rente à água
                    var a = d - w;
                    if (a < 1.2) col[i] = y < 120 ? P.pedra[0] : P.terra[0];
                    else if (a < 2.6 || bayer(x, y) > 0.5) col[i] = y < 120 ? P.pedra[a < 2.6 ? 3 : 2] : P.areia[a < 2.6 ? 2 : 1];
                }
            }
        }
    }

    function pintaEstrada() {
        cur = 0;
        var dist = new Float32Array(WW * WH).fill(99), R = 9;
        for (var s = 0; s < ESTRADA.length - 1; s++) {
            var p0 = ESTRADA[Math.max(0, s - 1)], p1 = ESTRADA[s], p2 = ESTRADA[s + 1], p3 = ESTRADA[Math.min(ESTRADA.length - 1, s + 2)];
            var len = Math.hypot(p2[0] - p1[0], p2[1] - p1[1]), n = Math.ceil(len / 2);
            for (var k = 0; k <= n; k++) {
                var t = k / n, reta = Math.abs(p1[1] - p2[1]) < 3 || Math.abs(p1[0] - p2[0]) < 3;
                var c = function (a) {
                    if (reta) return lerp(p1[a], p2[a], t);
                    return 0.5 * (2 * p1[a] + (p2[a] - p0[a]) * t + (2 * p0[a] - 5 * p1[a] + 4 * p2[a] - p3[a]) * t * t + (3 * p1[a] - p0[a] - 3 * p2[a] + p3[a]) * t * t * t);
                };
                var X = c(0), Y = c(1);
                for (var dy = -R; dy <= R; dy++) for (var dx = -R; dx <= R; dx++) {
                    var px = (X + dx) | 0, py = (Y + dy) | 0;
                    if (px < 0 || py < 0 || px >= WW || py >= WH) continue;
                    var d = Math.sqrt(dx * dx + dy * dy * 1.25), i = py * WW + px;
                    if (d < dist[i]) dist[i] = d;
                }
            }
        }
        for (var y = 0; y < WH; y++) for (var x = 0; x < WW; x++) {
            i = y * WW + x;
            if (dist[i] > 9 || wat[i] || y > costa(x) - 34) continue;
            var q = dist[i] + (fbm(x / 5, y / 5) - 0.5) * 4.5, b = bayer(x, y);
            if (q > 7 || (q > 5.6 && b > 0.5)) continue;
            var tom = 2.1 + fbm(x / 9 + 7, y / 9) * 1.9 + (b - 0.5) * 0.8;
            if (q > 5) tom = 1;
            col[i] = P.terra[clamp(Math.floor(tom), 0, 4)];
            if (hash2(x, y) > 0.985) { col[i] = P.pedra[4]; if (x + 1 < WW) col[i + 1] = P.pedra[2]; }
        }
    }

    function pintaPontes() {
        for (var p = 0; p < PONTES.length; p++) {
            var y = PONTES[p][0], x0 = PONTES[p][1], x1 = PONTES[p][2];
            cur = 0;
            for (var x = x0; x <= x1; x++) {
                var arco = Math.round(Math.sin((x - x0) / (x1 - x0) * 3.14) * 3);
                for (var j = -9; j <= 8; j++) {
                    var yy = y + j - arco, c;
                    if (x % 5 === 0) c = P.madeira[1];
                    else c = P.madeira[((x / 5) | 0) % 3 === 0 ? 4 : 3];
                    if (j > 5) c = P.madeira[j === 8 ? 0 : 1];
                    put(x, yy, c);
                }
                // sombra da ponte na água
                for (j = 9; j < 13; j++) {
                    var ii = (y + j - arco + 0) * WW + x;
                    if (wat[ii]) { wat[ii] = 0; col[ii] = P.agua[0]; }
                }
            }
            // guarda-corpos: o de trás e o da frente
            for (var s = 0; s < 2; s++) {
                cur = s ? y + 9 : y - 8;
                for (x = x0; x <= x1; x++) {
                    arco = Math.round(Math.sin((x - x0) / (x1 - x0) * 3.14) * 3);
                    var base = (s ? y + 7 : y - 9) - arco;
                    put(x, base - 5, P.madeira[5]); put(x, base - 4, P.madeira[2]);
                    if ((x - x0) % 11 < 2) for (j = -7; j <= 0; j++) put(x, base + j, (x - x0) % 11 ? P.madeira[1] : P.madeira[4]);
                }
            }
        }
    }

    function livre(x, y, r) { // sem água, estrada, construção ou outra árvore por perto
        for (var a = 0; a < 8; a++) {
            var X = (x + Math.cos(a * 0.785) * r) | 0, Y = (y + Math.sin(a * 0.785) * r * 0.7) | 0;
            if (X < 0 || Y < 0 || X >= WW || Y >= WH) continue;
            if (reserva[(Y >> 2) * (WW >> 2) + (X >> 2)]) return false;
        }
        return !reserva[(y >> 2) * (WW >> 2) + (x >> 2)];
    }
    var reserva;
    function reservar(x, y, w, h) {
        for (var j = y >> 2; j <= (y + h) >> 2; j++) for (var i = x >> 2; i <= (x + w) >> 2; i++)
            if (i >= 0 && j >= 0 && i < WW >> 2 && j < WH >> 2) reserva[j * (WW >> 2) + i] = 1;
    }

    // O mundo é montado em tarefas curtas (ver construir). Tudo que tem altura
    // entra numa fila ordenada pela base: o que está mais embaixo na tela é
    // pintado por cima.
    var fila = [], via;
    function add(by, fn) { fila.push([by, fn]); }

    function tarefas() {
        var T = [], y;
        T.push(function () {
            var n = WW * WH;
            col = new Int32Array(n); dep = new Uint16Array(n); wat = new Uint16Array(n);
            blk = new Uint8Array(GW * GH); via = new Uint8Array(GW * GH);
            reserva = new Uint8Array((WW >> 2) * (WH >> 2));
        });
        for (y = 0; y < WH; y += 48) (function (a) { T.push(function () { pintaTerreno(a, Math.min(WH, a + 48)); }); })(y);
        T.push(pintaTufos);
        for (y = 0; y < WH; y += 76) (function (a) { T.push(function () { pintaAgua(a, Math.min(WH, a + 76)); }); })(y);
        T.push(pintaEstrada, pintaPontes, function () {
            pier(174, 216, 700);
            [[142, 646, 3], [150, 652, 2], [164, 404, 3], [196, 582, 3], [146, 316, 2], [188, 712, 3], [182, 340, 2]].forEach(function (v) { vitoria(v[0], v[1], v[2]); });
        }, reservas, planta);
        T.push(function () {
            fila.sort(function (a, b) { return a[0] - b[0]; });
            // os objetos entram na lista de tarefas logo depois desta
            var lotes = [];
            for (var i = 0; i < fila.length; i += 9) (function (l) {
                lotes.push(function () { l.forEach(function (f) { f[1](); }); });
            })(fila.slice(i, i + 9));
            Array.prototype.splice.apply(T, [T.indexOf(colisao), 0].concat(lotes));
        });
        T.push(colisao);
        for (var k = 0; k < 4; k++) (function (n) { T.push(function () { preparaNiveis(n); }); })(k);
        T.push(compilaTudo);
        return T;
    }

    // onde não pode nascer árvore
    function reservas() {
        for (var y = 0; y < WH; y += 4) for (var x = 0; x < WW; x += 4) {
            var i = y * WW + x;
            if (wat[i] || y < 74 || y > costa(x) - 30) reservar(x, y, 1, 1);
            if (Math.abs(x - rioX[y]) * rioK[y] < rioW[y] + 7) reservar(x, y, 1, 1);
        }
        for (var e = 0; e < ESTRADA.length - 1; e++) for (var t = 0; t <= 1; t += 0.05) {
            reservar(lerp(ESTRADA[e][0], ESTRADA[e + 1][0], t) - 11 | 0, lerp(ESTRADA[e][1], ESTRADA[e + 1][1], t) - 8 | 0, 22, 24);
        }
        PONTES.forEach(function (p) { reservar(p[1] - 14, p[0] - 12, p[2] - p[1] + 28, 48); });
        PARADAS.forEach(function (p) { reservar(p.lx - 14, p.ly - 30, 28, 48); });
        reservar(206, 806, 52, 50);
        [[34, 694, 88, 96], [212, 650, 104, 60], [8, 506, 112, 114], [212, 318, 104, 116], [222, 420, 82, 112], [20, 216, 104, 118], [168, 106, 118, 124]]
            .forEach(function (r) { reservar(r[0], r[1], r[2], r[3]); });
    }

    function planta() {
        add(762, function () { pintaDasa(76, 762); });
        add(676, function () { pintaSodexo(262, 676); });
        add(724, function () { barco(148, 716); });
        add(588, function () { pintaConsulta(66, 588); });
        add(408, function () { pintaD4(262, 408); });
        add(528, function () { portao(262, 528, 1); });
        add(490, function () { portao(262, 490, 2); });
        add(452, function () { portao(262, 452, 3); });
        add(304, function () { pintaMandic(72, 304); });
        add(200, function () { pintaBF(232, 200); });
        add(846, function () { jangada(232, 846); });
        PARADAS.forEach(function (p) { add(p.ly, function () { poste(p.lx, p.ly); block(p.lx - 2, p.ly - 5, 4, 5); }); });

        // pedras no rio e na nascente
        [[150, 96, 5], [186, 92, 6], [172, 104, 4], [151, 160, 4], [168, 232, 4], [146, 344, 5], [186, 432, 4], [150, 486, 5], [186, 604, 5], [140, 660, 6], [186, 806, 5]]
            .forEach(function (r, k) { add(r[1], function () { pedra(r[0], r[1], r[2], k * 7); }); });

        // vegetação por altitude: primeiro as árvores, depois o que cabe nos vãos
        for (var k = 0; k < 1500; k++) {
            var vx = 6 + hash2(k, 1) * (WW - 12) | 0, vy = 92 + hash2(1, k) * (WH - 150) | 0;
            var miudo = k > 700, borda = Math.min(vx, WW - vx) < 26;
            if (!livre(vx, vy, miudo ? 5 : borda ? 8 : 11)) continue;
            reservar(vx - (miudo ? 6 : 10), vy - 6, miudo ? 12 : 20, miudo ? 9 : 14);
            (function (x, y, k, miudo) {
                var q = hash2(k, 5);
                add(y, function () {
                    if (miudo) {
                        if (q < 0.42) return arbusto(x, y, q < 0.08 ? P.ipeRosa : q < 0.13 ? P.ipeAmarelo : P.mata, k);
                        if (q < 0.58) return pedra(x, y, 3 + q * 4, k);
                        return canteiro(x, y, k);
                    }
                    if (y > costa(x) - 74) return coqueiro(x, y, k, q > 0.5 ? 1 : -1);
                    if (y < 250) return q < 0.78 ? araucaria(x, y, k, 0.9 + q * 0.25) : arbusto(x, y, P.mata, k);
                    if (q < 0.17) return ipe(x, y, P.ipeRosa, k, 0.9 + q);
                    if (q < 0.33) return ipe(x, y, P.ipeAmarelo, k, 0.75 + q);
                    if (q < 0.78) return ipe(x, y, P.mata, k, 0.8 + q * 0.4);
                    return arbusto(x, y, q > 0.92 ? P.ipeRosa : P.mata, k);
                });
            })(vx, vy, k, miudo);
        }
    }

    // moita de flores do campo
    function canteiro(x, y, k) {
        cur = 0;
        var f = [P.ipeRosa, P.ouro, P.cal, P.coral, P.roxo][k % 5];
        for (var i = 0; i < 9; i++) {
            var fx = x + (hash2(k, i) - 0.5) * 16, fy = y + (hash2(i, k) - 0.5) * 9;
            put(fx, fy + 1, P.grama[4]); put(fx, fy + 2, P.grama[1]);
            put(fx, fy, f[3]); put(fx + 1, fy, f[4]); put(fx, fy - 1, f[4]); put(fx + 1, fy - 1, f[5]);
        }
    }

    // colisão: água, serra e mar (as pontes e o píer continuam livres)
    function colisao() {
        for (var gy = 0; gy < GH; gy++) for (var gx = 0; gx < GW; gx++) {
            var X = gx * CELL + 4, Y = gy * CELL + 4, molhado = 0;
            for (var q = 0; q < 4; q++) if (wat[(Y + (q & 1 ? 2 : -2)) * WW + X + (q & 2 ? 2 : -2)]) molhado++;
            if (molhado > 1 || Y < pe(X) + 8 || Y > costa(X) - 4) blk[gy * GW + gx] = 1;
        }
        PONTES.forEach(function (p) {
            for (var x = p[1] - 6; x <= p[2] + 6; x += 4) for (var y = p[0] - 6; y <= p[0] + 3; y += 3) { blk[celula(x, y)] = 0; via[celula(x, y)] = 1; }
        });
        for (var e = 0; e < ESTRADA.length - 1; e++) for (var t = 0; t <= 1; t += 0.04) {
            var c = celula(lerp(ESTRADA[e][0], ESTRADA[e + 1][0], t), lerp(ESTRADA[e][1], ESTRADA[e + 1][1], t) - 2);
            via[c] = 1;
        }
        for (var bx = 0; bx < GW; bx++) { blk[bx] = 1; blk[(GH - 1) * GW + bx] = 1; }
        for (var by = 0; by < GH; by++) { blk[by * GW] = 1; blk[by * GW + GW - 1] = 1; }
    }

    /* ========================================================
       Elenco: mapas de caracteres ('.' é transparente)
       ======================================================== */
    var TINTA = {
        K: '#120d24', H: '#2f2650', h: '#64589a', S: '#f4b98c', s: '#cb8264', W: '#eefaff',
        C: '#e4533f', c: '#9c2f49', L: '#ff8f62', Y: '#ffc04f', y: '#c77a26',
        P: '#465698', p: '#2a3468', B: '#94603c', b: '#54332e',
        V: '#e08c3e', v: '#8a4526', N: '#f7ead0', n: '#b9a184',
        A: '#a06a45', a: '#7a4c35', q: '#c99163', e: '#4d2e28',
        R: '#ff6d8a', r: '#b9315f', G: '#ffd970', g: '#f7b538', M: '#ffffff'
    };

    var BONECO = {
        frente: [
            '......KKKK......',
            '....KKhhhHKK....',
            '...KhhHHHHHHK...',
            '...KhHHHHHHHK...',
            '...KHHHSSHHHK...',
            '...KHSSSSSSHK...',
            '...KKKKSSKKKK...',
            '...SKWKKKKWKS...',
            '...KKKKSSKKKK...',
            '....KSSSSSsK....',
            '....KKSssSKK....',
            '...KYYYYYYYyK...',
            '..KLCyYYYyCCcK..',
            '..KLCCCyCCCCcK..',
            '..KLKCCCCCCKcK..',
            '..KSKCCCCCCKsK..',
            '...KKcccccccK...',
            '....KPPKKPPK....',
            '....KPpKKPpK....',
            '....KBbKKBbK....'
        ],
        frenteA: [
            '......KKKK......',
            '....KKhhhHKK....',
            '...KhhHHHHHHK...',
            '...KhHHHHHHHK...',
            '...KHHHSSHHHK...',
            '...KHSSSSSSHK...',
            '...KKKKSSKKKK...',
            '...SKWKKKKWKS...',
            '...KKKKSSKKKK...',
            '....KSSSSSsK....',
            '....KKSssSKK....',
            '...KYYYYYYYyK...',
            '..KLCyYYYyCCcK..',
            '.KLLCCCyCCCCcK..',
            '.KSKKCCCCCCKcK..',
            '..K.KCCCCCCKsK..',
            '....KccccccKK...',
            '....KPPKKPpK....',
            '....KPpKKBbK....',
            '....KBbK.KK.....'
        ],
        frenteB: [
            '......KKKK......',
            '....KKhhhHKK....',
            '...KhhHHHHHHK...',
            '...KhHHHHHHHK...',
            '...KHHHSSHHHK...',
            '...KHSSSSSSHK...',
            '...KKKKSSKKKK...',
            '...SKWKKKKWKS...',
            '...KKKKSSKKKK...',
            '....KSSSSSsK....',
            '....KKSssSKK....',
            '...KYYYYYYYyK...',
            '..KLCyYYYyCCcK..',
            '..KLCCCyCCCCccK.',
            '..KLKCCCCCCKKsK.',
            '..KSKCCCCCCK.K..',
            '...KKccccccK....',
            '....KPpKKPPK....',
            '....KBbKKPpK....',
            '.....KK.KBbK....'
        ],
        costas: [
            '......KKKK......',
            '....KKhhhHKK....',
            '...KhhhHHHHHK...',
            '...KhHHHHHHHK...',
            '...KhHHHHHHHK...',
            '...KHHHHHHHHK...',
            '...KHHHHHHHHK...',
            '...SHHHHHHHHS...',
            '...KHHHHHHHHK...',
            '....KHHHHHHK....',
            '....KKsSSsKK....',
            '...KYYYKKYYyK...',
            '..KLCCKvVKCCcK..',
            '..KLCCKvVKCCcK..',
            '..KLKKvVVvKKcK..',
            '..KSKKvVVvKKsK..',
            '...KKvVVVVvKK...',
            '....KvVVVVvK....',
            '....KPKKKKpK....',
            '....KBbKKBbK....'
        ],
        costasA: [
            '......KKKK......',
            '....KKhhhHKK....',
            '...KhhhHHHHHK...',
            '...KhHHHHHHHK...',
            '...KhHHHHHHHK...',
            '...KHHHHHHHHK...',
            '...KHHHHHHHHK...',
            '...SHHHHHHHHS...',
            '...KHHHHHHHHK...',
            '....KHHHHHHK....',
            '....KKsSSsKK....',
            '...KYYYKKYYyK...',
            '..KLCCKvVKCCcK..',
            '.KLLCCKvVKCCcK..',
            '.KSKKKvVVvKKcK..',
            '..K.KKvVVvKKsK..',
            '....KvVVVVvKK...',
            '....KvVVVVvK....',
            '....KPpKKBbK....',
            '....KBbK.KK.....'
        ],
        costasB: [
            '......KKKK......',
            '....KKhhhHKK....',
            '...KhhhHHHHHK...',
            '...KhHHHHHHHK...',
            '...KhHHHHHHHK...',
            '...KHHHHHHHHK...',
            '...KHHHHHHHHK...',
            '...SHHHHHHHHS...',
            '...KHHHHHHHHK...',
            '....KHHHHHHK....',
            '....KKsSSsKK....',
            '...KYYYKKYYyK...',
            '..KLCCKvVKCCcK..',
            '..KLCCKvVKCCccK.',
            '..KLKKvVVvKKKsK.',
            '..KSKKvVVvKK.K..',
            '...KKvVVVVvK....',
            '....KvVVVVvK....',
            '....KBbKKPpK....',
            '.....KK.KBbK....'
        ],
        lado: [
            '.....KKKKK......',
            '....KhhhHHKK....',
            '...KhhHHHHHHK...',
            '...KhHHHHHHHK...',
            '...KHHHHHHSSK...',
            '...KHHHHSSSSK...',
            '...KHHHSSKKKK...',
            '...KHHKKKKWKK...',
            '...KHHsSSKKKSK..',
            '....KKSSSSSSK...',
            '.....KSSSsKK....',
            '....KYYYYYyK....',
            '..KKKCyYYCCK....',
            '.KvVKLCCCCcK....',
            '.KvVKLCCCCcK....',
            '.KvVVKCSSCcK....',
            '..KVVKccccK.....',
            '...KKKPPpK......',
            '....KPPPpK......',
            '....KBBbbK......'
        ],
        ladoA: [
            '.....KKKKK......',
            '....KhhhHHKK....',
            '...KhhHHHHHHK...',
            '...KhHHHHHHHK...',
            '...KHHHHHHSSK...',
            '...KHHHHSSSSK...',
            '...KHHHSSKKKK...',
            '...KHHKKKKWKK...',
            '...KHHsSSKKKSK..',
            '....KKSSSSSSK...',
            '.....KSSSsKK....',
            '....KYYYYYyK....',
            '..KKKCyYYCCK....',
            '.KvVKLCCCCCcK...',
            '.KvVKLCCCKKSK...',
            '.KvVVKCCCcKKK...',
            '..KVVKccccK.....',
            '...KKPPKPPpK....',
            '...KPpK.KPpK....',
            '...KBbK.KBbbK...'
        ],
        ladoB: [
            '.....KKKKK......',
            '....KhhhHHKK....',
            '...KhhHHHHHHK...',
            '...KhHHHHHHHK...',
            '...KHHHHHHSSK...',
            '...KHHHHSSSSK...',
            '...KHHHSSKKKK...',
            '...KHHKKKKWKK...',
            '...KHHsSSKKKSK..',
            '....KKSSSSSSK...',
            '.....KSSSsKK....',
            '....KYYYYYyK....',
            '..KKKCyYYCCK....',
            '.KvVKLCCCCcK....',
            '.KvVKSCCCCcK....',
            '.KvVVKKCCCcK....',
            '..KVVKccccK.....',
            '...KKKPpPpK.....',
            '....KpKBbK......',
            '....KbbKK.......'
        ],
        // tocando: o arco vai e volta
        tocaA: [
            '......KKKK......',
            '....KKhhhHKK....',
            '...KhhHHHHHHK...',
            '...KhHHHHHHHK...',
            '...KHHHSSHHHK...',
            '...KHSSSSSSHK...',
            '...KKKKSSKKKK...',
            '...SKWKKKKWKS...',
            '...KKKKSSKKKK...',
            'KKK.KSSSSSsK....',
            'KvVKKKVVKKKK....',
            '.KvVvVVVVyyK....',
            '..KSvVvVVKCcK...',
            '..KKKVVVNKKcK...',
            '..KLCKNNKCCcK...',
            '...KNNKCCCSsK...',
            '..NNKKcccKKK....',
            '....KPPKKPPK....',
            '....KPpKKPpK....',
            '....KBbKKBbK....'
        ],
        tocaB: [
            '......KKKK......',
            '....KKhhhHKK....',
            '...KhhHHHHHHK...',
            '...KhHHHHHHHK...',
            '...KHHHSSHHHK...',
            '...KHSSSSSSHK...',
            '...KKKKSSKKKK...',
            '...SKWKKKKWKS...',
            '...KKKKSSKKKK...',
            'KKK.KSSSSSsK....',
            'KvVKKKVVKKKKNN..',
            '.KvVvVVVVyNNK...',
            '..KSvVvVNNCCSK..',
            '..KKKVNNVKCKsK..',
            '..KLCNKKKCCcK...',
            '..KLKCCCCCCcK...',
            '...KKccccccK....',
            '....KPPKKPPK....',
            '....KPpKKPpK....',
            '....KBbKKBbK....'
        ],
        // braços para cima
        viva: [
            '......KKKK......',
            '....KKhhhHKK....',
            '...KhhHHHHHHK...',
            '...KhHHHHHHHK...',
            '...KHHHSSHHHK...',
            'KKKKHSSSSSSHKKKK',
            'KSSKKKKSSKKKKSSK',
            'KSKSKWKKKKWKSKsK',
            'KLKKKKKSSKKKKKcK',
            'KLLKKSSSSSsKKCcK',
            '.KLLKKSssSKKCcK.',
            '..KLYYYYYYYyCK..',
            '...KCyYYYyCcK...',
            '....KCCyCCcK....',
            '....KCCCCCcK....',
            '....KCCCCCcK....',
            '....KccccccK....',
            '....KPPKKPPK....',
            '....KPpKKPpK....',
            '....KBbKKBbK....'
        ]
    };

    // Capivara: de lado (olhando para a direita), em dois quadros, e deitada
    var BICHO = {
        capiA: [
            '...............KK.KK..',
            '..............KqKKqK..',
            '....KKKKKKKK.KAqqqqKK.',
            '..KKqqqqqqqqKAqqqqqqqK',
            '.KqqAAAAAAAAAAqKqqqqqK',
            'KqAAAAAAAAAAAAAAqqqKAK',
            'KAAAAAAAAAAAAAAAAqqqaK',
            'KAAAAAAAAAAAAAAAAAaaK.',
            'KaAAAAAAAAAAAAAaKKKK..',
            'KaaAAAAAAAAAAaaK......',
            '.KaaaaaaaaaaaaK.......',
            '.KaaKKKKKKKaaaK.......',
            '..KeK.....KeKeK.......',
            '..KKK.....KKKKK.......'
        ],
        capiB: [
            '...............KK.KK..',
            '..............KqKKqK..',
            '....KKKKKKKK.KAqqqqKK.',
            '..KKqqqqqqqqKAqqqqqqqK',
            '.KqqAAAAAAAAAAqKqqqqqK',
            'KqAAAAAAAAAAAAAAqqqKAK',
            'KAAAAAAAAAAAAAAAAqqqaK',
            'KAAAAAAAAAAAAAAAAAaaK.',
            'KaAAAAAAAAAAAAAaKKKK..',
            'KaaAAAAAAAAAAaaK......',
            '.KaaaaaaaaaaaaK.......',
            '.KaaaKKKKKKKaaK.......',
            '.KeKeK.....KeK........',
            '.KKKKK.....KKK........'
        ],
        capiC: [ // olhos fechados: ouvindo música
            '......................',
            '......................',
            '...............KK.KK..',
            '..............KqKKqK..',
            '....KKKKKKKK.KAqqqqKK.',
            '..KKqqqqqqqqKAqqqqqqqK',
            '.KqqAAAAAAAAAAKKqqqqqK',
            'KqAAAAAAAAAAAAAAqqqKAK',
            'KAAAAAAAAAAAAAAAAqqqaK',
            'KAAAAAAAAAAAAAAAAAaaK.',
            'KaAAAAAAAAAAAAAaKKKK..',
            'KaaAAAAAAAAAAaaaK.....',
            '.KaaaaaaaaaaaaaeeK....',
            '..KKKKKKKKKKKKKKK.....'
        ],
        bugA: [
            'K.....K',
            '.K.K.K.',
            '..KRK..',
            'KKRrRKK',
            '.KRKRK.',
            'KKRrRKK',
            '..KKK..'
        ],
        bugB: [
            '.K...K.',
            '..KKK..',
            'K.KRK.K',
            '.KRrRK.',
            'KKRKRKK',
            '.KRrRK.',
            'K.KKK.K'
        ],
        nota: [
            '..MMM',
            '..M.M',
            '..M..',
            'MMM..',
            'MMM..'
        ],
        nota2: [
            '..MMMMM',
            '..M...M',
            '..M...M',
            'MMM.MMM',
            'MMM.MMM'
        ],
        coracao: [
            '.RR.RR.',
            'RRRRRRr',
            'RRRRRRr',
            '.RRRRr.',
            '..RRr..',
            '...r...'
        ]
    };

    /* ========================================================
       Luz: cada pixel existe em quatro níveis (apagado, penumbra,
       cor, lume) e o pontilhado de Bayer decide qual aparece.
       Apagado é preto e branco, como o resto do site.
       ======================================================== */
    var niv = null, aguaNiv = null;

    function abgr(r, g, b) {
        return (255 << 24 | clamp(b, 0, 255) << 16 | clamp(g, 0, 255) << 8 | clamp(r, 0, 255)) >>> 0;
    }
    function tom(c, n) {
        var r = c >> 16 & 255, g = c >> 8 & 255, b = c & 255;
        var l = r * 0.3 + g * 0.59 + b * 0.11;
        if (n === 0) return abgr(l * 0.46 + 6, l * 0.48 + 7, l * 0.52 + 10);
        if (n === 1) return abgr(r * 0.44 + l * 0.2, g * 0.44 + l * 0.2, b * 0.48 + l * 0.22);
        if (n === 2) return abgr(r, g, b);
        return abgr(r * 1.14 + 18, g * 1.05 + 9, b * 0.92);
    }
    function aguaCor(z, f) {
        var A = P.agua;
        if (z === 0) return f < 2 ? A[5] : f < 5 ? A[4] : f < 14 ? A[3] : f < 38 ? A[2] : A[1];
        if (z === 1) return f < 3 ? A[6] : f < 9 ? A[5] : f < 22 ? A[4] : f < 44 ? A[3] : A[2];
        if (z === 2) return f % 32 < 5 ? A[6] : f % 32 < 12 ? A[5] : f % 32 < 20 ? A[4] : A[3];
        return f < 18 ? A[6] : f < 40 ? A[5] : A[4];
    }
    // apagada, a água é quase lisa: só os brilhos aparecem correndo
    var AGUA_APAGADA = ['#0b0e14', '#10141c', '#131823', '#1a212e', '#3d495c', '#8494ab', '#cfdae8'].map(function (h) {
        var c = rgb(h); return abgr(c >> 16 & 255, c >> 8 & 255, c & 255);
    });
    function preparaNiveis(k) {
        if (!niv) {
            niv = []; aguaNiv = [];
            for (var n = 0; n < 4; n++) {
                niv.push(new Uint32Array(WW * WH));
                var a = new Uint32Array(256);
                for (var f = 0; f < 256; f++) {
                    var cor = aguaCor(f >> 6, f & 63);
                    a[f] = n ? tom(cor, n) : AGUA_APAGADA[P.agua.indexOf(cor)];
                }
                aguaNiv.push(a);
            }
        }
        var alvo = niv[k];
        for (var i = 0; i < alvo.length; i++) alvo[i] = tom(col[i], k);
    }

    // ── Construção em fatias, para nunca travar a rolagem ────
    var pronto = false, esperando = [], construindo = false;
    function construir(fn) {
        if (pronto) { fn(); return; }
        esperando.push(fn);
        if (construindo) return;
        construindo = true;
        var T = tarefas(), i = 0;
        (function fatia() {
            var t0 = performance.now();
            while (i < T.length && performance.now() - t0 < 9) T[i++]();
            if (i < T.length) { setTimeout(fatia, 4); return; }
            pronto = true;
            esperando.forEach(function (f) { f(); });
            esperando = [];
        })();
    }

    // ── Sprites ──────────────────────────────────────────────
    function compila(linhas, cores) {
        var w = linhas[0].length, h = linhas.length;
        var s = { w: w, h: h, cor: new Uint32Array(w * h), cinza: new Uint32Array(w * h) };
        for (var y = 0; y < h; y++) for (var x = 0; x < w; x++) {
            var c = (cores || TINTA)[linhas[y].charAt(x)];
            if (!c) continue;
            c = typeof c === 'string' ? rgb(c) : c;
            s.cor[y * w + x] = tom(c, 2);
            s.cinza[y * w + x] = tom(c, 0);
        }
        return s;
    }
    // contorno escuro de 1 px, para o sprite aparecer em cima de qualquer fundo
    function contorna(m) {
        var h = m.length, w = m[0].length, o = [];
        var cheio = function (x, y) { return y >= 0 && y < h && x >= 0 && x < w && m[y].charAt(x) !== '.'; };
        for (var y = -1; y <= h; y++) {
            var l = '';
            for (var x = -1; x <= w; x++) l += cheio(x, y) ? m[y].charAt(x) : cheio(x - 1, y) || cheio(x + 1, y) || cheio(x, y - 1) || cheio(x, y + 1) ? 'K' : '.';
            o.push(l);
        }
        return o;
    }
    var S = {};
    function compilaTudo() {
        if (S.frente) return;
        var k;
        for (k in BONECO) S[k] = compila(BONECO[k]);
        for (k in BICHO) S[k] = compila(/^(nota|cora)/.test(k) ? contorna(BICHO[k]) : BICHO[k]);
        S.aceso = compila(['.ggggg.', 'gGMMMGg', 'gMMMMMg', 'gMMMMMg', 'gMMMMGg', 'gGMMGGg', '.ggggg.']);
        S.nuvem = compila(['....WWWW......', '..WWWWWWWW....', '.WWWWWWWWWWW..', 'WWWWWWWWWWWWW.', 'WWWWWWWWWWWWWW', '.nnnnnnnnnnnn.'],
            { W: P.cal[4], n: P.cal[2] });
        S.moeda = compila(['.gg.', 'gGGy', 'gGGy', '.yy.'], { g: P.ouro[4], G: P.ouro[5], y: P.ouro[2] });
    }

    // Desenha um sprite nas coordenadas do mundo, respeitando o que está na frente.
    function carimba(v, s, x, y, base, espelho, apagado) {
        var px = apagado ? s.cinza : s.cor, out = v.out;
        x = Math.round(x); y = Math.round(y);
        for (var j = 0; j < s.h; j++) {
            var Y = y + j - v.cy;
            if (Y < 0 || Y >= v.h || y + j < 0 || y + j >= WH) continue;
            for (var i = 0; i < s.w; i++) {
                var c = px[j * s.w + (espelho ? s.w - 1 - i : i)];
                if (!c) continue;
                var X = x + i - v.cx;
                if (X < 0 || X >= v.w) continue;
                if (base < 9999 && dep[(y + j) * WW + x + i] > base) continue;
                out[Y * v.w + X] = c;
            }
        }
    }
    function ponto(v, x, y, c, base) {
        x = Math.round(x); y = Math.round(y);
        var X = x - v.cx, Y = y - v.cy;
        if (X < 0 || Y < 0 || X >= v.w || Y >= v.h) return;
        if (base < 9999 && dep[y * WW + x] > base) return;
        var j = Y * v.w + X;
        v.out[j] = tom(c, v.luz[j] < 0.2 ? 0 : 2);
    }
    function sombraMovel(v, x, y, rx) {
        for (var j = -2; j <= 1; j++) for (var i = -rx; i <= rx; i++) {
            if ((i * i) / (rx * rx) + (j * j) / 5 > 1) continue;
            var X = Math.round(x) + i - v.cx, Y = Math.round(y) + j - v.cy;
            if (X < 0 || Y < 0 || X >= v.w || Y >= v.h) continue;
            var k = Y * v.w + X;
            v.out[k] = (v.out[k] >>> 1 & 0x7f7f7f | 0xff000000) >>> 0;
        }
    }

    // ── Vista: um canvas pequeno, ampliado em pixels inteiros ──
    function criaVista(canvas, alvo) {
        var v = { canvas: canvas, ctx: canvas.getContext('2d'), w: 0, h: 0, cx: 0, cy: 0, k: 1, css: 1 };
        v.mede = function (cssW, cssH) {
            var dpr = window.devicePixelRatio || 1;
            var k = Math.max(1, Math.round(cssW * dpr / alvo));
            var w = Math.min(WW, Math.ceil(cssW * dpr / k)), h = Math.min(WH, Math.ceil(cssH * dpr / k));
            v.css = k / dpr;
            if (w === v.w && h === v.h) return;
            v.w = canvas.width = w; v.h = canvas.height = h;
            canvas.style.width = w * v.css + 'px';
            canvas.style.height = h * v.css + 'px';
            v.img = v.ctx.createImageData(w, h);
            v.out = new Uint32Array(v.img.data.buffer);
            v.luz = new Float32Array(w * h);
        };
        return v;
    }
    var BN = BAYER.map(function (b) { return ((b + 0.5) / 16 - 0.5) * 0.36; });

    function soma(v, lx, ly, r, k) {
        var x0 = Math.max(0, Math.floor(lx - v.cx - r)), x1 = Math.min(v.w - 1, Math.ceil(lx - v.cx + r));
        var ry = r / 1.12, y0 = Math.max(0, Math.floor(ly - v.cy - ry)), y1 = Math.min(v.h - 1, Math.ceil(ly - v.cy + ry));
        var r2 = r * r;
        for (var y = y0; y <= y1; y++) {
            var dy = (y + v.cy - ly) * 1.12, dy2 = dy * dy;
            for (var x = x0; x <= x1; x++) {
                var dx = x + v.cx - lx, d = dx * dx + dy2;
                if (d >= r2) continue;
                var l = k * (1 - d / r2), j = y * v.w + x;
                if (l > v.luz[j]) v.luz[j] = l;
            }
        }
    }
    function fundo(v, t) {
        var w = v.w, h = v.h, out = v.out, luz = v.luz, j = 0;
        var dz = [t * 26 | 0, t * 26 | 0, t * 74 | 0, t * 15 | 0];
        for (var y = 0; y < h; y++) {
            var i = (y + v.cy) * WW + v.cx, by = ((y + v.cy) & 3) << 2;
            for (var x = 0; x < w; x++, i++, j++) {
                var l = luz[j] + BN[by | ((x + v.cx) & 3)];
                var n = l < 0.2 ? 0 : l < 0.42 ? 1 : l < 1.05 ? 2 : 3;
                var a = wat[i];
                if (a) { a--; out[j] = aguaNiv[n][(a & 192) | ((a + dz[a >> 6]) & 63)]; }
                else out[j] = niv[n][i];
            }
        }
    }
    // halo em volta de um globo aceso
    function halo(v, x, y, r) {
        var a = tom(LUME, 2) >>> 1 & 0x7f7f7f;
        for (var j = -r; j <= r; j++) for (var i = -r; i <= r; i++) {
            var q = 1 - Math.sqrt(i * i + j * j) / r;
            var X = Math.round(x) + i - v.cx, Y = Math.round(y) + j - v.cy;
            if (q <= 0 || X < 0 || Y < 0 || X >= v.w || Y >= v.h) continue;
            if (q * 0.85 < bayer(X + v.cx, Y + v.cy)) continue;
            var k = Y * v.w + X;
            v.out[k] = ((v.out[k] >>> 1 & 0x7f7f7f) + a | 0xff000000) >>> 0;
        }
    }

    // ── Caminhos: Dijkstra na malha de 8 px, preferindo a estrada ──
    function celula(x, y) { return clamp(y >> 3, 0, GH - 1) * GW + clamp(x >> 3, 0, GW - 1); }
    function livreEm(x, y) {
        return !blk[celula(x - 3, y - 1)] && !blk[celula(x + 3, y - 1)] && !blk[celula(x - 3, y - 4)] && !blk[celula(x + 3, y - 4)];
    }
    // dentro d'água ou de um prédio: devolve a célula livre mais próxima
    function maisPerto(c) {
        if (!blk[c]) return c;
        var bd = 1e9, bc = c, fx = c % GW, fy = c / GW | 0;
        for (var i = 0; i < blk.length; i++) if (!blk[i]) {
            var dx = i % GW - fx, dy = (i / GW | 0) - fy, d = dx * dx + dy * dy * 1.4;
            if (d < bd) { bd = d; bc = i; }
        }
        return bc;
    }
    function rota(x0, y0, x1, y1) {
        var n = GW * GH, ini = maisPerto(celula(x0, y0 - 2)), fim = maisPerto(celula(x1, y1 - 2));
        var custo = new Float32Array(n).fill(1e9), pai = new Int32Array(n).fill(-1);
        var baldes = [[ini]], b = 0;
        custo[ini] = 0;
        while (b < baldes.length) {
            var fila = baldes[b];
            if (!fila || !fila.length) { b++; continue; }
            var c = fila.pop();
            if (custo[c] < b / 4 - 0.26) continue;
            if (c === fim) break;
            var cx = c % GW, cy = c / GW | 0;
            for (var dy = -1; dy <= 1; dy++) for (var dx = -1; dx <= 1; dx++) {
                if (!dx && !dy) continue;
                var nx = cx + dx, ny = cy + dy, m = ny * GW + nx;
                if (nx < 0 || ny < 0 || nx >= GW || ny >= GH || (blk[m] && m !== fim)) continue;
                if (dx && dy && (blk[cy * GW + nx] || blk[ny * GW + cx])) continue;
                var q = custo[c] + (dx && dy ? 1.42 : 1) * (via[m] ? 1 : 2.6);
                if (q < custo[m] - 0.001) {
                    custo[m] = q; pai[m] = c;
                    var k = Math.floor(q * 4);
                    (baldes[k] = baldes[k] || []).push(m);
                }
            }
        }
        if (pai[fim] < 0 && fim !== ini) return [];
        var cam = [];
        for (c = fim; c !== ini && c >= 0; c = pai[c]) cam.push([(c % GW) * CELL + 4, (c / GW | 0) * CELL + 6]);
        cam.reverse();
        if (!blk[celula(x1, y1 - 2)] && cam.length) cam[cam.length - 1] = [x1, y1];
        return cam;
    }

    /* ========================================================
       Música: J. S. Bach, "Jesus bleibet meine Freude" (BWV 147),
       domínio público. Cada parada guarda uma tercina.
       ======================================================== */
    var TRECHOS = [[67, 69, 71], [71, 74, 72], [72, 76, 74], [74, 79, 78], [79, 74, 71], [67, 69, 71]];
    var MELODIA = [0, 67, 69, 71, 74, 72, 72, 76, 74, 74, 79, 78, 79, 74, 71, 67, 69, 71, 72, 74, 76, 74, 72, 71, 69, 71, 67,
        66, 67, 69, 62, 66, 69, 72, 71, 69, 71, 67, 69, 71, 74, 72, 72, 76, 74, 74, 79, 78, 79, 74, 71, 67, 69, 71,
        64, 74, 72, 71, 69, 67, 62, 67, 66, 67];
    var BAIXO = [43, 43, 45, 47, 43, 43, 48, 47, 45, 50, 42, 50, 43, 43, 45, 47, 43, 43, 48, 50, 50, 43];

    var som = (function () {
        var ctx = null, saida = null, ligado = true;
        function abre() {
            var AC = window.AudioContext || window.webkitAudioContext;
            if (!AC || !ligado) return false;
            try {
                if (!ctx) {
                    ctx = new AC();
                    saida = ctx.createGain();
                    saida.gain.value = 0.11;
                    saida.connect(ctx.destination);
                }
                if (ctx.state === 'suspended') ctx.resume();
                return true;
            } catch (e) { return false; }
        }
        function hz(m) { return 440 * Math.pow(2, (m - 69) / 12); }
        // violino de brinquedo: dente de serra filtrado, com vibrato
        function nota(m, t, dur, vol, tipo) {
            var o = ctx.createOscillator(), g = ctx.createGain(), f = ctx.createBiquadFilter();
            o.type = tipo || 'sawtooth';
            o.frequency.value = hz(m);
            f.type = 'lowpass'; f.frequency.value = tipo ? 900 : 2600; f.Q.value = 0.8;
            if (!tipo && dur > 0.3) {
                var l = ctx.createOscillator(), lg = ctx.createGain();
                l.frequency.value = 5.6; lg.gain.value = hz(m) * 0.006;
                l.connect(lg); lg.connect(o.frequency); l.start(t + 0.12); l.stop(t + dur + 0.1);
            }
            g.gain.setValueAtTime(0.0001, t);
            g.gain.exponentialRampToValueAtTime(vol, t + 0.03);
            g.gain.setValueAtTime(vol * 0.85, t + dur * 0.6);
            g.gain.exponentialRampToValueAtTime(0.0001, t + dur + 0.08);
            o.connect(f); f.connect(g); g.connect(saida);
            o.start(t); o.stop(t + dur + 0.12);
        }
        return {
            trecho: function (i) {
                if (!abre()) return;
                var t = ctx.currentTime + 0.03, n = TRECHOS[i];
                for (var k = 0; k < n.length; k++) nota(n[k] + 12, t + k * 0.2, k === 2 ? 0.7 : 0.19, 0.5);
                nota(n[0] - 12, t, 1.1, 0.35, 'triangle');
            },
            tudo: function () {
                if (!abre()) return 0;
                var t = ctx.currentTime + 0.08, p = 0.2;
                for (var k = 0; k < MELODIA.length; k++) if (MELODIA[k]) nota(MELODIA[k] + 12, t + k * p, k === MELODIA.length - 1 ? 1.6 : p * 0.96, 0.45);
                for (k = 0; k < BAIXO.length; k++) nota(BAIXO[k], t + k * p * 3, p * 2.7, 0.42, 'triangle');
                return MELODIA.length * p + 1.6;
            },
            solta: function () { // uma nota qualquer do tom, para tocar por tocar
                if (!abre()) return;
                var e = [67, 69, 71, 74, 76, 79, 83], a = e[Math.random() * e.length | 0], t = ctx.currentTime + 0.02;
                nota(a, t, 0.16, 0.4); nota(a + (Math.random() > 0.5 ? 5 : 4), t + 0.17, 0.5, 0.4);
            },
            blip: function (m) { if (abre()) nota(m || 84, ctx.currentTime + 0.01, 0.05, 0.16, 'square'); },
            liga: function (v) { ligado = v; if (!v && ctx && saida) { saida.gain.value = 0; } else if (saida) saida.gain.value = 0.11; },
            ligado: function () { return ligado; }
        };
    })();

    /* ========================================================
       Memória: o que já foi aceso continua aceso na próxima visita
       ======================================================== */
    var memoria = (function () {
        var CHAVE = 'rio-acima', d = { acesas: [], fim: false, som: true };
        try {
            var l = JSON.parse(window.localStorage.getItem(CHAVE));
            if (l && Array.isArray(l.acesas)) {
                d.acesas = l.acesas.filter(function (id) { return PARADAS.some(function (p) { return p.id === id; }); });
                d.fim = !!l.fim && d.acesas.length === PARADAS.length;
                d.som = l.som !== false;
            }
        } catch (e) { /* sem armazenamento, o progresso vale só para esta visita */ }
        return {
            d: d,
            grava: function () { try { window.localStorage.setItem(CHAVE, JSON.stringify(d)); } catch (e) { /* idem */ } },
            zera: function () { d.acesas = []; d.fim = false; this.grava(); }
        };
    })();

    function avisa(nome, detalhe) {
        document.dispatchEvent(new CustomEvent('rio:' + nome, { detail: detalhe || {} }));
    }

    /* ========================================================
       O jogo
       ======================================================== */
    var FICHA = {
        dasa: { nome: 'Grupo DASA', quando: '2018', fala: 'Exame não espera. Por isso a infraestrutura rodava em mais de uma nuvem.' },
        sodexo: { nome: 'Sodexo', quando: '2018 – 2020', fala: 'Porto internacional: chega pagamento e benefício de todo lado. Sistema legado também.' },
        drconsulta: { nome: 'dr.consulta', quando: '2020 – 2021', fala: 'O muro tem motivo. Lá dentro ficam os dados de milhões de pacientes.' },
        d4sign: { nome: 'D4Sign', quando: '2021 – 2025', fala: 'Três portões, três due diligences técnicas. Do outro lado, uma aquisição de R$ 180 milhões.' },
        mandic: { nome: 'São Leopoldo Mandic', quando: '2025 – hoje', fala: 'Aqui se formam médicos e dentistas. Entrei como head de engenharia, dados e IA; hoje sou consultor.' },
        bf: { nome: 'BF Holding', quando: '2024 – hoje', fala: 'O moinho da nascente. Mais de 20 empresas e de R$ 5 bilhões já passaram por essa água.' }
    };
    var CAPIVARA = [
        'A capivara fechou os olhos. É o maior elogio que ela faz.',
        'A capivara não tem opinião sobre microsserviços.',
        'A capivara gostou. Ela costuma gostar.'
    ];

    var jogo = (function () {
        var el, v, tocar, tituloEl, textoEl, restoEl, vivoEl, somEl, pips = [];
        var agora = 0, ultimo = 0, raf = null, visivel = false, ligado = false;
        var cam = { x: 0, y: 0, solta: true }, cobre = 0;
        var g = {
            x: INICIO.px, y: INICIO.py, dir: 'frente', esp: false, passo: 0, anda: false,
            caminho: [], resta: 0, chegar: null, pose: null, poseFim: 0,
            tecla: {}, manual: -1e9, em: null, brilho: {}, onda: 0, marca: null, vagalumes: 0, capiFala: 0
        };
        var bichos = [], bugs = [], notas = [], petalas = [];

        function parada(id) { for (var i = 0; i < PARADAS.length; i++) if (PARADAS[i].id === id) return PARADAS[i]; return null; }
        function acesa(id) { return memoria.d.acesas.indexOf(id) >= 0; }
        function todas() { return memoria.d.acesas.length === PARADAS.length; }
        function dist(x, y) { return Math.hypot(g.x - x, (g.y - y) * 1.15); }

        // ── Fala: caixa de texto com máquina de escrever ─────
        var tDig = null, tFim = null;
        function diz(titulo, texto, dura) {
            clearInterval(tDig); clearTimeout(tFim);
            el.classList.add('tem-fala');
            tituloEl.textContent = titulo || '';
            tituloEl.hidden = !titulo;
            vivoEl.textContent = (titulo ? titulo + '. ' : '') + texto;
            var n = reduceMotion ? texto.length : 0;
            var escreve = function () { textoEl.textContent = texto.slice(0, n); restoEl.textContent = texto.slice(n); };
            escreve();
            if (!reduceMotion) tDig = setInterval(function () {
                n += 1; escreve();
                if (n >= texto.length) clearInterval(tDig);
            }, 24);
            if (dura) tFim = setTimeout(cala, texto.length * 24 + dura);
        }
        function cala() { clearInterval(tDig); clearTimeout(tFim); el.classList.remove('tem-fala'); }

        // ── Movimento ────────────────────────────────────────
        function segue(x, y, fim) {
            g.caminho = rota(g.x, g.y, x, y);
            g.chegar = fim || null; g.indo = null; g.aoChegar = false;
            g.resta = 0;
            var px = g.x, py = g.y;
            g.caminho.forEach(function (p) { g.resta += Math.hypot(p[0] - px, p[1] - py); px = p[0]; py = p[1]; });
            if (!g.caminho.length && fim) { g.chegar = null; fim(); }
        }
        function vira(dx, dy) {
            if (Math.abs(dx) > Math.abs(dy) * 1.15) { g.dir = 'lado'; g.esp = dx < 0; }
            else if (Math.abs(dy) > 0.01) { g.dir = dy < 0 ? 'costas' : 'frente'; g.esp = false; }
        }
        function move(dt) {
            var k = g.tecla, dx = (k.dir ? 1 : 0) - (k.esq ? 1 : 0), dy = (k.baixo ? 1 : 0) - (k.cima ? 1 : 0);
            g.anda = false;
            if (agora < g.poseFim) return;
            g.pose = null;
            if (dx || dy) {
                g.caminho = []; g.chegar = null; g.indo = null; g.aoChegar = false; g.manual = agora;
                var n = Math.hypot(dx, dy), p = 82 * dt / n, ox = g.x, oy = g.y;
                if (livreEm(g.x + dx * p, g.y)) g.x += dx * p;
                if (livreEm(g.x, g.y + dy * p)) g.y += dy * p;
                vira(dx, dy);
                g.anda = true;
                g.passo += Math.max(0.02, Math.hypot(g.x - ox, g.y - oy) / 8);
                return;
            }
            if (!g.caminho.length) return;
            var anda = clamp(g.resta / 0.85, 88, 360) * dt;
            g.anda = true;
            g.passo += Math.min(0.34, anda / 8);
            while (anda > 0 && g.caminho.length) {
                var q = g.caminho[0], ex = q[0] - g.x, ey = q[1] - g.y, d = Math.hypot(ex, ey);
                if (d > 0.4) vira(ex, ey);
                if (d <= anda) { g.x = q[0]; g.y = q[1]; g.caminho.shift(); anda -= d; g.resta -= d; }
                else { g.x += ex / d * anda; g.y += ey / d * anda; g.resta -= anda; anda = 0; }
            }
            if (!g.caminho.length) { g.anda = false; g.dir = 'frente'; if (g.chegar) { var f = g.chegar; g.chegar = null; f(); } }
        }

        function ir(id, sozinho) {
            var p = id === 'nascente' ? NASCENTE : parada(id);
            if (!p || !pronto) { g.pendente = id; return; }
            // quem está andando por conta própria não é puxado pela rolagem; ela espera
            if (sozinho && agora - g.manual < 2500) { g.depois = id; return; }
            g.depois = null;
            if (reduceMotion || (sozinho && !visivel)) {
                g.x = p.px; g.y = p.py; g.caminho = []; g.dir = 'frente'; cam.solta = true;
                verLugar(); if (ligado) quadro(performance.now(), true);
                return;
            }
            segue(p.px, p.py);
            g.indo = g.caminho.length ? id : null;
        }

        // ── Onde o Bruno está ────────────────────────────────
        function verLugar() {
            var id = null;
            PARADAS.forEach(function (p) { if (dist(p.px, p.py) < 30) id = p.id; });
            if (!id && dist(NASCENTE.px, NASCENTE.py) < 26) id = 'nascente';
            if (g.caminho.length) id = null;               // só de passagem não conta como chegada
            if (id === g.em) return;
            g.em = id;
            rotulo();
            if (id) avisa('chegou', { id: id });
            if (id && FICHA[id]) {
                if (acesa(id)) diz(FICHA[id].nome + ' · ' + FICHA[id].quando, FICHA[id].fala);
                else diz(FICHA[id].nome + ' · ' + FICHA[id].quando, 'A lanterna está apagada. Toque o violino para acender.');
            } else if (id === 'nascente') {
                diz('A nascente', todas() ? 'Aqui o rio começa. Falta tocar a música inteira.' : 'Aqui o rio começa. Volte quando as seis lanternas estiverem acesas.');
            } else if (!g.fimAgora) cala();
            if (id && g.aoChegar) { g.aoChegar = false; acao(); }
        }
        function rotulo() {
            var t = 'Tocar violino', chama = false;
            if (g.solo) t = 'Tocando…';
            else if (g.em && FICHA[g.em] && !acesa(g.em)) { t = 'Acender a lanterna'; chama = true; }
            else if (todas() && g.em === 'nascente') { t = memoria.d.fim ? 'Tocar de novo' : 'Tocar a música inteira'; chama = !memoria.d.fim; }
            else if (todas() && !memoria.d.fim) { t = 'Subir até a nascente'; chama = true; }
            tocar.querySelector('span').textContent = t;
            tocar.classList.toggle('chama', chama);
        }
        function placar() {
            pips.forEach(function (p, i) { p.classList.toggle('acesa', acesa(PARADAS[i].id)); });
            el.querySelector('.mapa-placar').setAttribute('aria-label', memoria.d.acesas.length + ' de 6 lanternas acesas');
            el.querySelector('.mapa-zera').hidden = !memoria.d.fim;
        }

        // ── A ação: tocar violino ────────────────────────────
        function solta(n) {
            for (var i = 0; i < n; i++) notas.push({
                x: g.x + (i % 2 ? 6 : -13), y: g.y - 20, vx: (i % 2 ? 1 : -1) * (5 + Math.random() * 15), vy: -17 - Math.random() * 12,
                t: -i * 0.24, s: i % 3 ? 'nota' : 'nota2'
            });
        }
        function acao() {
            if (!pronto || agora < g.poseFim) return;
            if (todas() && !memoria.d.fim && g.em !== 'nascente' && g.indo !== 'nascente') { ir('nascente'); return; }
            if (g.caminho.length && g.indo) { g.aoChegar = true; return; }   // apertou no caminho: toca ao chegar
            g.caminho = []; g.chegar = null;
            g.pose = 'toca'; g.dir = 'frente';
            g.poseFim = agora + 1100;
            if (todas() && g.em === 'nascente') { final(); return; }
            if (g.em && FICHA[g.em] && !acesa(g.em)) { acende(g.em); return; }
            solta(4);
            som.solta();
            var ouviu = false;
            bichos.forEach(function (b) { if (dist(b.x, b.y) < 70) { b.ouve = agora + 5200; ouviu = true; } });
            var virou = 0;
            bugs.forEach(function (b) { if (!b.luz && dist(b.x, b.y) < 64) { b.luz = true; b.t = agora; virou++; } });
            if (virou) { g.vagalumes += virou; diz(null, 'Não era bug. Era vaga-lume.', 2600); }
            else if (ouviu) diz(null, CAPIVARA[g.capiFala++ % CAPIVARA.length], 2800);
        }
        function acende(id) {
            var i = PARADAS.indexOf(parada(id));
            memoria.d.acesas.push(id); memoria.grava();
            g.brilho[id] = agora;
            g.poseFim = agora + 1500;
            solta(6);
            som.trecho(i);
            placar(); rotulo();
            diz(FICHA[id].nome + ' · ' + FICHA[id].quando, FICHA[id].fala);
            avisa('lanterna', { id: id, total: memoria.d.acesas.length });
            if (todas()) {
                g.onda = agora + 900;
                setTimeout(function () {
                    if (g.solo || memoria.d.fim) return;
                    diz('O rio está aceso', 'As seis lanternas tocam a mesma música. Falta subir até a nascente e tocar inteira.');
                    rotulo();
                }, 5200);
            }
        }
        function final() {
            var dura = som.tudo() || 7;
            if (reduceMotion) dura = 0.5;
            g.poseFim = agora + dura * 1000;
            g.fimAgora = true;
            g.solo = agora; rotulo();
            var primeira = !memoria.d.fim;
            memoria.d.fim = true; memoria.grava();
            diz('Johann Sebastian Bach', '“Jesus, Alegria dos Homens”. Cada parada guardava um pedaço.');
            avisa('fim', { primeira: primeira });
            setTimeout(function () {
                g.fimAgora = false; g.solo = 0;
                g.pose = 'viva'; g.poseFim = agora + 1600;
                diz('Você subiu o rio inteiro', 'A sala secreta está aberta, lá em Projetos. Tem um recado para você.');
                rotulo(); placar();
            }, dura * 1000);
        }

        // ── Vida em volta ────────────────────────────────────
        function povoa() {
            [[118, 668, 1], [206, 460, -1], [120, 436, 1], [206, 312, -1], [122, 190, 1], [128, 796, 1]].forEach(function (c, i) {
                for (var r = 0; r < 60; r += 4) { // encosta na célula livre mais próxima
                    var x = c[0] + (r % 8 ? r / 2 : -r / 2);
                    if (livreEm(x, c[1]) && livreEm(x + 8, c[1]) && livreEm(x - 8, c[1])) { bichos.push({ x: x, y: c[1], esp: c[2] < 0, ouve: 0, f: i * 1.7, casa: x }); break; }
                }
            });
            [[126, 700], [236, 604], [106, 470], [246, 312], [150, 206], [286, 772], [44, 402], [300, 560]].forEach(function (c, i) {
                if (livreEm(c[0], c[1])) bugs.push({ x: c[0], y: c[1], cx: c[0], cy: c[1], a: i * 2.1, luz: false });
            });
            for (var i = 0; i < 18; i++) petalas.push({ x: Math.random() * WW, y: Math.random() * WH, f: Math.random() * 6, c: i % 2 ? P.ipeRosa[4] : P.ipeAmarelo[4] });
        }
        function vida(dt) {
            bichos.forEach(function (b) {
                if (agora < b.ouve) { if (Math.random() < dt * 0.9) notas.push({ x: b.x + (b.esp ? -9 : 7), y: b.y - 13, vx: 0, vy: -9, t: 0, s: 'coracao' }); return; }
                var c = (agora / 1000 + b.f * 3) % 14;
                b.anda = c > 9 && c < 12;
                if (b.anda) {
                    var nx = b.x + (b.esp ? -7 : 7) * dt;
                    if (Math.abs(nx - b.casa) > 14 || !livreEm(nx + (b.esp ? -9 : 9), b.y)) b.esp = !b.esp; else b.x = nx;
                }
            });
            bugs.forEach(function (b, i) {
                b.a += (Math.random() - 0.5) * 5 * dt;
                if (b.luz) { // vira vaga-lume e passa a acompanhar o Bruno
                    var o = agora / 900 + i * 1.3, tx = g.x + Math.cos(o) * (20 + i * 2), ty = g.y - 14 + Math.sin(o * 1.3) * 12;
                    b.x += (tx - b.x) * Math.min(1, dt * 2.2); b.y += (ty - b.y) * Math.min(1, dt * 2.2);
                    return;
                }
                var x = b.cx + Math.cos(b.a) * 12 + Math.sin(agora / 700 + i) * 6, y = b.cy + Math.sin(b.a * 1.4) * 7;
                if (livreEm(x, y)) { b.x += (x - b.x) * dt * 2; b.y += (y - b.y) * dt * 2; }
            });
            for (var i = notas.length - 1; i >= 0; i--) {
                var n = notas[i];
                n.t += dt;
                if (n.t > 1.5) { notas.splice(i, 1); continue; }
                if (n.t < 0) continue;
                n.x += (n.vx + Math.sin(n.t * 7) * 9) * dt; n.y += n.vy * dt;
            }
            petalas.forEach(function (p) {
                p.f += dt * 2;
                p.x += (7 + Math.sin(p.f) * 9) * dt; p.y += (8 + Math.cos(p.f * 0.7) * 4) * dt;
                if (p.x > v.cx + v.w + 6 || p.y > v.cy + v.h + 6 || p.x < v.cx - 40 || p.y < v.cy - 40) {
                    p.x = v.cx + Math.random() * v.w - 12; p.y = v.cy + Math.random() * v.h * 0.6 - 8;
                }
            });
        }

        // ── Desenho ──────────────────────────────────────────
        function luzEm(x, y) {
            var X = Math.round(x) - v.cx, Y = Math.round(y) - v.cy;
            return X < 0 || Y < 0 || X >= v.w || Y >= v.h ? 0 : v.luz[Y * v.w + X];
        }
        function roda() { // a roda d'água do moinho
            var cx = 183, cy = 191, a = agora / 1000 * 0.8, x, y, i, r;
            for (y = -14; y <= 14; y++) for (x = -14; x <= 14; x++) {
                var d = Math.sqrt(x * x + y * y), c = null, ang, gomo;
                if (d > 14.4) continue;
                ang = (Math.atan2(y, x) - a) / 0.7854; gomo = Math.abs(ang - Math.round(ang)) * 0.7854 * d;
                if (d > 12.2) c = gomo < 2.6 ? P.madeira[x + y < 0 ? 5 : 3] : null;                 // pás
                else if (d > 9.6) c = P.madeira[x + y < -5 ? 4 : x + y > 6 ? 1 : 3];              // aro
                else if (d < 2.6) c = P.madeira[d < 1.2 ? 0 : 4];                                 // cubo
                else if (gomo < 1.1) c = P.madeira[2];                                            // raios
                if (c !== null) ponto(v, cx + x, cy + y, c, 206);
            }
            for (i = 0; i < 7; i++) { r = agora / 90 | 0; ponto(v, cx - 10 + hash2(i, r) * 14, 203 + hash2(r, i) * 5, P.agua[i % 2 ? 6 : 5], 9999); }
        }
        function desenha() {
            v.cx = clamp(Math.round(cam.x), 0, WW - v.w);
            v.cy = clamp(Math.round(cam.y), 0, WH - v.h);

            // luz: o Bruno carrega a dele; as lanternas acesas cuidam do resto
            var base = 0;
            if (todas()) {
                var o = memoria.d.fim && !g.onda ? 1 : clamp((agora - g.onda) / 2600, 0, 1);
                if (o >= 1) base = 0.74;
                v.luz.fill(base);
                if (o > 0 && o < 1) soma(v, g.x, g.y, 60 + o * o * 900, 1.2);
            } else v.luz.fill(0);
            soma(v, g.x, g.y - 8, 50 + Math.min(5, g.vagalumes) * 7, 1);
            PARADAS.forEach(function (p) {
                if (!acesa(p.id)) return;
                var q = g.brilho[p.id] ? clamp((agora - g.brilho[p.id]) / 1300, 0, 1) : 1;
                q = 1 - Math.pow(1 - q, 3);
                var tre = reduceMotion ? 0 : Math.sin(agora / 310 + p.lx) * 1.2;
                soma(v, p.lx, p.ly - 16, 84 * q + tre, 1.5);
                soma(v, p.px, p.py - 40, 92 * q, 1);
            });
            bugs.forEach(function (b) { if (b.luz) soma(v, b.x, b.y, 15, 0.9); });
            if (g.solo) soma(v, g.x, g.y - 10, 70 + Math.sin(agora / 200) * 4, 1.4);

            fundo(v, reduceMotion ? 0 : agora / 1000);
            roda();

            var cena = [];
            bichos.forEach(function (b) {
                cena.push([b.y, function () {
                    var ouv = agora < b.ouve, f = ouv ? S.capiC : b.anda && (agora / 220 | 0) % 2 ? S.capiB : S.capiA;
                    sombraMovel(v, b.x, b.y, 10);
                    carimba(v, f, b.x - 11, b.y - 13, b.y, b.esp, luzEm(b.x, b.y) < 0.2);
                }]);
            });
            bugs.forEach(function (b) {
                if (!b.luz) cena.push([b.y, function () { carimba(v, (agora / 160 | 0) % 2 ? S.bugA : S.bugB, b.x - 3, b.y - 6, b.y, false, luzEm(b.x, b.y) < 0.2); }]);
            });
            cena.push([g.y, function () {
                var f, y = g.y - 19;
                if (g.pose === 'toca') f = (agora / 190 | 0) % 2 ? S.tocaA : S.tocaB;
                else if (g.pose === 'viva') f = S.viva;
                else if (g.anda) { var q = Math.floor(g.passo) % 4; f = S[g.dir + (q === 1 ? 'A' : q === 3 ? 'B' : '')]; if (q % 2) y -= 1; }
                else f = S[g.dir];
                sombraMovel(v, g.x, g.y, 6);
                carimba(v, f, g.x - 8, y, g.y, g.esp);
            }]);
            PARADAS.forEach(function (p) {
                if (!acesa(p.id)) return;
                cena.push([p.ly, function () {
                    [[-7, -19], [8, -19], [1, -30]].forEach(function (o) {
                        halo(v, p.lx + o[0], p.ly + o[1], 12);
                        carimba(v, S.aceso, p.lx + o[0] - 3, p.ly + o[1] - 3, p.ly);
                    });
                }]);
            });
            cena.sort(function (a, b) { return a[0] - b[0]; }).forEach(function (c) { c[1](); });

            // por cima de tudo: nuvens, pétalas, vaga-lumes, notas e avisos
            for (var i = 0; i < 3; i++) {
                var nx = 92 + i * 13 + Math.sin(agora / 2600 + i * 2) * 5, ny = 696 + (i % 2) * 7 - i * 2;
                carimba(v, S.nuvem, nx, ny, 9999, false, luzEm(nx + 7, ny + 30) < 0.2);
            }
            petalas.forEach(function (p) { ponto(v, p.x, p.y, p.c, 9999); if (Math.sin(p.f * 2) > 0) ponto(v, p.x + 1, p.y, p.c, 9999); });
            bugs.forEach(function (b) {
                if (!b.luz) return;
                if (Math.sin(agora / 240 + b.cx) > -0.7) { halo(v, b.x, b.y, 5); ponto(v, b.x, b.y, P.ouro[5], 9999); ponto(v, b.x + 1, b.y, P.ouro[4], 9999); }
            });
            PARADAS.forEach(function (p) {
                if (acesa(p.id)) return;
                var perto = g.em === p.id, b = reduceMotion ? 0 : Math.round(Math.sin(agora / 260) * 1.6);
                if (perto || (agora / 700 | 0) % 2) carimba(v, S.nota2, p.lx - 3, p.ly - 45 + b, 9999, false, false);
            });
            notas.forEach(function (n) { if (n.t >= 0) carimba(v, S[n.s], n.x, n.y, 9999); });
            if (g.marca && agora - g.marca.t < 520) {
                var r = 7 - Math.floor((agora - g.marca.t) / 130), m = g.marca;
                [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(function (q) {
                    for (var i = 0; i < 3; i++) { ponto(v, m.x + q[0] * (r - i), m.y + q[1] * r * 0.7, P.cal[5], 9999); ponto(v, m.x + q[0] * r, m.y + q[1] * (r * 0.7 - i), P.cal[5], 9999); }
                });
            }
            v.ctx.putImageData(v.img, 0, 0);
        }

        function quadro(t, avulso) {
            if (!avulso) raf = null;
            var dt = ultimo ? Math.min(0.05, (t - ultimo) / 1000) : 1 / 60;
            ultimo = t; agora = t;
            if (g.depois && agora - g.manual >= 2500 && agora >= g.poseFim) ir(g.depois, true);
            move(dt);
            if (!reduceMotion) vida(dt);
            verLugar();
            if (g.solo && Math.random() < dt * 5) solta(1 + (Math.random() * 2 | 0));
            var ax = g.x - v.w / 2, ay = g.y - clamp((v.h - cobre / v.css) * 0.5 + 26, v.h * 0.42, v.h * 0.62), k = cam.solta ? 1 : 1 - Math.exp(-dt * 6.5);
            cam.x += (clamp(ax, 0, WW - v.w) - cam.x) * k; cam.y += (clamp(ay, 0, WH - v.h) - cam.y) * k;
            cam.solta = false;
            // no celular o botão fica do lado oposto ao do herói
            var lado = (g.x - cam.x) / v.w;
            if (lado > 0.56) el.classList.add('botao-esq'); else if (lado < 0.46) el.classList.remove('botao-esq');
            desenha();
            if (!avulso && visivel && !reduceMotion) raf = requestAnimationFrame(quadro);
        }
        function acorda() {
            if (!ligado || !visivel || raf !== null) return;
            ultimo = 0;
            if (reduceMotion) quadro(performance.now(), true); else raf = requestAnimationFrame(quadro);
        }

        // ── Entrada ──────────────────────────────────────────
        var TECLAS = {
            ArrowLeft: 'esq', ArrowRight: 'dir', ArrowUp: 'cima', ArrowDown: 'baixo',
            a: 'esq', d: 'dir', w: 'cima', s: 'baixo', A: 'esq', D: 'dir', W: 'cima', S: 'baixo'
        };
        function entrada() {
            el.addEventListener('keydown', function (e) {
                if (e.ctrlKey || e.metaKey || e.altKey) return;
                if (e.key === 'Escape') { el.blur(); return; }
                if (e.target !== el) return;
                if (TECLAS[e.key]) {
                    e.preventDefault(); e.stopPropagation();
                    if (reduceMotion) { pula(TECLAS[e.key]); return; }
                    g.tecla[TECLAS[e.key]] = true;
                } else if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); if (!e.repeat) acao(); if (reduceMotion) quadro(performance.now(), true); }
            });
            el.addEventListener('keyup', function (e) { if (TECLAS[e.key]) g.tecla[TECLAS[e.key]] = false; });
            el.addEventListener('blur', function () { g.tecla = {}; });
            v.canvas.addEventListener('click', function (e) {
                if (!pronto) return;
                var r = v.canvas.getBoundingClientRect();
                var x = (e.clientX - r.left) / r.width * v.w + v.cx, y = (e.clientY - r.top) / r.height * v.h + v.cy;
                el.focus({ preventScroll: true });
                g.manual = agora;
                // clicou num prédio ou numa lanterna? então o destino é a porta
                var p = null;
                PARADAS.forEach(function (q) {
                    if ((Math.abs(x - q.px) < 46 && y > q.py - 84 && y < q.py + 6) || (Math.abs(x - q.lx) < 12 && y > q.ly - 34 && y < q.ly + 4)) p = q;
                });
                if (p && g.em === p.id && !acesa(p.id)) { acao(); return; }
                if (p) { x = p.px; y = p.py; }
                if (reduceMotion) { var c = rota(g.x, g.y, x, y); if (c.length) { g.x = c[c.length - 1][0]; g.y = c[c.length - 1][1]; cam.solta = true; quadro(performance.now(), true); } return; }
                g.marca = { x: x, y: y, t: agora };
                segue(x, y);
            });
            tocar.addEventListener('click', function () {
                if (reduceMotion && todas() && !memoria.d.fim && g.em !== 'nascente') { ir('nascente'); return; }
                acao(); if (reduceMotion) quadro(performance.now(), true);
            });
            el.querySelector('.mapa-zera').addEventListener('click', function () {
                memoria.zera();
                g.brilho = {}; g.onda = 0; g.em = null;
                placar(); rotulo(); avisa('zera');
                el.focus({ preventScroll: true });
                if (reduceMotion) quadro(performance.now(), true);
            });
            somEl.addEventListener('click', function () {
                memoria.d.som = !memoria.d.som; memoria.grava();
                som.liga(memoria.d.som); mostraSom();
                if (memoria.d.som) som.blip(79);
            });
        }
        // com movimento reduzido as setas pulam de parada em parada
        function pula(dir) {
            var i = PARADAS.map(function (p) { return p.id; }).indexOf(g.em), n = dir === 'cima' || dir === 'dir' ? i + 1 : i - 1;
            if (i < 0) n = dir === 'cima' || dir === 'dir' ? 0 : PARADAS.length - 1;
            ir(n >= PARADAS.length ? 'nascente' : PARADAS[Math.max(0, n)].id);
        }
        function mostraSom() {
            somEl.setAttribute('aria-pressed', memoria.d.som ? 'true' : 'false');
            somEl.setAttribute('aria-label', memoria.d.som ? 'Desligar o som' : 'Ligar o som');
        }

        return {
            inicia: function (raiz) {
                el = raiz;
                tocar = el.querySelector('.mapa-tocar'); somEl = el.querySelector('.mapa-som');
                tituloEl = el.querySelector('.mapa-fala b'); textoEl = el.querySelector('.mapa-fala .dito'); restoEl = el.querySelector('.mapa-fala .resto');
                vivoEl = el.querySelector('.mapa-vivo');
                pips = Array.prototype.slice.call(el.querySelectorAll('.mapa-placar i'));
                v = criaVista(el.querySelector('canvas'), 212);
                som.liga(memoria.d.som); mostraSom(); placar(); rotulo();

                var mede = function () {
                    var a = v.w; v.mede(el.clientWidth, el.clientHeight);
                    cobre = el.querySelector('.mapa-base').offsetHeight + 24;
                    if (a !== v.w) cam.solta = true;
                    if (ligado && (reduceMotion || !visivel)) quadro(performance.now(), true);
                };
                mede();
                if ('ResizeObserver' in window) new ResizeObserver(mede).observe(el); else window.addEventListener('resize', mede);

                construir(function () {
                    povoa(); entrada();
                    ligado = true;
                    el.classList.add('pronto');
                    var p = g.pendente; g.pendente = null;
                    cam.solta = true;
                    quadro(performance.now(), true);
                    if (p) ir(p, true); else if (!g.em) diz('Rio Acima', el.getAttribute('data-ajuda') || '');
                    acorda();
                });
                new IntersectionObserver(function (en) {
                    visivel = en[en.length - 1].isIntersecting;
                    if (visivel) acorda(); else g.tecla = {};
                }).observe(el);
            },
            ir: ir, acao: acao,
            estado: function () { return { x: g.x, y: g.y, em: g.em, acesas: memoria.d.acesas.slice(), fim: memoria.d.fim, andando: g.caminho.length, pronto: ligado }; }
        };
    })();

    /* ========================================================
       Cenas menores
       Mesma regra do mapa: tudo em preto e branco até alguém chegar
       perto com uma luz (o ponteiro, o toque, uma lanterna acesa).
       ======================================================== */
    var FORMA = new Intl.NumberFormat('pt-BR');
    function um(sel, raiz) { return (raiz || document).querySelector(sel); }
    function todos(sel, raiz) { return Array.prototype.slice.call((raiz || document).querySelectorAll(sel)); }
    function css(c) { return '#' + ('00000' + c.toString(16)).slice(-6); }

    // Observa se o elemento está na tela
    function aoVer(el, fn) {
        if (!('IntersectionObserver' in window)) { fn(true); return; }
        new IntersectionObserver(function (en) { fn(en[en.length - 1].isIntersecting); }, { rootMargin: '60px' }).observe(el);
    }

    // Um relógio só para todas as cenas: 20 quadros por segundo bastam em 8 bits
    var relogio = (function () {
        var lista = [], raf = null, ant = 0;
        function passo(t) {
            raf = null;
            if (t - ant >= 48) {
                var dt = Math.min(0.12, (t - ant) / 1000);
                ant = t;
                for (var i = 0; i < lista.length; i++) if (lista[i].on) lista[i].fn(t / 1000, dt);
            }
            acorda();
        }
        function acorda() {
            if (raf === null && !reduceMotion && lista.some(function (c) { return c.on; })) raf = requestAnimationFrame(passo);
        }
        return {
            cena: function (el, fn) {
                var c = { on: false, fn: fn };
                lista.push(c);
                aoVer(el, function (v) { c.on = v; if (v && reduceMotion) fn(4.2, 0); acorda(); });
                return c;
            }
        };
    })();

    // ── Telinhas: números, módulos e projetos ────────────────
    // d.r pinta um retângulo; o índice de cor vai do fundo (0) ao traço (4).
    var PAPEL = { cinza: ['#e0e3de', '#c6cbc5', '#969e98', '#4d555b', '#090b0d'] };
    var NOITE = { cinza: ['#0d1014', '#1f252c', '#48525c', '#98a2ab', '#ffffff'] };
    var CORES = {
        clientes: ['#e0e3de', '#c6cbc5', '#f0a53a', '#c86a14', '#090b0d'],
        assinaturas: ['#e0e3de', '#c6cbc5', '#7fb4cf', '#1f6f9c', '#d8432f'],
        portoes: ['#e0e3de', '#c6cbc5', '#8d97ab', '#4a5474', '#c86a14'],
        time: ['#e0e3de', '#c6cbc5', '#e08a5a', '#1f6f9c', '#090b0d'],
        dados: ['#e0e3de', '#c6cbc5', '#6fb3a0', '#1f7a68', '#0c3b3a'],
        resumo: ['#e0e3de', '#ffffff', '#b9c0ba', '#f0a53a', '#090b0d'],
        painel: ['#e0e3de', '#c6cbc5', '#a893dc', '#574195', '#d8432f'],
        xadrez: ['#17120d', '#3a2a1c', '#a06a45', '#f0c786', '#fff6c4'],
        planilha: ['#0c1a18', '#17403d', '#34885a', '#8fce74', '#f0ffd8'],
        mock: ['#0b1424', '#17345f', '#2c65a5', '#82bfe0', '#ffb648'],
        caleidoscopio: ['#1a0f2e', '#7a2f70', '#2481b6', '#f3b92e', '#ffdadd'],
        stories: ['#1c0d1c', '#4a1836', '#b93e4e', '#f99a6b', '#fff0d8'],
        sala: ['#0d0b16', '#23253d', '#5a6386', '#f7b538', '#fff6c4']
    };

    var DESENHO = {
        // 35 quadradinhos, um para cada mil clientes: metade, depois todos
        clientes: function (d, t) {
            var p = 5, v = 2, cols = 7, lin = 5, x0 = (d.w - cols * (p + v) + v) >> 1, y0 = (d.h - lin * (p + v) + v) >> 1;
            var c = t % 7, n = 17 + clamp((c - 1) / 2.6, 0, 1) * 18;
            for (var i = 0; i < 35; i++) {
                var x = x0 + (i % cols) * (p + v), y = y0 + (i / cols | 0) * (p + v), novo = i >= 17;
                if (i < n) d.r(x, y - (novo && n - i < 1 ? 2 : 0), p, p, novo ? (d.foco ? 2 : 3) : 4);
                else { d.r(x, y, p, 1, 2); d.r(x, y + p - 1, p, 1, 2); d.r(x, y, 1, p, 2); d.r(x + p - 1, y, 1, p, 2); }
            }
        },
        // 400 mil por dia são 4,6 por segundo: é nesse passo que elas passam
        assinaturas: function (d, t) {
            var passo = 15, v = 4.63 * passo, x1 = d.w - 14, base = d.h * 0.62 | 0, py = base;
            d.r(0, base + 7, d.w, 1, 2);
            for (var x = 0; x < x1; x++) {
                var u = x + Math.floor(t * v), k = Math.floor(u / passo), f = u % passo;
                if (f > passo - 4) continue;
                var a = hash2(k, 3), y = base + Math.sin(f * (0.9 + a * 0.5)) * (4 + a * 4) * (1 - f / passo * 0.6) - a * 2;
                var ant = base + Math.sin((f - 1) * (0.9 + a * 0.5)) * (4 + a * 4) * (1 - f / passo * 0.6) - a * 2;
                var y0 = Math.min(y, ant) | 0, h = Math.max(1, Math.abs(y - ant) | 0);
                d.r(x, y0, 1, h + 1, 4 - (x < 9 ? 1 : 0));
                py = y;
            }
            // a caneta
            py = Math.round(py);
            for (var i = 0; i < 9; i++) { d.r(x1 + i, py - 1 - i, 3, 2, i < 2 ? 3 : 4); }
        },
        // três portões que só abrem quando a gente chega
        portoes: function (d, t) {
            var chao = d.h - 7, x = (t * 15) % (d.w + 52) - 26;
            d.r(0, chao, d.w, 1, 3); d.r(0, chao + 2, d.w, 1, 1);
            for (var i = 0; i < 3; i++) {
                var gx = Math.round(d.w * (0.2 + i * 0.3)) - 9, passou = x > gx + 2, perto = clamp((x + 16 - gx + 6) / 9, 0, 1);
                d.r(gx, chao - 25, 18, 25, 3);
                for (var j = 0; j < 18; j += 4) d.r(gx + j, chao - 27, 2, 2, 3);
                d.r(gx + 3, chao - 20, 12, 20, 1); d.r(gx + 4, chao - 21, 10, 1, 1);
                var h = Math.round(19 * (1 - perto));
                for (j = 0; j < 12; j += 3) if (h) d.r(gx + 3 + j, chao - 20, 2, h, 4);
                d.r(gx + 7, chao - 34, 4, 4, passou ? 4 : 1);
            }
            d.sprite(S[Math.floor(t * 7) % 2 ? 'ladoA' : 'lado'], Math.round(x), chao - 20);
        },
        // o time inteiro
        time: function (d, t) {
            var x0 = (d.w - 69) >> 1, y0 = (d.h - 37) >> 1;
            for (var i = 0; i < 30; i++) {
                var c = i % 10, l = i / 10 | 0, x = x0 + c * 7, y = y0 + l * 13;
                var pulo = d.foco ? Math.max(0, Math.sin(t * 7 - c * 0.7)) * 4 : hash2(i, t * 1.4 | 0) > 0.93 ? (t * 4 % 2 | 0) + 1 : 0;
                y -= Math.round(pulo);
                d.r(x + 1, y, 4, 2, 4); d.r(x + 1, y + 2, 4, 2, 2);
                d.r(x, y + 4, 6, 4, i % 3 ? 3 : 4);
                d.r(x + 1, y + 8, 1, 2, 4); d.r(x + 4, y + 8, 1, 2, 4);
            }
        },
        // dado solto caindo e virando base organizada
        dados: function (d, t) {
            var cols = 16, lin = 8, p = 4, x0 = (d.w - cols * 5) >> 1, base = d.h - 6, n = cols * lin, c = t % 9;
            for (var i = 0; i < n; i++) {
                var l = i / cols | 0, k = i % cols, chega = (l * cols + (k * 7 % cols)) * 0.045 + 0.5;
                var x = x0 + k * 5, y = base - (l + 1) * 5, q = clamp((c - chega + 0.55) / 0.55, 0, 1);
                if (q <= 0) continue;
                if (c > 7.8 && hash2(i, 4) < (c - 7.8) / 1.1) continue;
                var tom = 2 + (hash2(k, l) * 3 | 0);
                d.r(Math.round(lerp(x + (hash2(i, 1) - 0.5) * 44, x, q * q)), Math.round(lerp(-6, y, q * q)), p, p, q < 1 ? 2 : tom);
            }
            d.r(x0 - 2, base + 1, cols * 5 + 3, 1, 4);
        },
        // o contrato inteiro de um lado, os três pontos principais do outro
        resumo: function (d, t) {
            var w = d.w * 0.42 | 0, h = d.h - 10, x = d.w * 0.06 | 0, y = 5, c = (t % 6.5) / 4, varre = clamp(c, 0, 1);
            d.r(x, y, w, h, 1);
            var n = Math.floor((h - 8) / 4), achou = 0;
            for (var i = 0; i < n; i++) {
                var bom = i === 2 || i === ((n / 2) | 0) + 1 || i === n - 2, passou = varre * n > i;
                var larg = (w - 8) * (0.55 + hash2(i, 12) * 0.45) | 0;
                d.r(x + 4, y + 5 + i * 4, larg, bom && passou ? 2 : 1, bom && passou ? 3 : 2);
                if (bom && passou) achou++;
            }
            if (varre < 1) d.r(x - 2, y + 4 + varre * (h - 8) | 0, w + 4, 1, 4);
            var X = d.w * 0.58 | 0, W = d.w * 0.36 | 0, Y = d.h / 2 - 13 | 0;
            d.r(X, Y, W, 26, 1);
            for (i = 0; i < achou; i++) { d.r(X + 4, Y + 5 + i * 7, 3, 3, 3); d.r(X + 9, Y + 5 + i * 7, (W - 14) * [1, 0.7, 0.86][i] | 0, 3, 4); }
        },
        painel: function (d, t) {
            var w = d.w, h = d.h, k = Math.floor(t / 1.8), q = clamp((t / 1.8 % 1) * 2.4, 0, 1), i, y;
            q = 1 - Math.pow(1 - q, 3);
            var x0 = w * 0.08 | 0, larg = Math.max(4, w * 0.5 / 7 - 2 | 0);
            for (i = 0; i < 7; i++) {
                y = lerp(hash2(i, k), hash2(i, k + 1), q) * h * 0.56 + h * 0.14 | 0;
                d.r(x0 + i * (larg + 2), h - 7 - y, larg, y, i === 4 ? 4 : 3);
            }
            d.r(x0, h - 6, (larg + 2) * 7 - 2, 1, 2);
            var X = w * 0.66 | 0, L = w * 0.27 | 0;
            for (i = 0; i < L; i++) {
                y = h * 0.3 + Math.sin((i + t * 9) / 5) * 3 + vnoise((i + t * 9) / 6, 4) * 9 - i * 0.18 | 0;
                d.r(X + i, y, 1, 2, 4); if (i % 2) d.r(X + i, y + 3, 1, (h * 0.56 | 0) - y - 3, 1);
            }
            for (i = 0; i < 3; i++) { d.r(X, h - 21 + i * 6, L, 3, 1); d.r(X, h - 21 + i * 6, L * lerp(hash2(i, k + 40), hash2(i, k + 41), q) * 0.8 + 3 | 0, 3, i === 1 ? 4 : 2); }
        },
        // o cavalo percorre o tabuleiro inteiro sem repetir casa
        xadrez: function (d, t) {
            var p = Math.max(5, (d.h - 13) / 8 | 0), x0 = d.w * 0.6 - p * 4 | 0, y0 = d.h - p * 8 - 4, n = passeio(), k = (t * 1.7 | 0) % (n.length + 6), q = (t * 1.7) % 1, i;
            for (i = 0; i < 64; i++) d.r(x0 + (i % 8) * p, y0 + (i >> 3) * p, p, p, (i + (i >> 3)) % 2 ? 1 : 2);
            for (i = Math.max(0, k - 14); i < Math.min(k, n.length); i++) d.r(x0 + n[i][0] * p + 2, y0 + n[i][1] * p + 2, p - 4, p - 4, 3);
            // a notação, linha por linha, do lado
            for (i = 0; i < Math.min(k, 9); i++) { var a = k - i; d.r(5, d.h - 8 - i * 6, 4, 2, 2); d.r(11, d.h - 8 - i * 6, 6 + hash2(a, 3) * 10 | 0, 2, i ? 3 : 4); }
            var a0 = n[Math.min(k, n.length - 1)], a1 = n[Math.min(k + 1, n.length - 1)];
            q = clamp((q - 0.45) / 0.55, 0, 1);
            var X = x0 + lerp(a0[0], a1[0], q) * p, Y = y0 + lerp(a0[1], a1[1], q) * p - Math.sin(q * 3.14) * 7;
            d.mapa(CAVALO, Math.round(X + (p - 7) / 2), Math.round(Y - 3), 4, 0);
        },
        // a planilha se preenche e some, que é a graça dela
        planilha: function (d, t) {
            var cw = 14, ch = 6, cols = Math.floor((d.w - 8) / cw), lin = Math.floor((d.h - 6) / ch), x0 = (d.w - cols * cw) >> 1, y0 = (d.h - lin * ch) >> 1, c = t % 8;
            for (var i = 0; i < cols * lin; i++) {
                var x = x0 + (i % cols) * cw, l = i / cols | 0, y = y0 + l * ch, r = hash2(i, 21);
                if (c > 5 && r < (c - 5) / 2) continue;
                d.r(x, y, cw - 1, ch - 1, l === 0 || i % cols === 0 ? 2 : 1);
                if (l && c > 0.3 + r * 3.4) d.r(x + cw - 4 - (hash2(i, 8) * 7 | 0), y + 2, 2 + (hash2(i, 8) * 7 | 0), 2, r > 0.8 ? 4 : 3);
                if (!l) d.r(x + 3, y + 2, 5, 1, 4);
            }
            if (c > 0.3 && c < 3.8) { var s = (c * 6 | 0) % (cols * (lin - 1)) + cols, X = x0 + (s % cols) * cw - 1, Y = y0 + (s / cols | 0) * ch - 1; d.r(X, Y, cw + 1, 1, 4); d.r(X, Y + ch, cw + 1, 1, 4); d.r(X, Y, 1, ch, 4); d.r(X + cw, Y, 1, ch, 4); }
        },
        // o pedido leva o token; a resposta sai dele
        mock: function (d, t) {
            var m = d.h >> 1, e = d.w * 0.1 | 0, f = d.w * 0.72 | 0, c = t % 2.4, k = t / 2.4 | 0, i;
            var token = function (x, y, tom) { for (var i = 0; i < 9; i++) if (hash2(k, i) > 0.35) d.r(x + i, y, 1, 4, tom); };
            d.r(e, m - 11, 18, 14, 3); d.r(e + 2, m - 9, 14, 10, 0); d.r(e + 4, m - 7, 7, 1, 3); d.r(e + 4, m - 4, 4, 1, 3); d.r(e + 6, m + 3, 6, 3, 2); d.r(e + 2, m + 6, 14, 2, 3);
            d.r(f, m - 16, 18, 32, 2); for (i = 0; i < 3; i++) { d.r(f + 2, m - 14 + i * 10, 14, 8, 1); d.r(f + 4, m - 11 + i * 10, 2, 2, (t * 5 + i | 0) % 3 ? 3 : 4); d.r(f + 8, m - 10 + i * 10, 6, 1, 3); }
            for (i = e + 22; i < f - 3; i += 4) d.r(i, m, 2, 1, 1);
            if (c < 0.9) token(Math.round(lerp(e + 22, f - 12, c / 0.9)), m - 7, 4);
            else if (c > 1.15 && c < 2.05) { var x = Math.round(lerp(f - 18, e + 22, (c - 1.15) / 0.9)); d.r(x, m + 3, 2, 8, 3); d.r(x + 12, m + 3, 2, 8, 3); d.r(x + 2, m + 3, 1, 1, 3); d.r(x + 2, m + 10, 1, 1, 3); d.r(x + 11, m + 3, 1, 1, 3); d.r(x + 11, m + 10, 1, 1, 3); token(x + 3, m + 5, 4); }
        },
        caleidoscopio: function (d, t) {
            var cx = d.w >> 1, cy = d.h >> 1, p = 2;
            for (var y = 0; y <= cy; y += p) for (var x = 0; x <= cx; x += p) {
                var a = Math.max(x, y), b = Math.min(x, y), r = Math.sqrt(a * a + b * b);
                var v = vnoise(a / 7 + t * 0.35, b / 5 - t * 0.2) * 3 + vnoise(b / 4, r / 6 - t * 0.7) * 2.4 + r / 60;
                var c = Math.floor(v * 1.6) % 5;
                d.r(cx + x, cy + y, p, p, c); d.r(cx - x - p, cy + y, p, p, c); d.r(cx + x, cy - y - p, p, p, c); d.r(cx - x - p, cy - y - p, p, p, c);
            }
        },
        stories: function (d, t) {
            var W = 30, H = d.h - 8, k = Math.floor(t / 2.2), q = clamp((t / 2.2 % 1 - 0.82) / 0.18, 0, 1), cx = d.w >> 1;
            for (var i = -2; i <= 3; i++) {
                var x = cx - (W >> 1) + Math.round((i - q) * (W + 6)), n = k + i, meio = Math.abs(i - q) < 0.5, h = meio ? H : H - 6, y = (d.h - h) >> 1, j;
                d.r(x, y, W, h, 1);
                for (j = 0; j < 4; j++) { d.r(x + 2 + j * 7, y + 2, 5, 1, 2); if (meio && (j < n % 4 || j === ((n % 4) + 4) % 4)) d.r(x + 2 + j * 7, y + 2, j === n % 4 ? Math.ceil(5 * (t / 2.2 % 1)) : 5, 1, 4); }
                var f = (h * 0.46) | 0;
                for (var yy = 0; yy < f; yy += 2) for (var xx = 0; xx < W - 4; xx += 2) d.r(x + 2 + xx, y + 5 + yy, 2, 2, vnoise(xx / 6 + n * 9, yy / 5) + yy / f * 0.5 > 0.72 ? 2 : meio ? 3 : 2);
                for (j = 0; j < 4; j++) d.r(x + 3, y + f + 9 + j * 4, (W - 7) * (0.5 + hash2(n, j) * 0.5) | 0, j ? 1 : 2, j ? 3 : meio ? 4 : 3);
            }
        },
        // a porta da sala secreta, com um lugar para cada lanterna
        sala: function (d, t) {
            var n = memoria.d.acesas.length, ab = memoria.d.fim, cx = d.w >> 1, ch = d.h - 7, x, y;
            for (y = 0; y < ch; y += 6) for (x = -((y / 6) % 2) * 6; x < d.w; x += 12) { d.r(x, y, 11, 5, 1); }
            d.r(0, ch, d.w, 7, 1); d.r(0, ch, d.w, 1, 2);
            d.r(cx - 17, ch - 40, 34, 40, 2); d.r(cx - 14, ch - 43, 28, 3, 2);
            d.r(cx - 13, ch - 36, 26, 36, 0); d.r(cx - 10, ch - 39, 20, 3, 0);
            if (ab) {
                for (y = -38; y < 0; y += 1) for (x = -12; x < 12; x++) if (1 - Math.hypot(x, (y + 14) * 0.7) / 19 > bayer(x + 40, y + 40)) d.r(cx + x, ch + y, 1, 1, 3);
                var e = Math.round(Math.sin(t * 2) * 1.5);
                d.r(cx - 7, ch - 22 + e, 14, 10, 4); for (x = 0; x < 7; x++) { d.r(cx - 7 + x, ch - 22 + e + (x * 0.7 | 0), 1, 1, 2); d.r(cx + 6 - x, ch - 22 + e + (x * 0.7 | 0), 1, 1, 2); }
                d.r(cx - 1, ch - 17 + e, 2, 2, 2);
            } else {
                d.r(cx - 1, ch - 38, 2, 38, 1);
                for (y = 0; y < 5; y++) { d.r(cx - 12, ch - 34 + y * 7, 11, 1, 1); d.r(cx + 1, ch - 34 + y * 7, 11, 1, 1); }
                d.r(cx - 5, ch - 18, 2, 4, 2); d.r(cx + 3, ch - 18, 2, 4, 2);
            }
            for (var i = 0; i < 6; i++) {
                x = i < 3 ? cx - 33 : cx + 27; y = ch - 14 - (i < 3 ? i : 5 - i) * 12;
                var on = i < n;
                d.r(x, y, 6, 6, 2);
                d.r(x + 1, y + 1, 4, 4, on ? 4 : 0);
                if (on) { var b = (t * 3 + i | 0) % 2; d.r(x - 2 - b, y + 2, 1, 2, 3); d.r(x + 7 + b, y + 2, 1, 2, 3); d.r(x + 2, y - 2 - b, 2, 1, 3); }
            }
            if (ab) d.sprite(S.viva, cx - 30, ch - 20);
        }
    };
    var CAVALO = ['..##...', '.####..', '######.', '##.###.', '...###.', '..####.', '.######'];
    var rotaCavalo = null;
    function passeio() { // passeio do cavalo pela regra de Warnsdorff
        if (rotaCavalo) return rotaCavalo;
        var J = [[1, 2], [2, 1], [-1, 2], [-2, 1], [1, -2], [2, -1], [-1, -2], [-2, -1]], v = {}, x = 1, y = 7, c = [];
        var saidas = function (a, b) { return J.map(function (j) { return [a + j[0], b + j[1]]; }).filter(function (p) { return p[0] >= 0 && p[1] >= 0 && p[0] < 8 && p[1] < 8 && !v[p]; }); };
        for (var i = 0; i < 64; i++) {
            v[[x, y]] = 1; c.push([x, y]);
            var o = saidas(x, y);
            if (!o.length) break;
            o.sort(function (a, b) { return saidas(a[0], a[1]).length - saidas(b[0], b[1]).length; });
            x = o[0][0]; y = o[0][1];
        }
        return (rotaCavalo = c);
    }

    function iniciaTelas() {
        compilaTudo();
        todos('canvas[data-tela]').forEach(function (c) {
            var nome = c.getAttribute('data-tela'), g = c.getContext('2d'), papel = !!c.closest('.section--paper');
            var cinza = (papel ? PAPEL : NOITE).cinza.map(rgb), cor = CORES[nome].map(rgb), dono = c.closest('a, .stat, .module, .project') || c;
            var d = { w: 0, h: 0, foco: 0 }, alvo = 0, brilho = 0, tons = [];
            d.r = function (x, y, w, h, k) { g.fillStyle = tons[k]; g.fillRect(x | 0, y | 0, w | 0, h | 0); };
            d.mapa = function (m, x, y, k, fundo) {
                for (var p = 0; p < 2; p++) m.forEach(function (l, j) {
                    for (var i = 0; i < l.length; i++) if (l.charAt(i) === '#') p ? d.r(x + i, y + j, 1, 1, k) : d.r(x + i - 1, y + j - 1, 3, 3, fundo);
                });
            };
            d.sprite = function (s, x, y) { g.drawImage(figura(s), x, y); };
            var mede = function () {
                var w = c.clientWidth, h = c.clientHeight, dpr = window.devicePixelRatio || 1;
                if (!w) return;
                var k = Math.max(1, Math.min(Math.round(w * dpr / (papel && w < 200 || c.closest('.stat') ? 82 : 104)), Math.floor(h * dpr / 46)));
                c.width = d.w = Math.round(w * dpr / k); c.height = d.h = Math.round(h * dpr / k);
            };
            var pinta = function (t) {
                if (!d.w) mede();
                if (!d.w) return;
                brilho += clamp(alvo - brilho, -0.25, 0.25);
                d.foco = alvo;
                for (var i = 0; i < 5; i++) tons[i] = css(mix(cinza[i], cor[i], nome === 'sala' && memoria.d.fim ? 1 : brilho));
                d.r(0, 0, d.w, d.h, 0);
                DESENHO[nome](d, t);
            };
            mede();
            if ('ResizeObserver' in window) new ResizeObserver(function () { mede(); if (reduceMotion) pinta(4.2); }).observe(c);
            dono.addEventListener('pointerenter', function () { alvo = 1; if (reduceMotion) { brilho = 1; pinta(4.2); } });
            dono.addEventListener('pointerleave', function () { alvo = 0; if (reduceMotion) { brilho = 0; pinta(4.2); } });
            dono.addEventListener('focusin', function () { alvo = 1; });
            dono.addEventListener('focusout', function () { alvo = 0; });
            // no toque não existe hover: a cor chega quando a telinha está no meio da tela
            if (window.matchMedia('(hover: none)').matches && 'IntersectionObserver' in window) {
                new IntersectionObserver(function (en) { alvo = en[en.length - 1].isIntersecting ? 1 : 0; }, { rootMargin: '-32% 0px -32% 0px' }).observe(c);
            }
            relogio.cena(c, pinta);
            document.addEventListener('rio:lanterna', function () { if (nome === 'sala' && reduceMotion) pinta(4.2); });
        });
    }

    // sprite → canvas comum, para usar fora do mapa
    function figura(s) {
        if (s.tela) return s.tela;
        var c = document.createElement('canvas'), g = c.getContext('2d');
        c.width = s.w; c.height = s.h;
        var im = g.createImageData(s.w, s.h);
        new Uint32Array(im.data.buffer).set(s.cor);
        g.putImageData(im, 0, 0);
        return (s.tela = c);
    }

    // ── O Bruno na beirada do hero ───────────────────────────
    function iniciaBeirada() {
        var palco = um('#hero-stage'), hero = um('#home');
        if (!palco || !hero) return;
        compilaTudo();
        var eu = um('.hero-buddy', palco), c = um('canvas', eu), g = c.getContext('2d');
        palco.hidden = false;
        var x = -80, alvo = null, passo = 0, esp = false, parado = 0, quer = null, notas = [];
        var largura = function () { return palco.clientWidth; };
        var casa = function () { return largura() * (largura() < 700 ? 0.78 : 0.74) - 36; };
        hero.addEventListener('pointermove', function (e) {
            if (e.pointerType !== 'mouse') return;
            quer = clamp(e.clientX - 36, 8, largura() - 80);
        });
        hero.addEventListener('pointerdown', function (e) { if (e.pointerType !== 'mouse') quer = clamp(e.clientX - 36, 8, largura() - 80); });
        hero.addEventListener('pointerleave', function () { quer = null; });
        if (reduceMotion) { x = casa(); }
        relogio.cena(palco, function (t, dt) {
            alvo = quer === null ? casa() : quer;
            var dx = alvo - x, f;
            if (reduceMotion) { x = casa(); dx = 0; }
            if (Math.abs(dx) > (parado > 0.2 ? 60 : 6)) {
                parado = 0;
                var v = Math.min(Math.abs(dx), clamp(Math.abs(dx) * 1.6, 120, 520) * dt);
                x += dx > 0 ? v : -v; esp = dx < 0; passo += v / 26;
                f = ['lado', 'ladoA', 'lado', 'ladoB'][Math.floor(passo) % 4];
            } else {
                parado += dt; esp = false;
                var ciclo = parado % 11;
                f = ciclo > 5 && ciclo < 9 ? ((t * 5 | 0) % 2 ? 'tocaA' : 'tocaB') : 'frente';
                if (ciclo > 5 && ciclo < 8.6 && Math.random() < dt * 2.6) notas.push({ x: 25 + Math.random() * 6, y: 17, t: 0, s: Math.random() > 0.5 ? 'nota' : 'nota2' });
                if (reduceMotion) f = 'frente';
            }
            eu.classList.toggle('fala', parado > 2 && parado % 11 < 4.6);
            eu.style.transform = 'translate3d(' + Math.round(x) + 'px,0,0)';
            g.clearRect(0, 0, c.width, c.height);
            g.save();
            if (esp) { g.translate(c.width, 0); g.scale(-1, 1); }
            g.drawImage(figura(S[f]), 12, 20 - (Math.floor(passo) % 2 && !parado ? 1 : 0));
            g.restore();
            for (var i = notas.length - 1; i >= 0; i--) {
                var n = notas[i]; n.t += dt; n.y -= 9 * dt;
                if (n.t > 1.6) { notas.splice(i, 1); continue; }
                g.drawImage(figura(S[n.s]), Math.round(n.x + Math.sin(n.t * 6) * 2), Math.round(n.y));
            }
        });
    }

    // ── Mochila ──────────────────────────────────────────────
    var ICONE = {
        violino: ['..............KK', '.............KvK', '............KvK.', '...........KvK..', '......KK..KNK...', '.....KVVKKNK....', '....KVVVVNK.....', '....KVVVNVK.....',
            '..KKKVVNVVK.....', '.KVVVKNVVK......', 'KVVVVNKVK.......', 'KVVVNVVK........', 'KVVNVVVK........', 'KVvVVVK.........', '.KvVVK..........', '..KKK...........'],
        lampada: ['.....KKKKKK.....', '...KKGGGGGGKK...', '..KGGMMGGGGGGK..', '..KGMMGGGGGGGK..', '.KGGMGGGGGGGGgK.', '.KGGGGGKGGKGGgK.', '.KGGGGGGKKGGggK.', '..KGGGGGKKGGgK..',
            '..KGGGGGKKGggK..', '...KGGGGKKggK...', '....KGGGKKgK....', '....KnnnnnnK....', '....KNNNNNnK....', '....KnnnnnnK....', '.....KNNNnK.....', '......KKKK......'],
        olho: ['................', '................', '.....KKKKKK.....', '...KKMMMMMMKK...', '..KMMMMMMMMMMK..', '.KMMMMMMMMMMMMK.', 'KMMMMMMMMMMMMMMK', 'KMMMMMMMMMMMMMMK',
            'KMMMMMMMMMMMMMMK', 'KMMMMMMMMMMMMMMK', '.KMMMMMMMMMMMMK.', '..KMMMMMMMMMMK..', '...KKMMMMMMKK...', '.....KKKKKK.....', '................', '................'],
        cartucho: ['..KKKKKKKKKKKK..', '.KnNNNNNNNNNNnK.', '.KNKKKKKKKKKKNK.', '.KNKLLLLLLLLKNK.', '.KNKLLLGGLLLKNK.', '.KNKCCGGGGCCKNK.', '.KNKCCCGGCCCKNK.', '.KNKPPPPPpPPKNK.',
            '.KNKPpPPpppPKNK.', '.KNKKKKKKKKKKNK.', '.KnNNNNNNNNNNnK.', '.KnNNNNNNNNNNnK.', '.KKnNnNnNnNnNKK.', '..KnNnNnNnNnNK..', '..KnKnKnKnKnKK..', '..KKKKKKKKKKKK..']
    };
    var PUPILA = ['.PPPP.', 'PPppPP', 'PpKKpP', 'PpKKpP', 'PPppMP', '.PPPP.'];

    function iniciaMochila() {
        var caixa = um('#mochila'), fala = um('#mochila-fala');
        if (!caixa) return;
        var olho = null;
        todos('canvas[data-icone]', caixa).forEach(function (c) {
            var nome = c.getAttribute('data-icone');
            c.width = c.height = 16;
            c.getContext('2d').drawImage(figura(compila(ICONE[nome])), 0, 0);
            if (nome === 'olho') olho = c;
        });
        var pup = figura(compila(PUPILA)), base = olho && figura(compila(ICONE.olho));
        var mira = function (dx, dy) {
            var g = olho.getContext('2d'), n = Math.max(1, Math.hypot(dx, dy)), r = Math.min(1, n / 90);
            g.clearRect(0, 0, 16, 16); g.drawImage(base, 0, 0);
            g.drawImage(pup, 5 + Math.round(dx / n * 3 * r), 5 + Math.round(dy / n * 1.6 * r));
        };
        if (olho) {
            mira(0, 0);
            aoVer(olho, function (v) { olho.vista = v; });
            window.addEventListener('pointermove', function (e) {
                if (!olho.vista) return;
                var r = olho.getBoundingClientRect();
                mira(e.clientX - r.left - 24, e.clientY - r.top - 24);
            }, { passive: true });
        }
        var vez = 0, FALAS = {
            violino: function () { som.trecho(vez % 6); vez++; return 'Um pedaço de Bach. Tem mais cinco espalhados pelo mapa da trajetória.'; },
            lampada: function () { escuro.troca(); return escuro.aceso() ? 'Luz apagada. Agora você é a lanterna.' : 'Luz acesa de novo.'; },
            olho: function () { return 'Você clicou só para ver o que acontecia. A psicologia da tecnologia estuda justamente isso.'; },
            cartucho: function () { return 'Foi por causa desses jogos que a minha trajetória virou um mapa. Tem gente nova na base da tela.'; }
        };
        caixa.addEventListener('click', function (e) {
            var b = e.target.closest('.pack-slot');
            if (b) fala.textContent = FALAS[b.getAttribute('data-item')]();
        });
    }

    // ── Luz apagada: a página inteira no escuro e o ponteiro de lanterna ──
    var escuro = (function () {
        var caixa = null, sair = null, c, g, img, px, w, h, k = 4, x = 0, y = 0, raio = 0, on = false, raf = null, vagas = [];
        function mede() {
            var dpr = window.devicePixelRatio || 1, e = Math.max(1, Math.round(k * dpr));
            w = Math.ceil(window.innerWidth * dpr / e); h = Math.ceil(window.innerHeight * dpr / e);
            c.width = w; c.height = h; c.style.width = w * e / dpr + 'px'; c.style.height = h * e / dpr + 'px';
            k = e / dpr;
            img = g.createImageData(w, h); px = new Uint32Array(img.data.buffer);
        }
        function quadro(t) {
            raf = null;
            if (!on) return;
            raio += ((x < 0 ? 0 : 1) * Math.min(210, window.innerWidth * 0.34) / k - raio) * (reduceMotion ? 1 : 0.14);
            var r = raio + (reduceMotion ? 0 : Math.sin(t / 170) * 0.7), cx = x / k, cy = y / k, r2 = r * r, breu = (246 << 24) >>> 0, meia = (150 << 24) >>> 0, quente = (15 << 24 | 0x48b6ff) >>> 0;
            for (var j = 0, i = 0; j < h; j++) {
                var dy = j - cy;
                for (var q = 0; q < w; q++, i++) {
                    var dx = q - cx, d = dx * dx + dy * dy, l = d < r2 ? 1 - d / r2 : 0, b = bayer(q, j);
                    px[i] = l * 2.6 > b + 0.5 ? quente : l * 4.4 > b ? meia : breu;
                }
            }
            vagas.forEach(function (v) { // vaga-lumes aparecem no escuro
                v.a += 0.03; v.x += Math.cos(v.a) * 0.16; v.y += Math.sin(v.a * 1.3) * 0.12;
                if (Math.sin(t / 420 + v.f) < 0) return;
                var p = (v.y * h | 0) * w + (v.x * w | 0);
                v.x = (v.x + 1) % 1; v.y = (v.y + 1) % 1;
                if (p > 0 && p < px.length - w) { px[p] = px[p + 1] = px[p + w] = px[p + w + 1] = tom(LUME, 2); }
            });
            g.putImageData(img, 0, 0);
            if (!reduceMotion) raf = requestAnimationFrame(quadro);
        }
        function move(e) { x = e.clientX; y = e.clientY; if (reduceMotion && on) quadro(0); }
        function dedo(e) { if (e.touches[0]) move(e.touches[0]); }
        function tecla(e) { if (e.key === 'Escape') troca(); }
        function troca() {
            on = !on;
            todos('.pack-slot[data-item="lampada"]').forEach(function (b) { b.setAttribute('aria-pressed', on ? 'true' : 'false'); });
            if (on) {
                caixa = document.createElement('div'); caixa.className = 'escuro'; caixa.setAttribute('aria-hidden', 'true');
                c = document.createElement('canvas'); g = c.getContext('2d'); caixa.appendChild(c);
                sair = document.createElement('button'); sair.type = 'button'; sair.className = 'escuro-sair'; sair.textContent = 'Acender a luz';
                sair.addEventListener('click', troca);
                document.body.appendChild(caixa); document.body.appendChild(sair);
                x = window.innerWidth / 2; y = window.innerHeight / 2; raio = 0; vagas = [];
                for (var i = 0; i < 16; i++) vagas.push({ x: hash2(i, 1), y: hash2(i, 2), a: i, f: i * 1.7 });
                k = 4; mede();
                window.addEventListener('pointermove', move, { passive: true }); window.addEventListener('pointerdown', move, { passive: true });
                window.addEventListener('touchmove', dedo, { passive: true });
                window.addEventListener('resize', mede); document.addEventListener('keydown', tecla);
                quadro(0);
            } else {
                if (raf) cancelAnimationFrame(raf);
                raf = null;
                window.removeEventListener('pointermove', move); window.removeEventListener('pointerdown', move);
                window.removeEventListener('touchmove', dedo);
                window.removeEventListener('resize', mede); document.removeEventListener('keydown', tecla);
                caixa.remove(); sair.remove();
            }
        }
        return { troca: troca, aceso: function () { return on; } };
    })();

    // ── Retrato: o ponteiro é uma lente de 8 bits ────────────
    var RETRATO = ['#0b0b16', '#1d1a30', '#3a2f4a', '#5c4552', '#80584f', '#a8745c', '#cf9a76', '#efc49c', '#ffe6c8', '#6d7488', '#9aa1b3', '#c9ced8', '#ffb648', '#e4533f'].map(rgb);
    function iniciaRetrato() {
        var caixa = um('#retrato'), foto = caixa && um('img', caixa), dica = um('.portrait-hint');
        if (!caixa) return;
        var toque = window.matchMedia('(hover: none)').matches;
        if (dica) dica.textContent = toque ? 'Toque na foto' : 'Passe o mouse na foto';
        var c = document.createElement('canvas'), g = c.getContext('2d'), W = 88, H = Math.round(W * 1184 / 864), cor = null, img, out;
        var mx = W / 2, my = H / 2, raio = 0, quer = 0, cheio = null;
        c.width = W; c.height = H;
        var prepara = function () {
            if (cor || !foto.naturalWidth) return;
            var t = document.createElement('canvas'), k = t.getContext('2d');
            t.width = W; t.height = H;
            k.imageSmoothingQuality = 'high';
            k.drawImage(foto, 0, 0, W, H);
            try { var d = k.getImageData(0, 0, W, H).data; } catch (e) { return; }
            cor = new Uint32Array(W * H);
            for (var y = 0; y < H; y++) for (var x = 0; x < W; x++) {
                var i = (y * W + x) * 4, b = (bayer(x, y) - 0.5) * 34, r = d[i] * 1.12 + 6 + b, v = d[i + 1] * 1.1 + 4 + b, a = d[i + 2] * 1.1 + 6 + b, m = 1e9, q = 0;
                for (var p = 0; p < RETRATO.length; p++) {
                    var c1 = RETRATO[p], dr = r - (c1 >> 16 & 255), dv = v - (c1 >> 8 & 255), da = a - (c1 & 255), e = dr * dr * 0.9 + dv * dv * 1.4 + da * da * 0.7;
                    if (e < m) { m = e; q = c1; }
                }
                cor[y * W + x] = tom(q, 2);
            }
            img = g.createImageData(W, H); out = new Uint32Array(img.data.buffer);
            caixa.appendChild(c);
        };
        foto.addEventListener('load', prepara); prepara();
        var onde = function (e) { var r = caixa.getBoundingClientRect(); mx = (e.clientX - r.left) / r.width * W; my = (e.clientY - r.top) / r.height * H; };
        caixa.addEventListener('pointermove', function (e) { if (e.pointerType === 'mouse') { onde(e); quer = 27; } });
        caixa.addEventListener('pointerleave', function (e) { if (e.pointerType === 'mouse') quer = 0; });
        caixa.addEventListener('click', function (e) { // clique ou toque: a foto inteira vira 8 bits por um instante
            onde(e); quer = 190; clearTimeout(cheio);
            som.blip(79);
            cheio = setTimeout(function () { quer = 0; }, 3200);
            if (reduceMotion) { raio = 190; pinta(); }
        });
        function pinta() {
            if (!out) return;
            for (var y = 0, i = 0; y < H; y++) for (var x = 0; x < W; x++, i++) {
                var l = 1 - Math.hypot(x - mx, y - my) / (raio || 1);
                out[i] = raio > 0.5 && l * 3.2 > bayer(x, y) ? cor[i] : 0;
            }
            g.putImageData(img, 0, 0);
        }
        relogio.cena(caixa, function () {
            if (raio < 0.5 && !quer) { if (raio) { raio = 0; pinta(); } return; }
            raio += (quer - raio) * (quer > 60 ? 0.2 : 0.32);
            if (!quer && raio < 1) raio = 0;
            pinta();
        });
    }

    // ── Etapas da trajetória: lista e mapa andam juntos ──────
    function iniciaEtapas() {
        var lista = um('#paradas'), mapaEl = um('#mapa');
        if (!lista || !mapaEl) return;
        var itens = todos('.stop', lista), ativa = null;

        // duração contada como no LinkedIn: o mês de início e o de fim entram na conta
        var hoje = new Date();
        todos('.dur[data-de]').forEach(function (d) {
            var a = d.getAttribute('data-de').split('-'), b = d.getAttribute('data-ate'), n;
            b = b ? b.split('-') : [hoje.getFullYear(), hoje.getMonth() + 1];
            n = (b[0] * 12 + +b[1]) - (a[0] * 12 + +a[1]) + 1;
            var an = Math.floor(n / 12), me = n % 12, t = [];
            if (an) t.push(an + (an > 1 ? ' anos' : ' ano'));
            if (me) t.push(me + (me > 1 ? ' meses' : ' mês'));
            d.textContent = t.join(' e ');
        });

        var pintaAcesas = function () {
            var n = memoria.d.acesas.length, nav = um('.nav-lamps');
            itens.forEach(function (li) { li.classList.toggle('acesa', memoria.d.acesas.indexOf(li.getAttribute('data-parada')) >= 0); });
            if (nav) {
                nav.hidden = !n;
                todos('i', nav).forEach(function (p, i) { p.classList.toggle('acesa', memoria.d.acesas.indexOf(PARADAS[i].id) >= 0); });
                um('a', nav).setAttribute('aria-label', n + ' de 6 lanternas acesas no mapa');
            }
            var sala = um('#sala-secreta');
            if (sala) {
                um('.secret-count', sala).textContent = n === 6 && !memoria.d.fim ? 'Falta tocar na nascente' : n + ' de 6 lanternas';
                sala.classList.toggle('aberta', memoria.d.fim);
                um('.secret-closed', sala).hidden = memoria.d.fim;
                um('.secret-open', sala).hidden = !memoria.d.fim;
            }
            document.documentElement.classList.toggle('rio-aceso', memoria.d.fim);
        };
        pintaAcesas();
        document.addEventListener('rio:lanterna', pintaAcesas);
        document.addEventListener('rio:fim', pintaAcesas);
        document.addEventListener('rio:zera', pintaAcesas);

        var marca = function (id) { itens.forEach(function (li) { li.classList.toggle('ativa', li.getAttribute('data-parada') === id); }); };
        document.addEventListener('rio:chegou', function (e) { if (FICHA[e.detail.id]) marca(e.detail.id); });

        var raf = null, ve = function () {
            raf = null;
            // linha de leitura: com o mapa em cima, conta só o espaço que sobra embaixo dele
            var alt = window.innerHeight, r = lista.getBoundingClientRect(), m = mapaEl.getBoundingClientRect(), id = null;
            var linha = r.left > m.right - 4 ? alt * 0.46 : Math.min(alt * 0.8, m.bottom + (alt - m.bottom) * 0.42);
            if (r.top > window.innerHeight * 0.96 || r.bottom < 0) return;
            itens.forEach(function (li) { if (li.getBoundingClientRect().top <= linha) id = li.getAttribute('data-parada'); });
            id = id || itens[0].getAttribute('data-parada');
            if (id === ativa) return;
            ativa = id;
            marca(id);
            jogo.ir(id, true);
        };
        window.addEventListener('scroll', function () { if (raf === null) raf = requestAnimationFrame(ve); }, { passive: true });
        window.addEventListener('resize', ve);

        lista.addEventListener('click', function (e) {
            var b = e.target.closest('.stop-lamp');
            if (!b) return;
            var id = b.closest('.stop').getAttribute('data-parada');
            if (jogo.estado().em === id && memoria.d.acesas.indexOf(id) < 0) jogo.acao(); else jogo.ir(id);
        });

        // o mapa só é montado quando a seção se aproxima
        if (window.matchMedia('(hover: none)').matches) mapaEl.setAttribute('data-ajuda', mapaEl.getAttribute('data-ajuda-toque'));
        var feito = false, comeca = function () { if (feito) return; feito = true; jogo.inicia(mapaEl); ve(); };
        if (!('IntersectionObserver' in window)) { comeca(); return; }
        var io = new IntersectionObserver(function (en) { if (en.some(function (x) { return x.isIntersecting; })) { io.disconnect(); comeca(); } }, { rootMargin: '1400px' });
        io.observe(mapaEl);
    }

    // ── Contador do caso D4Sign: 400 mil por dia desde que a página abriu ──
    function iniciaContador() {
        var el = um('#contador-assinaturas');
        if (!el) return;
        var ant = -1;
        relogio.cena(el, function () {
            var n = Math.floor(performance.now() / 1000 * 400000 / 86400);
            if (n !== ant) { ant = n; el.textContent = FORMA.format(n); }
        });
    }

    // ── Rodapé: a mesma margem do rio, com a hora real de São Paulo ──
    // As seis lanternas daqui são as do mapa: só acendem se foram acesas lá.
    function emTela(w, h, fn) { // usa os pincéis do mapa em outra tela
        var o = [WW, WH, col, dep, wat, blk];
        WW = w; WH = h;
        col = new Int32Array(w * h); dep = new Uint16Array(w * h); wat = new Uint16Array(w * h); blk = new Uint8Array(GW * GH);
        fn();
        var r = col;
        WW = o[0]; WH = o[1]; col = o[2]; dep = o[3]; wat = o[4]; blk = o[5];
        return r;
    }
    var CEU = {
        noite: pal('#070b1c #0c1430 #142048 #20305f #33457a'),
        amanhecer: pal('#1b2350 #4a3a78 #9a5585 #e08a72 #ffcf8a'),
        dia: pal('#2a6fb0 #3f8cc8 #63abd9 #93cbe6 #c9e8ef'),
        entardecer: pal('#2a1f52 #6b2f68 #b8455e #ee7a4c #ffc257')
    };
    function horaSP() {
        var f = (window.location.search.match(/[?&]hora=(\d+(?:\.\d+)?)/) || [])[1];
        if (f) return +f;
        try {
            var p = new Intl.DateTimeFormat('en-GB', { timeZone: 'America/Sao_Paulo', hour: '2-digit', minute: '2-digit' }).format(new Date()).split(':');
            return +p[0] % 24 + p[1] / 60;
        } catch (e) { return new Date().getHours(); }
    }
    function iniciaPanorama() {
        var caixa = um('#panorama');
        if (!caixa) return;
        compilaTudo();
        var c = um('canvas', caixa), rel = um('.panorama-hora', caixa), v = { cx: 0, cy: 0, w: 0, h: 0 }, g = c.getContext('2d');
        var base, cinza, cor, hz, beira, luzes = [], janelas = [], estrelas = [], hora, quando, mx = -999, my = 0, luz = 0, quer = 0, notas = [], bx = 0, by = 0, minuto = -1;

        function pintaTudo() {
            hora = horaSP();
            quando = hora < 5 || hora >= 19.2 ? 'noite' : hora < 7 ? 'amanhecer' : hora < 16.8 ? 'dia' : 'entardecer';
            var ceu = CEU[quando], w = v.w, h = v.h, noite = quando === 'noite', dia = quando === 'dia';
            hz = Math.round(h * 0.6); beira = Math.round(h * 0.79);
            luzes = []; janelas = []; estrelas = [];
            base = emTela(w, h, function () {
                var x, y, i;
                cur = 0;
                for (y = 0; y < hz + 1; y++) for (x = 0; x < w; x++) put(x, y, ceu[clamp(Math.floor(y / hz * 4.6 + (bayer(x, y) - 0.5) * 1.1), 0, 4)]);
                // sol ou lua
                var q = clamp((hora - 5.6) / 13, 0, 1), sx = noite ? w * 0.7 : w * (0.08 + q * 0.84), sy = noite ? hz * 0.26 : hz * (0.86 - Math.sin(q * 3.14) * 0.66), r = noite ? 7 : 9;
                for (y = -r; y <= r; y++) for (x = -r; x <= r; x++) if (x * x + y * y <= r * r + 1 && !(noite && (x - 4) * (x - 4) + (y + 2) * (y + 2) < r * r - 4)) put(sx + x, sy + y, noite ? P.cal[4] : dia ? P.ouro[5] : P.ouro[4]);
                if (noite) for (i = 0; i < w / 7; i++) estrelas.push([hash2(i, 61) * w | 0, hash2(61, i) * hz * 0.72 | 0, hash2(i, 62) * 6]);
                // serra ao fundo, com as antenas do pico
                var longe = mix(ceu[3], P.breu, dia ? 0.35 : 0.55);
                for (x = 0; x < w; x++) {
                    var alto = 6 + fbm(x / 46, 5) * 13 + Math.max(0, 20 - Math.abs(x - w * 0.17) * 0.72);
                    for (y = hz - alto | 0; y < hz; y++) put(x, y, y - (hz - alto) < 1.5 ? mix(longe, ceu[4], 0.3) : longe);
                }
                [-3, 4].forEach(function (a) { var X = w * 0.17 + a; for (y = 0; y < 9; y++) put(X, hz - 25 - y, y % 3 ? P.pedra[2] : P.coral[3]); });
                // a cidade em duas fileiras
                for (var f = 0; f < 2; f++) {
                    var tom0 = mix(mix(ceu[2], P.breu, f ? 0.72 : 0.5), P.azul[1], dia ? 0.25 : 0.1);
                    for (x = -3; x < w;) {
                        var n = hash2(x + 7, f + 80), larg = 5 + (hash2(x, f + 90) * 8 | 0), centro = Math.exp(-Math.pow((x - w * 0.66) / (w * 0.2), 2));
                        var alt = (f ? 6 : 11) + n * 9 + centro * (f ? 13 : 22) * (0.45 + n * 0.7) | 0;
                        for (y = 0; y < alt; y++) for (i = 0; i < larg; i++) put(x + i, hz - 1 - y, i === 0 ? mix(tom0, ceu[4], 0.22) : y === alt - 1 ? mix(tom0, ceu[4], 0.3) : tom0);
                        if (n > 0.72) for (y = 0; y < 5; y++) put(x + (larg >> 1), hz - alt - 1 - y, tom0);
                        for (y = 3; y < alt - 1; y += 3) for (i = 2; i < larg - 1; i += 2) if (hash2(x + i, y + f * 50) < (dia ? 0.12 : 0.42)) {
                            put(x + i, hz - 1 - y, dia ? mix(tom0, P.cal[5], 0.4) : P.ouro[hash2(y, x + i) > 0.5 ? 4 : 3]);
                            if (!dia && hash2(i, y + x) > 0.9) janelas.push([x + i, hz - 1 - y, tom0]);
                        }
                        x += larg + (n > 0.55 ? 1 : 0);
                    }
                }
                // ponte de cabos
                var px = w * 0.36 | 0, topo = hz - 36, meio = Math.min(54, w * 0.16) | 0;
                for (i = 5; i <= meio; i += 5) for (var s = 0; s <= 40; s++) for (var l = -1; l < 2; l += 2) put(px + l * i * s / 40, lerp(topo + 2, hz - 5, s / 40), dia ? P.cal[4] : P.ouro[3]);
                for (y = topo; y < hz; y++) { var ab = (y - topo) * 0.17; put(px - ab, y, P.cal[3]); put(px - ab + 1, y, P.cal[1]); put(px + ab, y, P.cal[3]); put(px + ab + 1, y, P.cal[1]); }
                rect(px - meio - 8, hz - 5, meio * 2 + 17, 1, P.cal[4]); rect(px - meio - 8, hz - 4, meio * 2 + 17, 2, P.cal[1]);
                // margem de lá
                for (x = 0; x < w; x++) for (y = hz - 2 - (fbm(x / 6, 33) * 4 | 0); y < hz + 1; y++) if (Math.abs(x - px) > 9) put(x, y, P.mata[y < hz - 2 ? 2 : 1]);
                // daqui para baixo é água (-1) até a margem de cá ser pintada por cima
                col.fill(-1, (hz + 1) * w);
                // margem de cá
                for (x = 0; x < w; x++) {
                    var b = beira + (fbm(x / 17, 44) - 0.5) * 7 | 0;
                    for (y = b; y < h; y++) put(x, y, y === b ? P.grama[5] : y < b + 2 ? P.grama[1] : P.grama[clamp(Math.floor(0.7 + fbm(x / 30, y / 12) * 4 + (bayer(x, y) - 0.5) * 0.7), 0, 4)]);
                }
                for (i = 0; i < w / 6; i++) { x = hash2(i, 71) * w | 0; y = beira + 6 + hash2(71, i) * (h - beira - 8) | 0; put(x, y, P.grama[5]); put(x + 2, y, P.grama[5]); put(x + 1, y - 1, P.grama[4]); }
                var chao = beira + (h - beira) * 0.52 | 0;
                [[0.035, 'ipeRosa', 1], [0.13, 'mata', 0.9], [0.295, 'ipeAmarelo', 0.95], [0.46, 'mata', 0.85], [0.8, 'ipeRosa', 0.95], [0.875, 'mata', 1], [0.975, 'ipeAmarelo', 1.05]].forEach(function (a, i) {
                    if (w < 260 && i % 2) return;
                    ipe(w * a[0] | 0, chao + (i % 2) * 3 - 1, P[a[1]], i * 11 + 3, a[2]);
                });
                for (i = 0; i < 6; i++) { x = w * (0.085 + i * 0.166) | 0; y = chao + 5; poste(x, y); luzes.push([x, y]); }
                bx = w * (w < 260 ? 0.55 : 0.635) | 0; by = chao + 7;
            });
            cinza = new Uint32Array(w * h); cor = new Uint32Array(w * h);
            for (var i = 0; i < base.length; i++) if (base[i] >= 0) { cinza[i] = tom(base[i], 0); cor[i] = tom(base[i], 2); }
        }
        function mede() {
            var dpr = window.devicePixelRatio || 1, W = caixa.clientWidth, H = caixa.clientHeight, k = Math.max(1, Math.round((W > 700 ? 3 : 2) * dpr));
            var w = Math.ceil(W * dpr / k), h = Math.ceil(H * dpr / k);
            if (!w || (w === v.w && h === v.h)) return;
            v.w = c.width = w; v.h = c.height = h;
            c.style.width = w * k / dpr + 'px'; c.style.height = h * k / dpr + 'px';
            v.img = g.createImageData(w, h); v.out = new Uint32Array(v.img.data.buffer); v.luz = new Float32Array(w * h);
            pintaTudo();
        }
        function quadro(t, dt) {
            mede();
            if (!v.w) return;
            var w = v.w, h = v.h, out = v.out, fim = memoria.d.fim, x, y, i = 0, m = Math.floor(horaSP() * 60);
            if (m !== minuto) { minuto = m; var hh = Math.floor(m / 60), mm = m % 60; rel.textContent = 'Agora em São Paulo, ' + hh + 'h' + (mm < 10 ? '0' : '') + mm; }
            v.luz.fill(fim ? 1 : 0);
            if (!fim) {
                luz += (quer - luz) * 0.3;
                soma(v, bx, by - 10, 40, 1);
                if (luz > 2) soma(v, mx, my, luz, 1.2);
                luzes.forEach(function (l, i) { if (memoria.d.acesas.indexOf(PARADAS[i].id) >= 0) soma(v, l[0], l[1] - 18, 46, 1.2); });
            }
            for (y = 0; y < h; y++) {
                // a água espelha a outra margem, linha a linha, com um balanço
                var ys = Math.max(0, hz - 1 - ((y - hz) * 1.7 | 0)), des = Math.round(Math.sin(y * 1.9 + t * 2.1) * 1.4 + Math.sin(y * 0.7 - t * 1.3));
                for (x = 0; x < w; x++, i++) {
                    var on = v.luz[i] > bayer(x, y) * 0.5 + 0.08, fonte = on ? cor : cinza;
                    if (base[i] >= 0) { out[i] = fonte[i]; continue; }
                    var k = fonte[ys * w + clamp(x + des, 0, w - 1)], brilha = hash2(x + (t * 5 | 0) * (y & 1 ? 1 : -1) >> 3, y) > 0.94;
                    out[i] = (((k >>> 1) & 0x7f7f7f) + (on ? (brilha ? 0x6e5a38 : 0x3a2410) : (brilha ? 0x4a4642 : 0x16120e)) | 0xff000000) >>> 0;
                }
            }
            estrelas.forEach(function (e) { if (Math.sin(t * 1.3 + e[2]) > -0.3) out[e[1] * w + e[0]] = tom(P.cal[4], 2); });
            janelas.forEach(function (j, n) { if (Math.sin(t * 0.4 + n * 2.3) > 0.55 && j[0] >= 0 && j[0] < w) out[j[1] * w + j[0]] = tom(j[2], v.luz[j[1] * w + j[0]] > 0.5 ? 2 : 0); });
            for (i = 0; i < 3; i++) if (quando !== 'noite') { x = ((t * (2 + i) + i * w * 0.37) % (w + 30)) - 20; y = hz * (0.12 + i * 0.13) | 0; carimba(v, S.nuvem, x, y, 9999, false, v.luz[y * w + clamp(x | 0, 0, w - 1)] < 0.3); }
            luzes.forEach(function (l, i) {
                if (memoria.d.acesas.indexOf(PARADAS[i].id) < 0) return;
                [[-7, -19], [8, -19], [1, -30]].forEach(function (o) { halo(v, l[0] + o[0], l[1] + o[1], 11); carimba(v, S.aceso, l[0] + o[0] - 3, l[1] + o[1] - 3, 9999); });
            });
            // o quarteto da margem: um violino e três ouvintes
            var toca = t % 16 < 9;
            [[-30, 1, false], [27, 2, true], [52, -1, true]].forEach(function (b, i) {
                if (w < 260 && i > 1) return;
                var X = bx + b[0], Y = by + b[1], ap = v.luz[clamp(Y - 5, 0, h - 1) * w + clamp(X, 0, w - 1)] < 0.3;
                sombraMovel(v, X, Y, 10); carimba(v, toca ? S.capiC : S.capiA, X - 11, Y - 13, 9999, b[2], ap);
            });
            sombraMovel(v, bx, by, 6);
            carimba(v, toca ? ((t * 5 | 0) % 2 ? S.tocaA : S.tocaB) : S.frente, bx - 8, by - 19, 9999);
            if (toca && Math.random() < dt * 1.8) notas.push({ x: bx + 5, y: by - 20, t: 0, s: Math.random() > 0.5 ? 'nota' : 'nota2' });
            for (i = notas.length - 1; i >= 0; i--) { var n = notas[i]; n.t += dt; n.y -= 8 * dt; if (n.t > 2.2) { notas.splice(i, 1); continue; } carimba(v, S[n.s], n.x + Math.sin(n.t * 5) * 3, n.y, 9999); }
            g.putImageData(v.img, 0, 0);
        }
        caixa.addEventListener('pointermove', function (e) {
            var r = c.getBoundingClientRect();
            mx = (e.clientX - r.left) / r.width * v.w; my = (e.clientY - r.top) / r.height * v.h; quer = 52;
        });
        caixa.addEventListener('pointerleave', function () { quer = 0; });
        relogio.cena(caixa, quadro);
        document.addEventListener('rio:fim', function () { if (reduceMotion) quadro(4.2, 0); });
    }

    // ── Partida ──────────────────────────────────────────────
    function pronta(fn) {
        if (document.readyState !== 'loading') fn(); else document.addEventListener('DOMContentLoaded', fn);
    }
    pronta(function () {
        iniciaEtapas();
        iniciaBeirada();
        iniciaTelas();
        iniciaMochila();
        iniciaRetrato();
        iniciaContador();
        iniciaPanorama();
    });
})();
