"""match.json を作る：偏＋旁（⿰）・冠＋脚（⿱）の組み合わせで実在する字の表（ouhen の Match 用）。

使い方:  python src/build_match.py  kvg_all.json  parts.json  match.json  match-glyphs.json

  kvg_all.json は rigo の KanjiVG 全字データ（parts.json と同じ元）。
  字の木のいちばん上が、子がちょうど 2 つで位置属性が left/right（または top/bottom）の字を集め、
  parts.json の L/R（T/B）にある部品名どうしの組み合わせだけを残す。
出力: {"LR": {偏の名前: {旁の名前: 字}}, "TB": {冠の名前: {脚の名前: 字}}}（同じ組み合わせが複数の字になるときは、コードポイントの小さい字）
      match-glyphs.json：表に出てくる字そのものの画 {字: {O: 外枠, s: 画}}。座標は KanjiVG の 109 単位の整数（parts.json の 1/10）、16 点を間引いて 9 点
      （Match が成功したとき、2 つの部品の代わりに完成した字を描くため。ページは起動のあとで読み込む）
"""
import json, sys, collections
KVG = sys.argv[1] if len(sys.argv) > 1 else 'kvg_all.json'
PARTS = sys.argv[2] if len(sys.argv) > 2 else 'parts.json'
OUT = sys.argv[3] if len(sys.argv) > 3 else 'match.json'
GOUT = sys.argv[4] if len(sys.argv) > 4 else 'match-glyphs.json'
d = json.load(open(KVG)); P = json.load(open(PARTS))
names = {k: {q['e'] for q in P[k]} for k in ('L', 'R', 'T', 'B')}
pairs = {('left', 'right'): ('LR', 'L', 'R'), ('top', 'bottom'): ('TB', 'T', 'B')}
out = {'LR': collections.defaultdict(dict), 'TB': collections.defaultdict(dict)}
for ch, t in sorted(d['tree'].items()):
    order = []
    for k in t.get('kids', []):
        key = (k.get('e'), k.get('pos'))
        if key not in order: order.append(key)
    if len(order) != 2: continue
    (e1, p1), (e2, p2) = order
    if (p1, p2) not in pairs or not e1 or not e2: continue
    kind, a, b = pairs[(p1, p2)]
    if e1 in names[a] and e2 in names[b] and e2 not in out[kind][e1]: out[kind][e1][e2] = ch
json.dump(out, open(OUT, 'w'), ensure_ascii=False, separators=(',', ':'))
print({k: sum(len(v) for v in out[k].values()) for k in out}, '->', OUT)
# 完成した字の画
def strokes(n):
    out = list(n.get('own', []))
    for k in n.get('kids', []): out += strokes(k)
    return out
glyphs = {}
for ch in sorted({c for k in out for m in out[k].values() for c in m.values()}):
    st = [[v // 10 for p in (s_[::2] + ([s_[-1]] if (len(s_) - 1) % 2 else [])) for v in p] for s_ in strokes(d['tree'][ch])]
    xs = [v for s_ in st for v in s_[0::2]]; ys = [v for s_ in st for v in s_[1::2]]
    glyphs[ch] = {'O': [min(xs), min(ys), max(xs), max(ys)], 's': st}
json.dump(glyphs, open(GOUT, 'w'), ensure_ascii=False, separators=(',', ':'))
print(len(glyphs), 'glyphs ->', GOUT)
