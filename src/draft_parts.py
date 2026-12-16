"""bunkai/parts.txt の下書きを作る（一度きりの補助。できた表は人が見て直す）。

使い方:  python src/draft_parts.py  <KanjiVG の kanji/ ディレクトリ>  bunkai/names.txt  > draft.txt

KanjiVG の部品の木から、1 字を 2〜4 パーツ（部首やよく見る部品として読める大きさ）に分ける案を出す。
  - まず木のいちばん上で分ける。パーツが 4 未満なら、画数の多いパーツから順に 1 段ずつ分けていく
  - 分けた結果に 1 画だけのかけらが出る分け方はしない（いちばん上で出てしまうものはそのまま。人が直す）
  - 2 か所に分かれて記録された部品（裏 の 衣、重 の 千）は 1 パーツにつなぐ
出力：1 行に 1 字。「字  名前:画,画  名前:画...」（画は KanjiVG の筆順で 1 から。名前が無いパーツは ?）
"""
import os, sys, re
import xml.etree.ElementTree as ET

KDIR, NAMES = sys.argv[1], sys.argv[2]
NS = '{http://kanjivg.tagaini.net}'
SVG = '{http://www.w3.org/2000/svg}'


class Node:
    def __init__(self, g, parent, counter):
        self.e = g.get(NS + 'element') or ''
        part = g.get(NS + 'part') or ''
        self.p = (self.e + '|' + (g.get(NS + 'number') or '')) if part else ''
        self.pos = g.get(NS + 'position') or ''
        self.parent = parent
        self.groups, self.loose = [], []
        for k in g:
            if k.tag == SVG + 'g':
                self.groups.append(Node(k, self, counter))
            elif k.tag == SVG + 'path':
                counter[0] += 1
                self.loose.append(counter[0])

    def strokes(self):
        return self.loose + [s for c in self.groups for s in c.strokes()]


class Rest:   # 名前つきの部品を取り出した残りの画
    def __init__(self, parent, loose):
        self.e, self.p, self.pos, self.parent, self.groups, self.loose = '', '', '', parent, [], loose

    def strokes(self):
        return list(self.loose)


def is_comp(c):
    return bool(c.e) or (bool(c.pos) and len(c.strokes()) >= 2)


def has_comp(n):
    return any(is_comp(c) or has_comp(c) for c in n.groups)


def is_desc(a, anc):
    x = a.parent
    while x is not None:
        if x is anc:
            return True
        x = x.parent
    return False


def expand(n):
    """n を 1 段分ける。名前のない入れ物（位置もない、または中に部品を持つ）は通り抜ける"""
    out = []
    for c in n.groups:
        if c.p or not has_comp(c):
            out.append(c)
        elif not c.e and not c.pos:
            out += expand(c)
        else:
            out.append(c)
    if n.loose:
        out.append(Rest(n, n.loose))
    return out


def splits_in(n, acc):
    for c in n.groups:
        if c.p:
            acc.append(c)
        splits_in(c, acc)
    return acc


def finalize(root, cut):
    """切り口（節の並び）→ パーツ [(名前, [画])]。分かれた部品は相方とつなぐ"""
    splits = splits_in(root, [])
    extract = set()
    for n in cut:
        if n.p or isinstance(n, Rest):
            continue
        for s in splits:
            if is_desc(s, n) and any(o is not s and o.p == s.p and not is_desc(o, n) for o in splits):
                extract.add(s)
    for x in list(extract):
        if any(y is not x and is_desc(x, y) for y in extract):
            extract.discard(x)
    out, by = [], {}

    def take(n, st):
        if not st:
            return
        if n.p:
            if n.p in by:
                by[n.p][1].extend(st)
                return
            by[n.p] = [n.e, list(st)]
            out.append(by[n.p])
            return
        out.append([n.e, list(st)])

    for n in cut:
        st = n.strokes()
        if not n.p and not isinstance(n, Rest):
            for x in extract:
                if is_desc(x, n):
                    rm = set(x.strokes())
                    st = [s for s in st if s not in rm]
        take(n, st)
    for x in extract:
        if x not in cut:
            take(x, x.strokes())
    return [(e, sorted(st)) for e, st in out]


def draft(c):
    fn = os.path.join(KDIR, '%05x.svg' % ord(c))
    root_g = None
    for g in ET.parse(fn).getroot().iter(SVG + 'g'):
        if (g.get('id') or '').startswith('kvg:StrokePaths_'):
            root_g = next(k for k in g if k.tag == SVG + 'g')
            break
    root = Node(root_g, None, [0])
    r = root
    while len(r.groups) == 1 and not r.loose:
        r = r.groups[0]
    if not has_comp(r):
        return [(c, root.strokes())]
    cut = expand(r)
    while True:
        parts = finalize(root, cut)
        if len(parts) >= 4:
            break
        best = None
        for i, n in enumerate(cut):
            if isinstance(n, Rest) or n.p or not has_comp(n):
                continue
            new = cut[:i] + expand(n) + cut[i + 1:]
            np = finalize(root, new)
            if len(np) > 4 or len(np) <= len(parts):
                continue
            if any(len(st) < 2 for _, st in np if not any(st == q for _, q in parts)):
                continue
            size = len(n.strokes())
            if best is None or size > best[0]:
                best = (size, new)
        if best is None:
            break
        cut = best[1]
    return finalize(root, cut)


def ranges(st):
    out, i = [], 0
    while i < len(st):
        j = i
        while j + 1 < len(st) and st[j + 1] == st[j] + 1:
            j += 1
        out.append(str(st[i]) if i == j else '%d-%d' % (st[i], st[j]))
        i = j + 1
    return ','.join(out)


seen = []
for line in open(NAMES, encoding='utf8'):
    name = re.sub(r'\s+https?://\S+\s*$', '', line.strip())
    for c in name:
        if re.match(r'[㐀-鿿豈-﫿]', c) and c not in seen:
            seen.append(c)
for c in seen:
    parts = draft(c)
    print(c + '  ' + '  '.join('%s:%s' % (e or '?', ranges(st)) for e, st in parts))
