/* ==========================================================
   季節の行事の飾り（クリスマスなど）

   日本時間の日付を見て、期間中だけ「上乗せ」のテーマ（shared/themes/〇〇.css）を読み込みます。
     クリスマス：毎年 12/18〜12/25 → shared/themes/2026-christmas.css
   今の季節テーマ（theme.css の @import）はそのまま残し、その上に飾りを足すだけです。

   お試し表示：URL に ?holiday=christmas を付けると期間外でも表示、?holiday=off で消します。
   ?theme=〇〇 でデザインのお試し表示をしているときは、?holiday= を付けない限り出しません。

   <script src="shared/holiday.js" data-fall> のように data-fall を付けたページ（トップページ）では、
   サンタ・トナカイ・プレゼントが画面の上から降ってきます。
   theme.css と theme-preview.js の後に読み込んでください。
========================================================== */
(function () {
    var HOLIDAYS = [
        // name: テーマ名（holiday-〇〇 のクラスにもなる）, css: shared/themes/ のファイル, from/to: 月日（MMDD）
        { name: 'christmas', css: '2026-christmas.css', from: 1218, to: 1225 },
    ];

    var script = document.currentScript;
    var params;
    try { params = new URLSearchParams(location.search); } catch (e) { params = null; }
    var forced = params ? params.get('holiday') : null;

    // 日本時間の「月日」を 1218 のような数にする
    var jst = new Date(Date.now() + 9 * 3600 * 1000);
    var mmdd = (jst.getUTCMonth() + 1) * 100 + jst.getUTCDate();

    var holiday = null;
    for (var i = 0; i < HOLIDAYS.length; i++) {
        var h = HOLIDAYS[i];
        if (forced ? forced === h.name : (mmdd >= h.from && mmdd <= h.to)) holiday = h;
    }
    if (!forced && params && params.get('theme')) holiday = null;
    if (!holiday) return;

    var link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = new URL('themes/' + holiday.css, script.src).href;
    document.head.appendChild(link);
    document.documentElement.classList.add('holiday-' + holiday.name);

    var imgBase = new URL('../img/themes/' + holiday.name + '/', script.src).href;
    var wantFall = script.hasAttribute('data-fall');

    function ready(fn) {
        if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', fn);
        else fn();
    }

    ready(function () {
        // 電飾：ロゴの帯があるページだけ
        var banner = document.querySelector('.banner-container');
        if (banner && holiday.name === 'christmas') {
            var lights = document.createElement('div');
            lights.className = 'xmas-lights';
            lights.setAttribute('aria-hidden', 'true');
            banner.appendChild(lights);
        }
        if (wantFall && holiday.name === 'christmas') startFalling();
    });

    function startFalling() {
        if (window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches) return;

        // 絵の名前・1マスの大きさに掛ける倍率・出やすさ
        var SPRITES = [
            { file: 'santa.svg',         w: 15, h: 16, weight: 3 },
            { file: 'reindeer.svg',      w: 16, h: 14, weight: 3 },
            { file: 'present-red.svg',   w: 9,  h: 9,  weight: 2 },
            { file: 'present-green.svg', w: 9,  h: 9,  weight: 2 },
            { file: 'candy.svg',         w: 6,  h: 8,  weight: 1 },
        ];
        var total = 0;
        for (var i = 0; i < SPRITES.length; i++) total += SPRITES[i].weight;

        var layer = document.createElement('div');
        layer.className = 'xmas-fall-layer';
        layer.setAttribute('aria-hidden', 'true');
        document.body.appendChild(layer);

        function pick() {
            var r = Math.random() * total;
            for (var i = 0; i < SPRITES.length; i++) {
                r -= SPRITES[i].weight;
                if (r < 0) return SPRITES[i];
            }
            return SPRITES[0];
        }

        function spawn() {
            if (document.hidden) return;
            var phone = window.innerWidth < 600;
            var max = phone ? 3 : 6;
            if (layer.childElementCount >= max) return;

            var s = pick();
            var dot = (phone ? 3 : 4) * (0.8 + Math.random() * 0.4); // 1マスの大きさ（少しばらつかせる）
            var item = document.createElement('div');
            item.className = 'xmas-fall';
            item.style.left = (Math.random() * 92 + 2) + '%';
            item.style.animationDuration = (11 + Math.random() * 8) + 's';
            var img = document.createElement('img');
            img.src = imgBase + s.file;
            img.alt = '';
            img.width = Math.round(s.w * dot);
            img.height = Math.round(s.h * dot);
            img.style.animationDuration = (1.6 + Math.random() * 1.4) + 's';
            item.appendChild(img);
            item.addEventListener('animationend', function (e) {
                if (e.target === item) item.remove();
            });
            layer.appendChild(item);
        }

        spawn();
        setInterval(spawn, 2600);
    }
})();
