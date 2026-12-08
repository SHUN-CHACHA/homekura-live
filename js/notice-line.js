// 📣 ロゴの下のお知らせを1か所にまとめて切り替える（PC・スマホ）（shared/notice-line.css と組）
//   ・イベントの告知（js/events.js）と「〇〇さん HAPPY BIRTHDAY」（js/birthday.js）を同じ場所に重ねて、4秒ごとに切り替える
//   ・当日のもの（本日のイベント・誕生日）を先に出す。左右にスワイプ、または「1/3」を押しても送れる
//   ・動きを減らす設定の人には自動では切り替えない（スワイプ・ボタンでは送れる）
//   ・PC（600px 以上）はイベントだけを切り替える（誕生日は別の欄）。マウスを乗せている間は止める
(function () {
    const INTERVAL_MS = 4000;
    const phone = window.matchMedia('(max-width: 599px)');
    const calm = window.matchMedia('(prefers-reduced-motion: reduce)');

    function start() {
        const line = document.getElementById('noticeLine');
        const count = document.getElementById('noticeCount');
        if (!line || !count) return;

        let slides = [], idx = 0, timer = null, holdUntil = 0;

        function collect() {
            const ev = [...line.querySelectorAll('#eventBar .ev-item')];
            // 誕生日はスマホだけ（PC は下の「今月と来月の誕生日」の欄に出る）
            const hb = phone.matches ? [...line.querySelectorAll('#birthdayStrip .bday-strip-hb')] : [];
            // 当日のイベント → 誕生日 → ほかのイベント（近い順）
            const today = ev.filter(el => el.classList.contains('today'));
            const rest = ev.filter(el => !el.classList.contains('today'));
            return [...today, ...hb, ...rest];
        }

        function show(i) {
            if (!slides.length) return;
            idx = (i + slides.length) % slides.length;
            slides.forEach((el, k) => el.classList.toggle('is-on', k === idx));
            count.textContent = `${idx + 1}/${slides.length}`;
        }

        function refresh() {
            const current = slides[idx];
            line.querySelectorAll('.notice-slide').forEach(el => el.classList.remove('notice-slide', 'is-on'));
            slides = collect();
            slides.forEach(el => el.classList.add('notice-slide'));
            line.classList.toggle('has-slides', slides.length > 0);
            count.hidden = slides.length < 2;
            // 作り直された時は、同じ順番の場所から続ける
            const keep = slides.indexOf(current);
            show(keep >= 0 ? keep : Math.min(idx, Math.max(0, slides.length - 1)));
        }

        function tick() {
            if (calm.matches || document.hidden || hovering) return;
            if (Date.now() < holdUntil || slides.length < 2) return;
            show(idx + 1);
        }

        function step(d) {
            show(idx + d);
            holdUntil = Date.now() + INTERVAL_MS * 2; // 手で送った後は少し長めに止める
        }

        // 中身が作り直されたら（日付が変わった・予定を取り直した等）数え直す
        const mo = new MutationObserver(() => {
            mo.disconnect();
            refresh();
            observe();
        });
        function observe() {
            ['eventBar', 'birthdayStrip'].forEach(id => {
                const el = document.getElementById(id);
                if (el) mo.observe(el, { childList: true });
            });
        }

        count.addEventListener('click', () => step(1));

        // PC：マウスを乗せている間は止める（読んでいる途中で変わらないように）
        let hovering = false;
        line.addEventListener('mouseenter', () => { hovering = true; });
        line.addEventListener('mouseleave', () => { hovering = false; holdUntil = Date.now() + INTERVAL_MS / 2; });

        // PC ⇔ スマホの幅をまたいだら数え直す（誕生日を入れる・外す）
        phone.addEventListener('change', refresh);

        let sx = null, sy = null;
        line.addEventListener('touchstart', e => {
            const t = e.touches[0]; sx = t.clientX; sy = t.clientY;
            holdUntil = Date.now() + INTERVAL_MS; // 触っている間は止める
        }, { passive: true });
        line.addEventListener('touchend', e => {
            if (sx === null) return;
            const t = e.changedTouches[0];
            const dx = t.clientX - sx, dy = t.clientY - sy;
            sx = sy = null;
            if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy) * 1.5 && slides.length > 1) step(dx < 0 ? 1 : -1);
        }, { passive: true });

        refresh();
        observe();
        timer = setInterval(tick, INTERVAL_MS);
    }

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
    else start();
})();
