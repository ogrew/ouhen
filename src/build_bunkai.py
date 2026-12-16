"""bunkai/glyphs.json を作る：名前と社名に使う字の筆画（KanjiVG）だけを集める。あわせて bunkai/parts.txt を検査する。

使い方:  python src/build_bunkai.py  <KanjiVG の kanji/ ディレクトリ>  [bunkai]

  KanjiVG の配布 zip（kanjivg-YYYYMMDD-main.zip）を展開した kanji/ を渡す。異体（ファイル名に - を含むもの）は使わない。
  bunkai/names.txt（1 行に「名前 URL」）と bunkai/parts.txt（パーツ表）を読み、bunkai/glyphs.json を書く。

出力：{字: [筆画, ...]}。筆画は SVG パスの d（数値は小数 1 桁）、KanjiVG の筆順どおり。座標は 109×109。
検査：パーツ表の各行が、その字の全画を使っているか（2 つのパーツで共有している画は知らせるだけ）。ID が重なっていないか。名前の漢字で表に無い字（＝分けずに 1 パーツ）も知らせる。
メンバーが増えたら names.txt と parts.txt に足して、これを流し直す。
"""
import json, os, re, sys
import xml.etree.ElementTree as ET

SRC = sys.argv[1]
DIR = sys.argv[2] if len(sys.argv) > 2 else 'bunkai'
TITLE = '株式会社パーティー'   # bunkai.js の TITLE と同じ
SVG = '{http://www.w3.org/2000/svg}'
HAN = re.compile(r'[㐀-鿿豈-﫿]')


def short(d):
    out, prev_num, last = '', False, ''
    for tok in re.findall(r'[A-Za-z]|-?\d*\.?\d+(?:e-?\d+)?', d):
        if tok.isalpha():
            out += tok; prev_num = False; continue
        s = ('%.1f' % round(float(tok), 1)).rstrip('0').rstrip('.')
        if s in ('-0', ''):
            s = '0'
        if s.startswith('0.'):
            s = s[1:]
        elif s.startswith('-0.'):
            s = '-' + s[2:]
        # 負の数は - が区切りを兼ねる。前の数に . があり、この数が . で始まるなら区切り不要
        if prev_num and not s.startswith('-') and not (s.startswith('.') and '.' in last):
            out += ','
        out += s; last = s; prev_num = True
    return out


def strokes(c):
    fn = os.path.join(SRC, '%05x.svg' % ord(c))
    if not os.path.exists(fn):
        return None
    root = ET.parse(fn).getroot()
    for g in root.iter(SVG + 'g'):
        if (g.get('id') or '').startswith('kvg:StrokePaths_'):
            return [short(p.get('d')) for p in g.iter(SVG + 'path')]
    return None


names = []
for line in open(os.path.join(DIR, 'names.txt'), encoding='utf8'):
    line = line.strip()
    if line:
        names.append(re.sub(r'\s+https?://\S+$', '', line))
chars = []
for c in ''.join(names) + TITLE:
    if not c.isspace() and c not in chars:
        chars.append(c)

out, missing = {}, []
for c in chars:
    s = strokes(c)
    if s is None:
        missing.append(c)
    else:
        out[c] = s

# パーツ表の検査
errors, table, ids, shared = [], {}, {}, []
for no, line in enumerate(open(os.path.join(DIR, 'parts.txt'), encoding='utf8'), 1):
    line = line.strip()
    if not line or line.startswith('#'):
        continue
    tok = line.split()
    rid = tok.pop(0) if tok[0].isdigit() else None
    c, *parts = tok
    parts = [p for p in parts if ':' in p]           # 最後の ok（レビュー済み）などは飛ばす
    if rid is None:
        errors.append('%d: %s に ID が無い' % (no, c))
    elif rid in ids:
        errors.append('%d: ID %s が %s と重なっている' % (no, rid, ids[rid]))
    else:
        ids[rid] = c
    if c in table:
        errors.append('%d: %s が 2 行ある' % (no, c))
    used = []
    for p in parts:
        label, _, spec = p.rpartition(':')
        for r in spec.split(','):
            a, _, b = r.partition('-')
            used += list(range(int(a), int(b or a) + 1))
    table[c] = True
    if c not in out:
        errors.append('%d: %s は名前にも社名にも無いか、KanjiVG に無い' % (no, c))
        continue
    n = len(out[c])
    if set(used) != set(range(1, n + 1)):
        errors.append('%d: %s の画が合わない（%d 画。使った画 %s）' % (no, c, n, sorted(used)))
    dup = sorted({u for u in used if used.count(u) > 1})
    if dup:   # 1 本の画を 2 つのパーツで描く（重 の縦棒を 千 と 里 の両方に入れる、など）。わざとならそのままでよい
        shared.append('%s（%s 画目）' % (c, ','.join(map(str, dup))))
whole = [c for c in chars if HAN.match(c) and c not in table and c not in TITLE]

print(len(out), 'chars ->', os.path.join(DIR, 'glyphs.json'))
if missing:
    print('KanjiVG に無い字（フォントで描く）:', ''.join(missing))
if whole:
    print('パーツ表に無い漢字（1 字まるごと 1 パーツ）:', ''.join(whole))
if shared:
    print('2 つのパーツで共有している画:', '、'.join(shared))
if errors:
    print('\n'.join(errors))
    sys.exit(1)
json.dump(out, open(os.path.join(DIR, 'glyphs.json'), 'w', encoding='utf8'), ensure_ascii=False, separators=(',', ':'))
print(os.path.getsize(os.path.join(DIR, 'glyphs.json')) // 1024, 'KB')
