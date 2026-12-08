// 📆 ロゴの下の「homeクラ 開始から ○日目 ・ Season3 開幕から ○日目」（index.html の #daysSince）
//   ・数える元の日は各 span の data-since="YYYY-MM-DD"（日本時間）。始まった日を「1日目」と数える
//   ・開いたまま日付が変わったら数え直す（1分ごと・タブに戻った時）
(function () {
    const DAY = 24 * 60 * 60 * 1000;
    function todayJst() {
        const d = new Date(Date.now() + 9 * 60 * 60 * 1000);
        return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
    }
    function render() {
        const today = todayJst();
        document.querySelectorAll('#daysSince [data-since]').forEach(el => {
            const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(el.dataset.since || '');
            if (!m) return;
            const n = Math.round((today - Date.UTC(+m[1], +m[2] - 1, +m[3])) / DAY) + 1;
            const num = el.querySelector('.ds-num');
            if (num) num.textContent = n >= 1 ? n.toLocaleString('ja-JP') : '-';
        });
        const box = document.getElementById('daysSince');
        if (box) box.hidden = false;
    }
    function start() {
        render();
        setInterval(render, 60 * 1000);
        document.addEventListener('visibilitychange', () => { if (!document.hidden) render(); });
    }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
    else start();
})();
