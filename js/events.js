// 📅 イベントの告知（ロゴの下の帯）
//   ・予定は Worker の /events から取る（予定の元は tools/private/events.json → KV。GitHub には上げない）。
//     Worker は告知の期間（イベントの7日前〜当日など）に入ったものだけを返すので、先の予定はサイトから見えない
//   ・「あと○日」、前日は「明日！」、当日は「本日！」と出す。日付は日本時間で数える
//   ・開いたまま日付が変わったら取り直す（1分ごと・タブに戻った時に日付を確かめる）。
//     日付が同じでも、30分たってからタブに戻った時は取り直す（予定を書き足した時に届くように）
(function () {
    const MAX_SHOW = 5; // 1か所で切り替えて出すので、近い順に5件まで
    const DAY = 24 * 60 * 60 * 1000;
    const REFETCH_MS = 30 * 60 * 1000;
    const proxy = ((window.CONFIG && window.CONFIG.YOUTUBE_PROXY_URL) || '').replace(/\/$/, '');
    if (!proxy) return;

    // 日本時間の今日（その日の UTC 0時の時刻）
    function todayJst() {
        const d = new Date(Date.now() + 9 * 60 * 60 * 1000);
        return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
    }

    function esc(s) {
        return String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    }

    let events = [];
    function render(today) {
        const bar = document.getElementById('eventBar');
        if (!bar) return;
        const list = events.map(ev => {
            const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(ev.date || '');
            if (!m) return null;
            const day = Date.UTC(+m[1], +m[2] - 1, +m[3]);
            return { ev, day, left: Math.round((day - today) / DAY) };
        }).filter(x => x && x.left >= 0).sort((a, b) => a.left - b.left).slice(0, MAX_SHOW);
        if (!list.length) { bar.innerHTML = ''; bar.style.display = 'none'; return; }
        bar.innerHTML = list.map(({ ev, day, left }) => {
            const d = new Date(day);
            const when = `${d.getUTCMonth() + 1}/${d.getUTCDate()}${ev.time ? ` ${esc(ev.time)}〜` : ''}`;
            const count = left === 0 ? '本日！' : left === 1 ? '明日！' : `あと${left}日`;
            // スマホ（shared/notice-line.css）だけ、「あと○日」の前に月日（mm/dd）を出す。PC は後ろの ev-when に日付・時刻が出る。
            // 前日・当日で時刻が分かっている時は、月日の代わりに時刻（21:00〜）を出す（日にちは「明日！」「本日！」で分かるので）
            const md = left <= 1 && ev.time
                ? `${esc(ev.time)}〜`
                : `${String(d.getUTCMonth() + 1).padStart(2, '0')}/${String(d.getUTCDate()).padStart(2, '0')}`;
            const inner =
                `<span class="ev-icon" aria-hidden="true">${esc(ev.icon || '📅')}</span>` +
                // ev-body は PC では枠なし（display: contents）。スマホの1行表示で、名前〜日付を2行までに折り返すためのまとまり
                `<span class="ev-body"><span class="ev-title">${esc(ev.title)}</span> ` +
                `<span class="ev-md">${md}</span> ` +
                `<span class="ev-count">${count}</span> ` +
                `<span class="ev-when">${when}</span></span>` +
                (ev.url ? '<span class="ev-more" aria-hidden="true">詳細 ›</span>' : '');
            const cls = `ev-item${left === 0 ? ' today' : left === 1 ? ' soon' : ''}`;
            return /^https:\/\//.test(ev.url || '')
                ? `<a class="${cls}" href="${esc(ev.url)}" target="_blank" rel="noopener">${inner}</a>`
                : `<div class="${cls}">${inner}</div>`;
        }).join('');
        bar.style.display = '';
    }
    // 試す用（開発者ツールから）：window.homekuraEventsPreview([{ title, date, icon }], "2026-12-09")
    window.homekuraEventsPreview = (list, ymd) => {
        events = list || [];
        const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(ymd || '');
        render(m ? Date.UTC(+m[1], +m[2] - 1, +m[3]) : todayJst());
    };

    let lastDay = null, lastFetch = 0;
    async function load() {
        lastFetch = Date.now();
        try {
            // 関係者のブラウザなら who=owner を付ける（アクセス解析で一般の人と分けるため。js/stats-owner.js）
            const owner = window.HomekuraStats && window.HomekuraStats.isOwner() ? '?who=owner' : '';
            const res = await fetch(`${proxy}/events${owner}`);
            if (!res.ok) return;
            const data = await res.json();
            events = Array.isArray(data.events) ? data.events : [];
        } catch (_) { /* 取れない時は前の表示のまま */ }
        render(todayJst());
    }
    function check() {
        if (document.hidden) return;
        const t = todayJst();
        if (t !== lastDay) { lastDay = t; load(); return; }
        if (Date.now() - lastFetch > REFETCH_MS) load();
    }
    function start() {
        lastDay = todayJst();
        load();
        setInterval(() => { if (todayJst() !== lastDay) check(); }, 60 * 1000);
        document.addEventListener('visibilitychange', check);
        window.addEventListener('focus', check);
        window.addEventListener('pageshow', check);
    }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
    else start();
})();
