// ==========================================================
// 📺 homekura-yt-proxy（Cloudflare Worker）
// YouTube Data API へのプロキシ。APIキーはサイトに書かず、Worker の Secret に置く。
//
// ■ /portal（まとめて取得・みんなで共有するキャッシュ付き）
//   配信ポータルが表示に使う「チャンネルアイコン・最新動画・配信中/配信予定の詳細」を1回でまとめて返す。
//   結果は Workers KV（全国共通の保存場所）に保存し、保存期間（初期値10分）の間は YouTube API を呼ばずに返す。
//   → 見に来る人が何人でも、YouTube API の使用量は「保存期間ごとに1回分（約30ユニット）」で固定になる。
//   例：/portal?ids=UCxxx,UCyyy&subs=UCzzz&ttl=600
//     ids  : メインチャンネルのID（アイコンと最新動画を取る）
//     subs : サブチャンネルのID（最新動画だけ取る。なければ省略）
//     ttl  : 保存期間（秒）。300（5分）〜21600（6時間）の範囲に丸める。省略時は600
//     news : タイトルにこの言葉が入った動画を、各チャンネルの直近10本から最新1本ずつ newsItems として返す
//            （トップページの「だいたい週刊homeクラNEWS」バナー用。配信中・配信予定の枠がある間や、
//             後から別の動画が出た後でも見つけられるようにするため）。省略時は newsItems なし
//
//     twitch : Twitch のログイン名（カンマ区切り）。その中で今 Twitch で配信している人を twitchLive として返す。
//              YouTube と同じ保存期間で一緒に保存する。省略時は twitchLive なし
//
//   返す内容：{ timestamp, chInfoMap, vItems, newsItems, twitchLive }
//     twitchLive：[{ login, name, title, game, startedAt, thumb, viewers, streamId }]（Twitch で配信中の人だけ）
//
// ■ /twitch-archives（Twitch の録画。YouTube API は使わない）
//   例：/twitch-archives?logins=aaa,bbb&ttl=600
//   配信開始から24時間以内の録画を1人1本まで返す。/portal と同じく保存期間の間はみんなで同じ結果を使う。
//   （Worker は1回の呼び出しで外への問い合わせが50回まで。録画は1人1回ずつ聞くので、/portal とは分けている）
//   返す内容：{ timestamp, archives: [{ login, id, title, url, thumb, createdAt, duration }] }
//   ※ news を付けた時は、見つけた回（公開済みのもの）を KV に記録していく（下の /news で一覧を返すため）
//
// ■ /pv/ページ名（各ページが開かれた時の知らせ。js/pageview.js が送る。YouTube API は使わない）
//   例：/pv/map?src=load
//   アクセス統計にパス /pv/ページ名 として記録するだけで、空の返事（204）を返す
//
// ■ /news（「だいたい週刊homeクラNEWS」の過去の回の一覧。YouTube API は使わない）
//   例：/news?tag=だいたい週刊homeクラNEWS
//     tag : /portal の news と同じ言葉
//   /portal が見つけて記録してきた回を、新しい順に返す。記録は期限なしで残る（KV がない時は残らない）
//   返す内容：{ episodes: [{ id, title, publishedAt, channelId, thumb }] }
//
// ■ /events（トップページのイベントの告知。YouTube API は使わない）
//   予定は KV（PORTAL_CACHE）のキー "events" に置く（元のデータは tools/private/events.json。GitHub には上げない）。
//   日本時間の今日から見て、告知の期間（イベントの notice 日前〜当日）に入ったものだけを返す。
//   先の予定は返さないので、サイトのソースを見ても分からない。
//   KV の中身：{ DEFAULT_NOTICE_DAYS: 7, events: [{ title, date: "YYYY-MM-DD", every?: "year", time?, notice?, url?, icon? }] }
//     every: "year" … 毎年その月日に出す。date は始まった日で、title の {n} を「何周年」の数字にする
//   返す内容：{ events: [{ title, date: "YYYY-MM-DD"（今回のイベントの日）, time, url, icon }] }（近い順）
//   /events?history=1 … これまでのイベント（イベントの日が今日まで・HISTORY_FROM の日から）を新しい順に返す（event-history.html）。
//     KV の中身の HISTORY_FROM: "YYYY-MM-DD"（今のシーズンが始まった日）。毎年のもの（every）と history: false のものは入れない
//
// ■ /channels・/playlistItems・/videos（これまでどおりの中継。キャッシュなし）
//   古いページ（ブラウザに残っている古いJSなど）が動き続けるように残している。YouTube に渡す項目は決めたものだけ。
//
// ■ これまでの Worker から引き継いでいること
//   ・変数 ALLOWED_ORIGIN（https://shun-chacha.github.io）以外のサイトのページからの呼び出しは断る
//   ・呼ばれるたびに、アクセス元の国・地域・都市などをログと Analytics Engine（バインディング YT_STATS）に記録する
//   ・APIキーは Secret の YOUTUBE_API_KEY
//   ・Twitch は Secret の TWITCH_CLIENT_ID・TWITCH_CLIENT_SECRET（dev.twitch.tv で登録したアプリ）。
//     ない時や Twitch がエラーの時は twitchLive を空にするだけで、YouTube の結果はそのまま返す
//
// ■ Cloudflare での設定（ダッシュボードで1回だけ）
//   1. Workers KV で名前空間を作る（例：homekura-portal-cache）
//   2. Worker の「設定 → バインディング」で KV を追加し、変数名を PORTAL_CACHE にする
//   ※ KV を付けなくても動くが、その場合はデータセンターごとの別々のキャッシュになる（効果が少し下がる）
// ==========================================================

const YT_API = 'https://www.googleapis.com/youtube/v3';

// 中継する窓口と、YouTube に渡してよい項目
const ALLOWED_PARAMS = {
    channels: ['id', 'part'],
    playlistItems: ['playlistId', 'part', 'maxResults'],
    videos: ['id', 'part']
};

const PORTAL_TTL_DEFAULT = 600;    // 10分
const PORTAL_TTL_MIN = 300;        // 短くしすぎて使用量が増えないよう、5分より短くはしない（トップページは 2026-11-30 から5分）
const PORTAL_TTL_MAX = 21600;      // 6時間
const ICON_TTL = 86400;            // チャンネルアイコンは24時間
const MAX_CHANNELS = 80;           // 1回に指定できるチャンネル数の上限（いたずらで大量に呼ばれないように）
const CHANNEL_ID_RE = /^UC[\w-]{22}$/;
const NEWS_TAG_MAX = 40;           // news（タイトルで探す言葉）の最大文字数
const NEWS_ARCHIVE_MAX = 500;      // /news に記録しておく回の上限（週1回なら約10年分）
const TWITCH_LOGIN_RE = /^[a-z0-9_]{3,25}$/;
const TWITCH_MAX = 100;            // Twitch の streams は1回で100人まで調べられる
const TWITCH_ARCHIVE_WINDOW = 24 * 60 * 60 * 1000;  // 録画は配信開始から24時間以内のものだけ返す（サイトの「配信アーカイブ」と同じ）

// タイトル比較用：全角・半角と大文字・小文字の違いをなくす（サイト側の比較と同じ）
function normTitle(s) {
    return (s || '').normalize('NFKC').toLowerCase();
}

function getApiKey(env) {
    return env.YOUTUBE_API_KEY || '';
}

// 許可したサイト（変数 ALLOWED_ORIGIN）から呼ばれた時だけ、ブラウザが結果を読めるようにする
function corsHeaders(request, env) {
    const origin = request.headers.get('Origin') || '';
    const allowedOrigin = env.ALLOWED_ORIGIN || '';
    const headers = {
        'Access-Control-Allow-Methods': 'GET, OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type',
        'Cache-Control': 'public, max-age=60',
        'Vary': 'Origin'
    };
    if (allowedOrigin && origin === allowedOrigin) headers['Access-Control-Allow-Origin'] = origin;
    return headers;
}

function json(request, env, body, status = 200, extra = {}) {
    return new Response(JSON.stringify(body), {
        status,
        headers: { 'Content-Type': 'application/json; charset=utf-8', ...corsHeaders(request, env), ...extra }
    });
}

// サイトが付けてくる「何がきっかけの読み込みか」（?src=）。決めた値以外は other、付いていなければ none
//   load=ページを開いた / auto=10分ごとの自動更新 / manual=更新ボタン / reserve=通知予約の切り替え / resume=離席から戻って再開
const ACCESS_SOURCES = ['load', 'auto', 'manual', 'reserve', 'resume'];

// 📊 アクセス元の地域をログと Analytics Engine に記録する（失敗しても処理は続ける）
//   blob1〜5: 国・地域・都市・データセンター・パス、blob6: きっかけ（ACCESS_SOURCES）
//   blob7: owner＝関係者のブラウザ（サイトを ?me=1 で開いて登録したもの）、
//          dev＝許可したサイト以外のページから（VS Code の Live Preview などで開いたとき。呼び出し自体は下で断る）、visitor＝それ以外
function recordAccess(request, env, url) {
    const { country, region, city, colo, timezone } = request.cf || {};
    const srcParam = url.searchParams.get('src');
    const src = srcParam === null ? 'none' : (ACCESS_SOURCES.includes(srcParam) ? srcParam : 'other');
    const origin = request.headers.get('Origin') || '';
    const fromOtherSite = Boolean(env.ALLOWED_ORIGIN && origin && origin !== env.ALLOWED_ORIGIN);
    const who = fromOtherSite ? 'dev' : (url.searchParams.get('who') === 'owner' ? 'owner' : 'visitor');
    console.log({
        message: '[homeクラ proxy] incoming request',
        path: url.pathname,
        src, who,
        country, region, city, colo, timezone
    });
    if (!env.YT_STATS) return;
    try {
        env.YT_STATS.writeDataPoint({
            blobs: [country || 'unknown', region || 'unknown', city || 'unknown', colo || 'unknown', url.pathname, src, who],
            doubles: [1],
            indexes: [country || 'unknown']
        });
    } catch (e) {
        console.error('writeDataPoint failed:', e);
    }
}

async function ytGet(path, params, env) {
    const url = new URL(`${YT_API}/${path}`);
    Object.entries(params).forEach(([k, v]) => url.searchParams.set(k, v));
    url.searchParams.set('key', getApiKey(env));
    const res = await fetch(url.toString());
    const data = await res.json().catch(() => ({}));
    if (!res.ok || data.error) {
        const err = new Error(`YouTube API ${path}: ${res.status} ${data.error?.message || ''}`);
        err.status = res.status;
        throw err;
    }
    return data;
}

// ---------- 保存場所（KV があれば KV、なければデータセンターごとのキャッシュ） ----------
async function storeGet(env, key) {
    if (env.PORTAL_CACHE) {
        return env.PORTAL_CACHE.get(key, 'json');
    }
    const hit = await caches.default.match(`https://portal-cache.internal/${key}`);
    return hit ? hit.json() : null;
}

// permanent：期限なしで残す（NEWS の回の記録用）。KV がない時は残し続けられないので、ほかと同じ7日
async function storePut(env, key, value, { permanent = false } = {}) {
    // 古いデータも「YouTube API が失敗した時の予備」として使うので、保存期間より長め（7日）に残しておく
    const body = JSON.stringify(value);
    if (env.PORTAL_CACHE) {
        await env.PORTAL_CACHE.put(key, body, permanent ? {} : { expirationTtl: 7 * 86400 });
        return;
    }
    await caches.default.put(`https://portal-cache.internal/${key}`, new Response(body, {
        headers: { 'Content-Type': 'application/json', 'Cache-Control': `max-age=${7 * 86400}` }
    }));
}

async function hashKey(prefix, text) {
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
    const hex = Array.from(new Uint8Array(digest)).slice(0, 16).map((b) => b.toString(16).padStart(2, '0')).join('');
    return `${prefix}:${hex}`;
}

// ---------- 「だいたい週刊homeクラNEWS」の回の記録（期限なし） ----------
function newsArchiveKey(tag) {
    return hashKey('news-archive', normTitle(tag));
}

async function getNewsArchive(env, tag) {
    return (await storeGet(env, await newsArchiveKey(tag))) || { episodes: [] };
}

// /portal が見つけた回のうち、公開済み（配信中・配信予定ではない）でまだ記録していないものを足す。
// 何も増えない時は書き込まない（KV の書き込み回数を増やさないため）
async function recordNewsEpisodes(env, tag, newsItems) {
    const found = (newsItems || []).filter((v) => v?.id && v.snippet?.liveBroadcastContent === 'none');
    if (!found.length) return;
    const key = await newsArchiveKey(tag);
    const archive = (await storeGet(env, key)) || { episodes: [] };
    const byId = new Map(archive.episodes.map((e) => [e.id, e]));
    let changed = false;
    found.forEach((v) => {
        const sn = v.snippet;
        const entry = {
            id: v.id,
            title: sn.title || '',
            publishedAt: sn.publishedAt || '',
            channelId: sn.channelId || '',
            thumb: sn.thumbnails?.maxres?.url || sn.thumbnails?.high?.url || ''
        };
        const old = byId.get(v.id);
        if (old && old.title === entry.title && old.thumb === entry.thumb) return;
        byId.set(v.id, entry);
        changed = true;
    });
    if (!changed) return;
    const episodes = [...byId.values()]
        .sort((a, b) => new Date(b.publishedAt || 0) - new Date(a.publishedAt || 0))
        .slice(0, NEWS_ARCHIVE_MAX);
    await storePut(env, key, { updatedAt: Date.now(), episodes }, { permanent: true });
}

async function handleNews(request, env, url) {
    const tag = (url.searchParams.get('tag') || '').trim().slice(0, NEWS_TAG_MAX);
    if (!tag) return json(request, env, { error: 'tag の指定がありません' }, 400);
    const archive = await getNewsArchive(env, tag);
    return json(request, env, { episodes: archive.episodes || [] });
}

// ---------- イベントの告知（/events） ----------
const EVENTS_KEY = 'events';
const DAY_MS = 24 * 60 * 60 * 1000;

// 日本時間の今日（その日の UTC 0時の時刻）
function todayJstUtc(now) {
    const d = new Date(now + 9 * 60 * 60 * 1000);
    return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
}

function activeEvents(data, now) {
    const today = todayJstUtc(now);
    const year = new Date(today).getUTCFullYear();
    const defNotice = Number.isFinite(data?.DEFAULT_NOTICE_DAYS) ? data.DEFAULT_NOTICE_DAYS : 7;
    const list = [];
    (Array.isArray(data?.events) ? data.events : []).forEach((ev) => {
        const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(ev?.date || '');
        if (!m) return;
        const notice = Number.isFinite(ev.notice) ? ev.notice : defNotice;
        const years = ev.every === 'year' ? [year, year + 1] : [+m[1]];
        years.forEach((y) => {
            const day = Date.UTC(y, +m[2] - 1, +m[3]);
            const left = Math.round((day - today) / DAY_MS);
            if (left < 0 || left > notice) return;
            const n = y - +m[1];
            if (ev.every === 'year' && n < 1) return;
            list.push({
                left,
                title: String(ev.title || '').replace('{n}', n),
                date: `${y}-${m[2]}-${m[3]}`,
                time: ev.time || '',
                url: /^https:\/\//.test(ev.url || '') ? ev.url : '',
                icon: ev.icon || ''
            });
        });
    });
    return list.sort((a, b) => a.left - b.left).map(({ left, ...rest }) => rest);
}

// これまでのイベント（今日までのもの）。新しい順
function pastEvents(data, now) {
    const today = todayJstUtc(now);
    const from = /^\d{4}-\d{2}-\d{2}$/.test(data?.HISTORY_FROM || '') ? data.HISTORY_FROM : '0000-00-00';
    return (Array.isArray(data?.events) ? data.events : [])
        .filter((ev) => /^\d{4}-\d{2}-\d{2}$/.test(ev?.date || '') && ev.every !== 'year' && ev.history !== false && ev.date >= from)
        .filter((ev) => {
            const [y, mo, d] = ev.date.split('-').map(Number);
            return Date.UTC(y, mo - 1, d) <= today;
        })
        .sort((a, b) => (b.date + (b.time || '')).localeCompare(a.date + (a.time || '')))
        .map((ev) => ({
            title: String(ev.title || ''),
            date: ev.date,
            time: ev.time || '',
            url: /^https:\/\//.test(ev.url || '') ? ev.url : '',
            icon: ev.icon || ''
        }));
}

async function handleEvents(request, env) {
    let data = null;
    // KV の読み取りはデータセンターごとに5分覚えておく（予定を書き換えてから最大5分で反映）
    if (env.PORTAL_CACHE) data = await env.PORTAL_CACHE.get(EVENTS_KEY, { type: 'json', cacheTtl: 300 });
    if (new URL(request.url).searchParams.get('history') === '1') {
        return json(request, env, { from: data?.HISTORY_FROM || '', events: pastEvents(data, Date.now()) }, 200, { 'Cache-Control': 'public, max-age=300' });
    }
    return json(request, env, { events: activeEvents(data, Date.now()) }, 200, { 'Cache-Control': 'public, max-age=300' });
}

// ---------- Twitch（今配信している人） ----------
function parseTwitchLogins(value) {
    return [...new Set((value || '').split(',').map((s) => s.trim().toLowerCase()).filter((s) => TWITCH_LOGIN_RE.test(s)))].slice(0, TWITCH_MAX);
}

// アプリ用のアクセストークン（約60日使える）。保存しておき、期限の1日前になったら取り直す
async function getTwitchToken(env, now, forceNew = false) {
    const key = 'twitch-app-token';
    if (!forceNew) {
        const saved = await storeGet(env, key);
        if (saved && saved.token && saved.expiresAt - 86400000 > now) return saved.token;
    }
    const url = new URL('https://id.twitch.tv/oauth2/token');
    url.searchParams.set('client_id', env.TWITCH_CLIENT_ID);
    url.searchParams.set('client_secret', env.TWITCH_CLIENT_SECRET);
    url.searchParams.set('grant_type', 'client_credentials');
    const res = await fetch(url.toString(), { method: 'POST' });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.access_token) throw new Error(`Twitch token: ${res.status} ${data.message || ''}`);
    await storePut(env, key, { token: data.access_token, expiresAt: now + (data.expires_in || 0) * 1000 });
    return data.access_token;
}

// Twitch API（helix）を呼ぶ。params の値が配列なら同じ名前で複数付ける
async function twitchGet(env, now, path, params) {
    const url = new URL(`https://api.twitch.tv/helix/${path}`);
    Object.entries(params).forEach(([k, v]) => (Array.isArray(v) ? v : [v]).forEach((x) => url.searchParams.append(k, x)));
    const call = async (token) => fetch(url.toString(), { headers: { 'Client-Id': env.TWITCH_CLIENT_ID, Authorization: `Bearer ${token}` } });
    let res = await call(await getTwitchToken(env, now));
    // トークンが取り消された・期限切れの時は、1回だけ取り直す
    if (res.status === 401) res = await call(await getTwitchToken(env, now, true));
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(`Twitch ${path}: ${res.status} ${data.message || ''}`);
    return data;
}

function twitchReady(env) {
    return Boolean(env.TWITCH_CLIENT_ID && env.TWITCH_CLIENT_SECRET);
}

async function getTwitchLive(env, logins, now) {
    if (!logins.length || !twitchReady(env)) return [];
    const data = await twitchGet(env, now, 'streams', { user_login: logins, first: String(TWITCH_MAX) });
    return (data.data || []).filter((s) => s.type === 'live').map((s) => ({
        login: (s.user_login || '').toLowerCase(),
        name: s.user_name || '',
        title: s.title || '',
        game: s.game_name || '',
        startedAt: s.started_at || '',
        thumb: (s.thumbnail_url || '').replace('{width}', '640').replace('{height}', '360'),
        viewers: s.viewer_count || 0,
        streamId: s.id || ''
    }));
}

// ログイン名 → Twitch のユーザーID（録画の一覧を取るのに必要）。変わることはまずないので7日保存し、足りない人だけ聞く
async function getTwitchUserIds(env, logins, now) {
    const key = 'twitch-user-ids';
    const saved = (await storeGet(env, key)) || { map: {} };
    const map = saved.map || {};
    const missing = logins.filter((l) => !(l in map));
    if (missing.length) {
        const data = await twitchGet(env, now, 'users', { login: missing });
        // 見つからなかったログイン名も ''（なし）として覚えておき、毎回聞き直さないようにする（7日で消える）
        missing.forEach((l) => { map[l] = ''; });
        (data.data || []).forEach((u) => { map[(u.login || '').toLowerCase()] = u.id; });
        await storePut(env, key, { map });
    }
    return map;
}

// 配信が終わった録画（アーカイブ）のうち、配信開始から TWITCH_ARCHIVE_WINDOW 以内の最新1本ずつ。
// いま配信中の録画（配信が続いている分）は入れない。録画を残さない設定の人は出てこない
async function getTwitchArchives(env, logins, now, liveStreams) {
    if (!logins.length || !twitchReady(env)) return [];
    const liveIds = new Set((liveStreams || []).map((s) => s.streamId).filter(Boolean));
    const ids = await getTwitchUserIds(env, logins, now);
    const results = await Promise.all(logins.filter((l) => ids[l]).map((login) =>
        twitchGet(env, now, 'videos', { user_id: ids[login], type: 'archive', first: '3' })
            .then((data) => {
                const v = (data.data || []).find((x) => !liveIds.has(x.stream_id) && now - new Date(x.created_at).getTime() < TWITCH_ARCHIVE_WINDOW);
                return v ? {
                    login,
                    id: v.id,
                    title: v.title || '',
                    url: v.url || `https://www.twitch.tv/videos/${v.id}`,
                    thumb: (v.thumbnail_url || '').replace('%{width}', '640').replace('%{height}', '360'),
                    createdAt: v.created_at || '',
                    duration: v.duration || ''
                } : null;
            })
            .catch((e) => { console.error(`Twitch videos (${login}) failed:`, e); return null; })
    ));
    return results.filter(Boolean);
}

function parseIds(value) {
    return (value || '').split(',').map((s) => s.trim()).filter((s) => CHANNEL_ID_RE.test(s));
}

// ---------- チャンネルアイコン（24時間保存） ----------
async function getIcons(env, ids, now) {
    const key = await hashKey('icons', ids.join(','));
    const saved = await storeGet(env, key);
    if (saved && now - saved.timestamp < ICON_TTL * 1000) return saved.data;

    const chInfoMap = {};
    for (let i = 0; i < ids.length; i += 50) {
        const data = await ytGet('channels', { id: ids.slice(i, i + 50).join(','), part: 'snippet' }, env);
        (data.items || []).forEach((item) => {
            chInfoMap[item.id] = { icon: item.snippet?.thumbnails?.medium?.url || '' };
        });
    }
    await storePut(env, key, { timestamp: now, data: chInfoMap });
    return chInfoMap;
}

// ---------- 最新動画・配信中/配信予定（サイトの index.html で以前やっていた処理と同じ） ----------
// newsTag を渡すと、タイトルにその言葉が入った動画（各チャンネル最新1本）も一緒に取り、newsItems として分けて返す。
// （vItems に混ぜると「新着動画」欄にも出てしまうため分けている。videos の呼び出し回数はほぼ増えない）
async function getVideos(env, playlistChannelIds, newsTag = '') {
    const playlistResults = await Promise.all(playlistChannelIds.map((id) =>
        ytGet('playlistItems', { playlistId: id.replace(/^UC/, 'UU'), part: 'snippet', maxResults: '10' }, env)
            .catch((e) => {
                // 動画が1本もないチャンネルなどは 404 になるので、そのチャンネルだけ飛ばす。割り当て切れ（403）などは全体を失敗にする
                if (e.status === 404) return null;
                throw e;
            })
    ));

    const videoIds = playlistResults.flatMap((r) => {
        const items = r?.items || [];
        // live/upcoming のものは「同日複数枠」に対応するため全部拾う
        const liveOrUpcoming = items.filter((i) => {
            const bc = i.snippet?.liveBroadcastContent;
            return bc === 'live' || bc === 'upcoming';
        });
        if (liveOrUpcoming.length > 0) {
            return liveOrUpcoming.map((i) => i.snippet?.resourceId?.videoId).filter(Boolean);
        }
        // live/upcoming が無ければ、新着表示判定用に直近2本まで候補として拾う
        return items.slice(0, 2).map((i) => i.snippet?.resourceId?.videoId).filter(Boolean);
    });

    // NEWS：各チャンネルの直近10本（新しい順）から、タイトルに newsTag が入った最初の1本（＝最新）。
    // 最新が配信予定・配信中の枠の時は、公開済みの最新回も一緒に取る（過去の回の記録から漏れないように）
    const tag = normTitle(newsTag);
    const newsIds = !tag ? [] : [...new Set(playlistResults.flatMap((r) => {
        const hits = (r?.items || []).filter((i) => normTitle(i.snippet?.title).includes(tag));
        const published = hits.find((i) => i.snippet?.liveBroadcastContent === 'none');
        return [hits[0], published].map((i) => i?.snippet?.resourceId?.videoId).filter(Boolean);
    }))];

    const allIds = [...new Set([...videoIds, ...newsIds])];
    const fetched = [];
    for (let i = 0; i < allIds.length; i += 50) {
        const data = await ytGet('videos', { id: allIds.slice(i, i + 50).join(','), part: 'snippet,liveStreamingDetails' }, env);
        fetched.push(...(data.items || []));
    }
    const mainSet = new Set(videoIds);
    const newsSet = new Set(newsIds);
    return {
        vItems: fetched.filter((v) => mainSet.has(v.id)),
        newsItems: fetched.filter((v) => newsSet.has(v.id))
    };
}

async function handlePortal(request, env, ctx, url) {
    const ids = parseIds(url.searchParams.get('ids'));
    const subs = parseIds(url.searchParams.get('subs'));
    if (!ids.length || ids.length + subs.length > MAX_CHANNELS) {
        return json(request, env, { error: 'ids の指定が正しくありません' }, 400);
    }
    const ttlParam = Number(url.searchParams.get('ttl')) || PORTAL_TTL_DEFAULT;
    const ttl = Math.min(PORTAL_TTL_MAX, Math.max(PORTAL_TTL_MIN, ttlParam));
    const newsTag = (url.searchParams.get('news') || '').trim().slice(0, NEWS_TAG_MAX);
    const twitchLogins = parseTwitchLogins(url.searchParams.get('twitch'));

    const now = Date.now();
    // news の有無・中身で返す内容が変わるので、保存場所も分ける（news なしの時は以前と同じ保存場所）
    const key = await hashKey('portal', `${ids.join(',')}|${subs.join(',')}${newsTag ? `|news:${newsTag}` : ''}${twitchLogins.length ? `|twitch:${twitchLogins.join(',')}` : ''}`);
    const saved = await storeGet(env, key);
    const age = saved ? Math.floor((now - saved.timestamp) / 1000) : null;

    if (saved && age < ttl) {
        return json(request, env, saved, 200, { 'X-Portal-Cache': 'hit', 'X-Portal-Age': String(age) });
    }

    try {
        // Twitch が失敗しても YouTube の結果は返す（twitchLive を空にするだけ）。
        // 録画（1人1回ずつ問い合わせる）はここでは取らない：Worker は1回の呼び出しで外への問い合わせが50回までなので、
        // YouTube（メンバー数＋α）と合わせると足りなくなる。録画は別の窓口 /twitch-archives で取る
        const twitchTask = getTwitchLive(env, twitchLogins, now).catch((e) => { console.error('getTwitchLive failed:', e); return []; });
        const [chInfoMap, { vItems, newsItems }, twitchLive] = await Promise.all([getIcons(env, ids, now), getVideos(env, [...ids, ...subs], newsTag), twitchTask]);
        const fresh = { timestamp: now, chInfoMap, vItems, newsItems, twitchLive };
        ctx.waitUntil(storePut(env, key, fresh));
        if (newsTag) ctx.waitUntil(recordNewsEpisodes(env, newsTag, newsItems).catch((e) => console.error('recordNewsEpisodes failed:', e)));
        return json(request, env, fresh, 200, { 'X-Portal-Cache': 'miss' });
    } catch (e) {
        // YouTube API が失敗した時（割り当て切れなど）は、古くても保存してある結果を返す
        if (saved) {
            return json(request, env, saved, 200, { 'X-Portal-Cache': 'stale', 'X-Portal-Age': String(age) });
        }
        return json(request, env, { error: String(e.message || e) }, 502);
    }
}

// /twitch-archives：Twitch の録画（配信開始から24時間以内・1人1本）。/portal と同じく、保存期間の間はみんなで同じ結果を使う。
// いま配信中の分（続いている録画）は入れないので、配信中かどうかもここで調べる（1回）
async function handleTwitchArchives(request, env, url) {
    const logins = parseTwitchLogins(url.searchParams.get('logins'));
    if (!logins.length) return json(request, env, { error: 'logins の指定がありません' }, 400);
    if (!twitchReady(env)) return json(request, env, { timestamp: Date.now(), archives: [] });
    const ttlParam = Number(url.searchParams.get('ttl')) || PORTAL_TTL_DEFAULT;
    const ttl = Math.min(PORTAL_TTL_MAX, Math.max(PORTAL_TTL_MIN, ttlParam));
    const now = Date.now();
    const key = await hashKey('twitch-archives', logins.join(','));
    const saved = await storeGet(env, key);
    const age = saved ? Math.floor((now - saved.timestamp) / 1000) : null;
    if (saved && age < ttl) return json(request, env, saved, 200, { 'X-Portal-Cache': 'hit', 'X-Portal-Age': String(age) });
    try {
        const live = await getTwitchLive(env, logins, now);
        const archives = await getTwitchArchives(env, logins, now, live);
        const fresh = { timestamp: now, archives };
        await storePut(env, key, fresh);
        return json(request, env, fresh, 200, { 'X-Portal-Cache': 'miss' });
    } catch (e) {
        if (saved) return json(request, env, saved, 200, { 'X-Portal-Cache': 'stale', 'X-Portal-Age': String(age) });
        return json(request, env, { error: String(e.message || e) }, 502);
    }
}

// これまでどおりの中継（決めた項目だけを YouTube に渡す）
async function handlePassThrough(request, env, path, url) {
    const target = new URL(`${YT_API}/${path}`);
    for (const p of ALLOWED_PARAMS[path]) {
        const v = url.searchParams.get(p);
        if (v !== null) target.searchParams.set(p, v);
    }
    target.searchParams.set('key', getApiKey(env));
    const res = await fetch(target.toString());
    return new Response(await res.text(), {
        status: res.status,
        headers: { 'Content-Type': 'application/json', ...corsHeaders(request, env) }
    });
}

export default {
    async fetch(request, env, ctx) {
        const url = new URL(request.url);
        recordAccess(request, env, url);

        if (request.method === 'OPTIONS') {
            return new Response(null, { headers: corsHeaders(request, env) });
        }
        if (request.method !== 'GET') {
            return new Response('Method Not Allowed', { status: 405 });
        }

        // 許可したサイト以外のページからの呼び出しは断る（Origin のない直接のアクセスは通す。これまでと同じ）
        const origin = request.headers.get('Origin') || '';
        const allowedOrigin = env.ALLOWED_ORIGIN || '';
        if (allowedOrigin && origin && origin !== allowedOrigin) {
            return json(request, env, { error: 'Origin not allowed' }, 403);
        }

        const path = url.pathname.replace(/^\/+|\/+$/g, '');
        // /pv/ページ名：各ページが開かれた時の知らせ（js/pageview.js）。上の recordAccess で記録済みなので、空の返事だけ返す（YouTube API は使わない）
        if (path.startsWith('pv/')) {
            return new Response(null, { status: 204, headers: { ...corsHeaders(request, env), 'Cache-Control': 'no-store' } });
        }
        if (path !== 'portal' && path !== 'news' && path !== 'twitch-archives' && path !== 'events' && !ALLOWED_PARAMS[path]) {
            return json(request, env, { error: 'Unknown endpoint' }, 404);
        }
        // /events はイベントの告知（KV の予定から、告知の期間に入ったものだけ）。YouTube API は使わない
        if (path === 'events') return handleEvents(request, env);
        // /news は記録した一覧を返すだけで YouTube API を使わない
        if (path === 'news') return handleNews(request, env, url);
        // /twitch-archives は Twitch だけを使う（YouTube API は使わない）
        if (path === 'twitch-archives') return handleTwitchArchives(request, env, url);
        if (!getApiKey(env)) {
            return json(request, env, { error: 'Server not configured (missing YOUTUBE_API_KEY secret)' }, 500);
        }
        if (path === 'portal') return handlePortal(request, env, ctx, url);
        return handlePassThrough(request, env, path, url);
    }
};
