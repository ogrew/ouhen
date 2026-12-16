"""bunkai/kanji.json を作る：KanjiVG の全字の部品の木を、筆画の SVG パスつきで小さくまとめる。

使い方:  python src/build_bunkai.py  <KanjiVG の kanji/ ディレクトリ>  bunkai/kanji.json

  KanjiVG の配布 zip（kanjivg-YYYYMMDD-main.zip）を展開した kanji/ を渡す。異体（ファイル名に - を含むもの）は使わない。

出力：{字: 木}。木の節は配列 [名前, 分割番号, 位置, 子...]
  名前    … kvg:element（無ければ ""）
  分割番号 … kvg:part（と kvg:number）。2 か所に分かれた部品（裏 の 衣 など）を後でつなぐため。無ければ ""
  位置    … kvg:position（left / right / top / bottom など。無ければ ""）。名前のない部品（羽 の 习 など）を見分けるため
  子      … 文字列なら筆画（SVG の d、数値は小数 1 桁）、配列なら子の節
座標は KanjiVG の 109×109。分解（1 段／最後まで）はブラウザ側（bunkai.js）で行う。
"""
import json, os, re, sys
import xml.etree.ElementTree as ET

SRC = sys.argv[1] if len(sys.argv) > 1 else 'kanji'
OUT = sys.argv[2] if len(sys.argv) > 2 else 'bunkai/kanji.json'
NS = '{http://kanjivg.tagaini.net}'
SVG = '{http://www.w3.org/2000/svg}'
num = re.compile(r'-?\d*\.?\d+(?:e-?\d+)?')


def short(d):
    out = ''
    prev_num = False
    for tok in re.findall(r'[A-Za-z]|-?\d*\.?\d+(?:e-?\d+)?', d):
        if tok.isalpha():
            out += tok; prev_num = False; continue
        v = round(float(tok), 1)
        s = ('%.1f' % v).rstrip('0').rstrip('.')
        if s in ('-0', ''):
            s = '0'
        if s.startswith('0.'):
            s = s[1:]
        elif s.startswith('-0.'):
            s = '-' + s[2:]
        # 区切り：負の数は - が区切りを兼ねる。前の数に . があり、この数が . で始まるなら区切り不要
        if prev_num and not s.startswith('-') and not (s.startswith('.') and '.' in last):
            out += ','
        out += s; last = s; prev_num = True
    return out


def node(g):
    part = g.get(NS + 'part') or ''
    if part and g.get(NS + 'number'):
        part += '.' + g.get(NS + 'number')
    out = [g.get(NS + 'element') or '', part, g.get(NS + 'position') or '']
    for k in g:
        if k.tag == SVG + 'g':
            out.append(node(k))
        elif k.tag == SVG + 'path':
            out.append(short(k.get('d')))
    return out


res = {}
for fn in sorted(os.listdir(SRC)):
    if not fn.endswith('.svg') or '-' in fn:
        continue
    cp = int(fn[:-4], 16)
    root = ET.parse(os.path.join(SRC, fn)).getroot()
    top = None
    for g in root.iter(SVG + 'g'):
        if (g.get('id') or '').startswith('kvg:StrokePaths_'):
            top = next((k for k in g if k.tag == SVG + 'g'), None)
            break
    if top is None:
        continue
    res[chr(cp)] = node(top)
print(len(res), 'chars')
os.makedirs(os.path.dirname(OUT) or '.', exist_ok=True)
json.dump(res, open(OUT, 'w', encoding='utf8'), ensure_ascii=False, separators=(',', ':'))
print('->', OUT, os.path.getsize(OUT) // 1024, 'KB')
