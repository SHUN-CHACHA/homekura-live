// ==========================================================
// 🏃 マイクラリレー 2026 〜クールに決めよう！〜（Minecraft 公式のイベント・2026/12/26）
// 出演 41 組のうち、homeクラ・アツクラに関係のある人だけの時間割。
// 使うところ：トップページ（index.html）の「マイクラリレー配信中」のブロック（当日だけ出る）と、時間割のページ（relay-2026.html）
// 元：https://www.minecraft.net/ja-jp/article/minecraft-relay-2026-cool-jp の時間割
//
//   time  : 公開が始まる時刻（日本時間）  min : 枠の長さ（分）
//   group : home＝homeクラ枠、atsu＝アツクラ枠
//   ids   : 動画を探す YouTube チャンネル（サブチャンネルも入れる）
//   member: true なら Season3 のメンバー（config.js にいるので、いつもの取得で動画が手に入る）。
//           false の人は、ブロックを出す間（showFrom〜day）だけ Worker の /portal の subs に足して動画を探す
// ==========================================================
window.HOMEKURA_RELAY = {
    day: '2026-12-26',
    showFrom: '2026-12-25',   // トップページのブロックを出し始める日（日本時間の 0:00 から。day の終わりまで出る）
    title: 'マイクラリレー 2026',
    page: 'relay-2026.html',
    xUrl: 'https://x.com/minecraftjapan/status/2133094779965837713',
    articleUrl: 'https://www.minecraft.net/ja-jp/article/minecraft-relay-2026-cool-jp',
    slots: [
        { time: '11:30', min: 15, name: 'ウドン',                   group: 'home', member: true,  ids: ['UC8WvsghW1a2JUIuHBu8qz7w', 'UCUftwHdRWO-ckevvKd7P4bQ'], url: 'https://www.youtube.com/channel/UC8WvsghW1a2JUIuHBu8qz7w' },
        { time: '11:45', min: 15, name: 'さかいさんだー',           group: 'home', member: true,  ids: ['UCuk8ABJTVWiApYlEojW_QrA'], url: 'https://www.youtube.com/channel/UCuk8ABJTVWiApYlEojW_QrA' },
        { time: '12:00', min: 15, name: 'カズゲームズ/Gaming Kazu', group: 'home', member: false, ids: ['UCu3Mp1ZimtNvyA-bcfo9VrQ'], url: 'https://www.youtube.com/@kazukura' },
        { time: '12:30', min: 15, name: 'まぐにぃゲーム実況本館',   group: 'home', member: true,  ids: ['UCMP7QuS4suoONg47Nbi-wrg', 'UCMJsF7fGuFUybKLjk7HqhfA'], url: 'https://www.youtube.com/channel/UCMP7QuS4suoONg47Nbi-wrg' },
        { time: '13:30', min: 15, name: 'たにしらいす',             group: 'home', member: false, ids: ['UCiC8VCiSLD3mxoO-QFKQnBQ'], url: 'https://www.youtube.com/@tanishi-rice' },
        { time: '15:15', min: 15, name: 'さんちゃんく！',           group: 'atsu', member: false, ids: ['UC-Cuw7QXLjJd1lFQzp5AP-w'], url: 'https://www.youtube.com/channel/UC-Cuw7QXLjJd1lFQzp5AP-w' },
        { time: '18:00', min: 15, name: 'きおきお',                 group: 'atsu', member: false, ids: ['UCHrL96ET2wzYMzuWBtAgCmA'], url: 'https://www.youtube.com/@kiokioMinecraft' },
        { time: '18:45', min: 15, name: 'しろくる',                 group: 'home', member: true,  ids: ['UCTl5XpFddyDsj5woStUPu0w'], url: 'https://www.youtube.com/channel/UCTl5XpFddyDsj5woStUPu0w' },
        { time: '20:15', min: 15, name: 'おんりー',                 group: 'atsu', member: false, ids: ['UC5l8bnxxl26Q5PDG_jawcuw'], url: 'https://www.youtube.com/channel/UC5l8bnxxl26Q5PDG_jawcuw' },
        { time: '20:30', min: 30, name: 'ドズル社',                 group: 'atsu', member: false, ids: ['UCj4PjeVMnNTHIR5EeoNKPAw'], url: 'https://www.youtube.com/@dozle' },
    ],
};
