// 🎂 メンバーの誕生日
//   ・トップページに「今月と来月の誕生日」を出す（名前の横にケーキの印）
//   ・誕生日の当日は、その人のアイコンが画面いっぱいにふわふわ浮かぶ（タップでもう一度）
//   ・メンバー一覧の名前の横にも印を付ける（index.html の renderGrids から birthdayMark(ch) を呼ぶ）
//   ・ページを開いたまま日付が変わったら（0時を過ぎたら）表示を作り直す。裏のタブ・スリープ中はタイマーが
//     止まるので、タブに戻った時・画面が点いた時にも日付を確かめ直す
// 誕生日は js/data/config.js の各メンバーの "birthday": "MM-DD"（年は入れない）。
// 日付は日本時間で判定する。試すときは URL の末尾に ?bday=12-01 のように付けると、その日として表示する。
(function () {
    const FLOAT_COUNT = 16;        // 1回に浮かべるアイコンの数（誕生日の人が複数なら分け合う）
    const FLOAT_ROUNDS = 2;        // ページを開いたときに何周ぶん浮かべるか

    function todayJst() {
        const m = /[?&]bday=(\d{2})-(\d{2})/.exec(location.search);
        if (m) return { month: +m[1], day: +m[2] };
        const d = new Date(Date.now() + 9 * 60 * 60 * 1000);
        return { month: d.getUTCMonth() + 1, day: d.getUTCDate() };
    }

    function avatarOf(ch) {
        const raw = (ch.avatarImg || '').trim();
        if (raw) {
            const noExt = raw.replace(/\.(png|jpg|jpeg|gif|svg)$/i, '');
            return noExt.includes('/') ? `${noExt}.png` : `avatars/${noExt}.png`;
        }
        if (ch.minecraftId) return `avatars/${ch.minecraftId.trim()}.png`;
        return 'avatars/fallback.svg';
    }

    function esc(s) {
        return String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    }

    let today = todayJst();
    // ?bday= で試しているときは、年間リストへのリンクにも同じ日付を引き継ぐ
    const testMatch = /[?&]bday=(\d{2}-\d{2})/.exec(location.search);
    const testParam = testMatch ? `?bday=${testMatch[1]}` : '';
    let nextMonth = today.month % 12 + 1;
    const members = ((window.CONFIG && window.CONFIG.DEFAULT_CHANNELS) || [])
        .filter(ch => !ch.hidden && /^\d{2}-\d{2}$/.test(ch.birthday || ''))
        .map(ch => {
            const [month, day] = ch.birthday.split('-').map(Number);
            return { ch, month, day };
        });
    // 名前だけでなく YouTube の id でも引けるようにする（管理画面で名前を変えた場合にも印が付くように）
    const byKey = new Map();
    members.forEach(b => { byKey.set(b.ch.id, b); byKey.set(b.ch.name, b); });

    function status(b) {
        if (b.month === today.month && b.day === today.day) return 'today';
        if (b.month === today.month && b.day < today.day) return 'past';
        if (b.month === today.month || b.month === nextMonth) return 'soon';
        return '';
    }

    // メンバー一覧の名前の横に付ける印（今月・来月の人だけ）
    window.birthdayMark = function (ch) {
        const b = byKey.get(ch.id) || byKey.get(ch.name);
        if (!b) return '';
        const s = status(b);
        if (!s || s === 'past') return '';
        const label = `${b.month}月${b.day}日生まれ`;
        return s === 'today'
            ? `<span class="bday-mark today" title="今日は誕生日！（${label}）">🎉</span>`
            : `<span class="bday-mark" title="${label}">🎂</span>`;
    };

    function renderSection(first) {
        const box = document.getElementById('birthdaySection');
        if (!box) return [];
        // data-mode="year"（birthday.html）なら1月〜12月の全部、そうでなければ今月と来月だけ
        const year = box.dataset.mode === 'year';
        const months = year ? [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12] : [today.month, nextMonth];
        const groups = months.map(month => ({
            month,
            list: members.filter(b => b.month === month).sort((a, b) => a.day - b.day)
        })).filter(g => g.list.length);
        if (!groups.length) { box.style.display = 'none'; return []; }

        const todays = [];
        box.querySelector('.bday-groups').innerHTML = groups.map(g => `
            <div class="bday-group${year && g.month === today.month ? ' current' : ''}" data-month="${g.month}">
                <div class="bday-month">${g.month}月${year && g.month === today.month ? '<span class="bday-this-month">今月</span>' : ''}</div>
                <div class="bday-list">${g.list.map(b => {
                    const s = status(b);
                    if (s === 'today') todays.push(b);
                    const inner = `
                        <img class="bday-icon" src="${esc(avatarOf(b.ch))}" alt="" loading="lazy" onerror="this.onerror=null;this.src='avatars/fallback.svg'">
                        <span class="bday-name">${esc(b.ch.name)}</span>
                        <span class="bday-date">${b.month}/${b.day}</span>
                        <span class="bday-cake" aria-hidden="true">${s === 'today' ? '🎉' : '🎂'}</span>`;
                    return s === 'today'
                        ? `<button type="button" class="bday-item today" data-bday-replay title="タップするともう一度お祝い">${inner}<span class="bday-today">今日！</span></button>`
                        : `<span class="bday-item${b.month === today.month ? ' this-month' : ''}">${inner}</span>`;
                }).join('')}</div>
            </div>`).join('');

        const msg = box.querySelector('.bday-message');
        if (todays.length) {
            msg.innerHTML = `🎉 今日は ${todays.map(b =>
                `<a href="https://youtube.com/channel/${esc(b.ch.id)}" target="_blank" rel="noopener">${esc(withSan(b.ch.name))}</a>`
            ).join('・')} の誕生日！ おめでとうございます！`;
            msg.style.display = '';
            box.classList.add('has-today');
        } else {
            msg.innerHTML = '';
            msg.style.display = 'none';
            box.classList.remove('has-today');
        }
        box.style.display = '';
        box.querySelectorAll('a[data-bday-year]').forEach(a => { a.href = `birthday.html${testParam}`; });
        box.querySelectorAll('[data-bday-replay]').forEach(btn =>
            btn.addEventListener('click', () => floatIcons(todays, 1)));
        // 年間の一覧では、今月（今月に誰もいなければ次に誕生日がある月）が先頭に来るまでスクロールする
        if (year && first) {
            const order = m => (m - today.month + 12) % 12;
            const target = groups.slice().sort((a, b) => order(a.month) - order(b.month))[0];
            const el = target && box.querySelector(`[data-month="${target.month}"]`);
            if (el) requestAnimationFrame(() => el.scrollIntoView({ block: 'start' }));
        }
        return todays;
    }

    // 「〇〇さん」。名前が「さん」「先生」などで終わる人には付けない
    function withSan(name) {
        return /(さん|先生|くん|ちゃん|様)$/.test(name) ? name : `${name}さん`;
    }

    // スマホだけに出す帯（index.html のロゴの下）：当日の「〇〇さん HAPPY BIRTHDAY」と、一覧ページへのリンク
    function renderStrip(todays) {
        const strip = document.getElementById('birthdayStrip');
        if (!strip) return;
        if (!members.length) return;
        strip.innerHTML =
            (todays.length
                ? `<button type="button" class="bday-strip-hb" title="タップするともう一度お祝い">🎉 ${todays.map(b => esc(withSan(b.ch.name))).join('・')} <span class="hb">HAPPY BIRTHDAY</span> 🎉</button>`
                : '') +
            `<a class="bday-strip-link" href="birthday.html${testParam}">🎂 <span><span class="bday-strip-long">メンバー</span>誕生日</span> <span class="arrow">›</span></a>`;
        strip.style.display = 'flex';
        const hb = strip.querySelector('.bday-strip-hb');
        if (hb) hb.addEventListener('click', () => floatIcons(todays, 1));
    }

    // 誕生日の人のアイコンを、画面の下から上へ風船のように浮かべる
    let floatLayer = null;
    function floatIcons(todays, rounds) {
        if (!todays.length) return;
        if (window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches) return;
        if (floatLayer) floatLayer.remove();
        floatLayer = document.createElement('div');
        floatLayer.className = 'bday-float-layer';
        floatLayer.setAttribute('aria-hidden', 'true');
        const small = window.innerWidth < 600;
        let longest = 0;
        for (let i = 0; i < FLOAT_COUNT; i++) {
            const b = todays[i % todays.length];
            const img = document.createElement('img');
            img.className = 'bday-float';
            img.src = avatarOf(b.ch);
            img.alt = '';
            const size = (small ? 36 : 48) + Math.random() * (small ? 28 : 40);
            const dur = 7 + Math.random() * 5;
            const delay = Math.random() * 6;
            longest = Math.max(longest, delay + dur * rounds);
            img.style.cssText =
                `left:${Math.random() * 92}%;width:${size}px;height:${size}px;` +
                `animation-duration:${dur}s,${2 + Math.random() * 2}s;animation-delay:${delay}s,0s;` +
                `animation-iteration-count:${rounds},infinite;--sway:${(Math.random() * 60 - 30).toFixed(0)}px;` +
                `--tilt:${(Math.random() * 30 - 15).toFixed(0)}deg`;
            floatLayer.appendChild(img);
        }
        document.body.appendChild(floatLayer);
        const layer = floatLayer;
        setTimeout(() => { if (floatLayer === layer) { layer.remove(); floatLayer = null; } }, (longest + 1) * 1000);
    }

    // メンバー一覧（index.html の .row-name[data-bday-ch]）の印を付け直す
    function remarkList() {
        document.querySelectorAll('[data-bday-ch]').forEach(el => {
            el.querySelectorAll('.bday-mark').forEach(m => m.remove());
            el.insertAdjacentHTML('beforeend', window.birthdayMark({ id: el.dataset.bdayCh, name: el.dataset.bdayName }));
        });
    }

    // 日付が変わっていたら作り直す。新しい日が誰かの誕生日なら、アイコンを浮かべる
    //（タブが裏にある時は、見に戻ってきた時に浮かべる）
    let pendingFloat = null;
    function checkDay() {
        const t = todayJst();
        if (t.month === today.month && t.day === today.day) return;
        today = t;
        nextMonth = today.month % 12 + 1;
        const todays = renderSection(false);
        renderStrip(todays);
        remarkList();
        if (!todays.length) { pendingFloat = null; return; }
        if (document.hidden) pendingFloat = todays;
        else floatIcons(todays, FLOAT_ROUNDS);
    }
    function onBack() {
        if (document.hidden) return;
        checkDay();
        if (pendingFloat) { const p = pendingFloat; pendingFloat = null; floatIcons(p, FLOAT_ROUNDS); }
    }

    function start() {
        const todays = renderSection(true);
        renderStrip(todays);
        floatIcons(todays, FLOAT_ROUNDS);
        if (testParam) return; // ?bday= で日付を決めて試している時は、日付は変わらない
        setInterval(checkDay, 60 * 1000);
        document.addEventListener('visibilitychange', onBack);
        window.addEventListener('focus', onBack);
        window.addEventListener('pageshow', onBack);
    }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
    else start();
})();
