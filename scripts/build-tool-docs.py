# 旬茶のMinecraftツールの「使用説明書」「クラフトレシピ集」を、GitHub（SHUN-CHACHA/minecraft-tools）の .md から
# サイト内のページ（tools/docs/*.html）に作り直す。図（images/*.png・gif）も tools/docs/img/ に持ってくる。
#
#   使い方（リポジトリのフォルダで）：python scripts/build-tool-docs.py
#   説明書を GitHub 側で書き直した時は、これをもう一度動かしてからコミットする。
#
# ・利用者に GitHub の画面を見せないため、説明書の中の GitHub へのリンク（リリースページなど）は
#   ツール一覧（tools/index.html）へ、ほかの説明書（.md）へのリンクは、このページどうしのリンクへ置き換える。
# ・Markdown の変換は、説明書で使っている書き方（見出し・段落・箇条書き・番号付き・表・コード・太字・リンク・画像・区切り線）だけに対応。
#   ほかのライブラリは入れずに動く。
import html
import os
import re
import sys
import urllib.parse
import urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, 'tools', 'docs')
RAW = 'https://raw.githubusercontent.com/SHUN-CHACHA/minecraft-tools/main/'
REPO = 'https://github.com/SHUN-CHACHA/minecraft-tools/blob/main/'

# (GitHub 上の .md, 作るページ, 見出しに出すツール名, ツール一覧のどの欄か)
DOCS = [
    ('headfirework/docs/HeadFirework_使用説明書_JP.md', 'headfirework-manual', 'HeadFirework', 'mod'),
    ('headfirework/docs/HeadFirework_クラフトレシピ集.md', 'headfirework-recipes', 'HeadFirework', 'mod'),
    ('malilibime/使用説明書.md', 'malilibime-manual', 'MaLiLib IME', 'mod'),
    ('headfirework-paper/docs/HeadFireworkPaper_使用説明書_JP.md', 'headfirework-paper-manual', 'HeadFirework Paper', 'plugin'),
    ('headfirework-paper/docs/HeadFireworkPaper_クラフトレシピ集.md', 'headfirework-paper-recipes', 'HeadFirework Paper', 'plugin'),
    ('efp/使用説明書.md', 'efp-manual', 'EFP', 'plugin'),
]
PAGE_OF = {src: page for src, page, _, _ in DOCS}


def fetch(path):
    url = RAW + urllib.parse.quote(path)
    with urllib.request.urlopen(url, timeout=30) as r:
        return r.read()


def resolve(base_md, rel):
    """説明書から見た相対パスを、リポジトリの中のパスにする"""
    parts = os.path.dirname(base_md).split('/') if os.path.dirname(base_md) else []
    for p in rel.split('/'):
        if p in ('', '.'):
            continue
        if p == '..':
            parts.pop()
        else:
            parts.append(p)
    return '/'.join(parts)


def inline(text, ctx):
    """1行の中の書き方（コード・画像・リンク・太字）を HTML にする"""
    codes = []

    def keep_code(m):
        codes.append(f'<code>{html.escape(m.group(1))}</code>')
        return f'\x00{len(codes) - 1}\x00'
    text = re.sub(r'`([^`]+)`', keep_code, text)
    text = html.escape(text, quote=False)

    def image(m):
        alt, src = html.unescape(m.group(1)), html.unescape(m.group(2))
        local = ctx['image'](src)
        return f'<img src="{html.escape(local)}" alt="{html.escape(alt)}" loading="lazy">'
    text = re.sub(r'!\[([^\]]*)\]\(([^)\s]+)\)', image, text)

    def link(m):
        label, href = m.group(1), html.unescape(m.group(2))
        target, ext = ctx['link'](href)
        attrs = ' target="_blank" rel="noopener noreferrer"' if ext else ''
        return f'<a href="{html.escape(target)}"{attrs}>{label}</a>'
    text = re.sub(r'\[([^\]]+)\]\(([^)\s]+)\)', link, text)
    text = re.sub(r'\*\*(.+?)\*\*', r'<strong>\1</strong>', text)
    return re.sub(r'\x00(\d+)\x00', lambda m: codes[int(m.group(1))], text)


def split_row(line):
    cells, cur, i = [], '', 0
    s = line.strip().strip('|')
    while i < len(s):
        if s[i] == '\\' and i + 1 < len(s) and s[i + 1] == '|':
            cur += '|'; i += 2; continue
        if s[i] == '|':
            cells.append(cur.strip()); cur = ''
        else:
            cur += s[i]
        i += 1
    cells.append(cur.strip())
    return cells


def convert(md, ctx):
    lines = md.replace('\r\n', '\n').split('\n')
    out, i, title = [], 0, ''
    para = []

    def flush():
        if para:
            out.append('<p>' + inline(' '.join(para), ctx) + '</p>')
            para.clear()
    while i < len(lines):
        line = lines[i]
        if line.startswith('```'):
            flush()
            block = []
            i += 1
            while i < len(lines) and not lines[i].startswith('```'):
                block.append(lines[i]); i += 1
            out.append('<pre><code>' + html.escape('\n'.join(block)) + '</code></pre>')
            i += 1; continue
        m = re.match(r'(#{1,4})\s+(.*)', line)
        if m:
            flush()
            level = len(m.group(1))
            if level == 1 and not title:
                title = m.group(2).strip(); i += 1; continue
            out.append(f'<h{level}>{inline(m.group(2).strip(), ctx)}</h{level}>')
            i += 1; continue
        if re.match(r'^-{3,}\s*$', line):
            flush(); out.append('<hr>'); i += 1; continue
        if line.startswith('|') and i + 1 < len(lines) and re.match(r'^\|?\s*:?-{2,}', lines[i + 1]):
            flush()
            head = split_row(line)
            i += 2
            rows = []
            while i < len(lines) and lines[i].startswith('|'):
                rows.append(split_row(lines[i])); i += 1
            t = '<div class="table-wrap"><table><thead><tr>' + ''.join(f'<th>{inline(c, ctx)}</th>' for c in head) + '</tr></thead><tbody>'
            t += ''.join('<tr>' + ''.join(f'<td>{inline(c, ctx)}</td>' for c in r) + '</tr>' for r in rows)
            out.append(t + '</tbody></table></div>')
            continue
        m = re.match(r'^(\s*)([-*]|\d+\.)\s+(.*)', line)
        if m:
            flush()
            ordered = m.group(2)[0].isdigit()
            tag = 'ol' if ordered else 'ul'
            items = []
            while i < len(lines):
                m2 = re.match(r'^(\s*)([-*]|\d+\.)\s+(.*)', lines[i])
                if m2 and (m2.group(2)[0].isdigit()) == ordered:
                    items.append(m2.group(3)); i += 1
                elif items and lines[i].startswith('   ') and lines[i].strip():
                    items[-1] += ' ' + lines[i].strip(); i += 1
                else:
                    break
            out.append(f'<{tag}>' + ''.join(f'<li>{inline(x, ctx)}</li>' for x in items) + f'</{tag}>')
            continue
        if not line.strip():
            flush(); i += 1; continue
        m = re.match(r'^!\[([^\]]*)\]\(([^)\s]+)\)\s*$', line.strip())
        if m:
            flush()
            out.append('<figure>' + inline(line.strip(), ctx) + '</figure>')
            i += 1; continue
        para.append(line.strip())
        i += 1
    flush()
    return title, '\n'.join(out)


PAGE = '''<!DOCTYPE html>
<html lang="ja">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{title}｜旬茶のMinecraftツール</title>
<link rel="icon" href="https://shun-chacha.github.io/homekura-live/tools/img/icons/favicon.ico" type="image/x-icon">
<link rel="apple-touch-icon" href="https://shun-chacha.github.io/homekura-live/tools/img/icons/apple-touch-icon.png">
<link rel="stylesheet" href="docs.css?v=egcl46">
<!-- このページは scripts/build-tool-docs.py が GitHub の {src} から作ったもの。直接書き換えず、元の .md を直してから作り直す -->
</head>
<body>
<!-- ツール一覧から新しいタブで開くので「閉じる」。閉じられない時はツール一覧へ移る -->
<div class="topbar"><div class="wrap"><a class="js-close" href="../index.html?v=egcl46#{section}">✕ このページを閉じる</a></div></div>
<main class="wrap">
  <p class="eyebrow">{tool}</p>
  <h1>{title}</h1>
  <nav class="siblings">{siblings}</nav>
  <article class="doc">
{body}
  </article>
</main>
<footer class="wrap">
  <a class="js-close" href="../index.html?v=egcl46#{section}">✕ このページを閉じる</a>
  <p class="dev">開発者の方へ：<a href="{repo}" target="_blank" rel="noopener noreferrer">元の説明書（GitHub）</a></p>
</footer>
<script>
// 「✕ このページを閉じる」：タブを閉じる。閉じられない時（このページを直接開いた時など）はツール一覧へ移る
document.querySelectorAll('.js-close').forEach(a => a.addEventListener('click', e => {{
    e.preventDefault();
    const href = e.currentTarget.href;
    window.close();
    setTimeout(() => {{ if (!window.closed) location.href = href; }}, 300);
}}));
</script>
<script src="../../js/stats-owner.js?v=egcl46"></script>
<!-- 📊 このページが開かれた回数を数える（js/pageview.js） -->
<script src="../../js/pageview.js?v=egcl46" data-page="tool-doc-{page}"></script>
</body>
</html>
'''


def main():
    os.makedirs(os.path.join(OUT, 'img'), exist_ok=True)
    titles = {}
    built = []
    for src, page, tool, section in DOCS:
        md = fetch(src).decode('utf-8')
        img_dir = page.replace('-manual', '').replace('-recipes', '')

        def image(rel, src=src, img_dir=img_dir):
            path = resolve(src, rel)
            name = os.path.basename(path)
            dest_dir = os.path.join(OUT, 'img', img_dir)
            os.makedirs(dest_dir, exist_ok=True)
            with open(os.path.join(dest_dir, name), 'wb') as f:
                f.write(fetch(path))
            return f'img/{img_dir}/{name}'

        def link(href, src=src):
            if href.startswith('#'):
                return href, False
            if re.match(r'https?://', href):
                # GitHub のリリースページ・リポジトリの画面は見せず、ツール一覧へ
                if href.startswith('https://github.com/SHUN-CHACHA/minecraft-tools'):
                    return '../index.html', False
                return href, True
            path, _, frag = href.partition('#')
            target = resolve(src, path)
            if target in PAGE_OF:
                return f'{PAGE_OF[target]}.html' + (f'#{frag}' if frag else ''), False
            return REPO + urllib.parse.quote(target), True

        title, body = convert(md, {'image': image, 'link': link})
        titles[page] = title
        built.append((src, page, tool, section, title, body))

    for src, page, tool, section, title, body in built:
        sib = [(p, t) for s, p, tl, _, t, _ in built if tl == tool]
        siblings = ''.join(
            f'<span class="on">{html.escape(t)}</span>' if p == page else f'<a href="{p}.html">{html.escape(t)}</a>'
            for p, t in sib) if len(sib) > 1 else ''
        doc = PAGE.format(title=html.escape(title), tool=html.escape(tool), siblings=siblings, body=body,
                          section=section, src=src, repo=REPO + urllib.parse.quote(src), page=page)
        with open(os.path.join(OUT, f'{page}.html'), 'w', encoding='utf-8', newline='\n') as f:
            f.write(doc)
        print(f'  {page}.html … {title}')


if __name__ == '__main__':
    sys.exit(main())
