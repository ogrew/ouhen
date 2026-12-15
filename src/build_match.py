"""match.json を作る：偏＋旁（⿰）・冠＋脚（⿱）の組み合わせで実在する字の表（ouhen の Match 用、試作）。

使い方:  python src/build_match.py  kvg_all.json  parts.json  match.json

  kvg_all.json は rigo の KanjiVG 全字データ（parts.json と同じ元）。
  字の木のいちばん上が、子がちょうど 2 つで位置属性が left/right（または top/bottom）の字を集め、
  parts.json の L/R（T/B）にある部品名どうしの組み合わせだけを残す。
出力: {"LR": {偏の名前: {旁の名前: 字}}, "TB": {冠の名前: {脚の名前: 字}}}（同じ組み合わせが複数の字になるときは、コードポイントの小さい字）
"""
import json, sys, collections
KVG = sys.argv[1] if len(sys.argv) > 1 else 'kvg_all.json'
PARTS = sys.argv[2] if len(sys.argv) > 2 else 'parts.json'
OUT = sys.argv[3] if len(sys.argv) > 3 else 'match.json'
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
