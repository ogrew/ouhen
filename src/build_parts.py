"""parts.json を作る：ouhen が使う部品をカテゴリごとに集める。

使い方:  python src/build_parts.py  kvg_all.json  parts.json

  kvg_all.json は rigo / naiji / jigumi と同じ KanjiVG 全字データ（rigo リポジトリの src/build_kvg_all.py で生成）。

カテゴリ（キー）と取り方:
  L 偏 / R 旁   … 子が 2 つで、位置属性が left / right の組（⿰ の字）
  T 冠 / B 脚   … 子が 2 つで、位置属性が top / bottom の組（⿱ の字）
                   同じ名前の兄弟（part1/part2）はまとめる。外枠が 80×80 未満の極小部品は除く。名前ごとに 2 例まで
  nyo 繞 / tsutsumi 勹・気構え / tare 垂 / mon もんがまえ / uke うけばこ / hako はこがまえ
                 … jigumi の囲み部品（build_jigumi_parts.py と同じ判定）から、形 L / 7 / G / N / U / C のものを取る
各部品：{e: 名前, h: 取り出し元の字, O: 外枠, H: 穴（囲みのみ）, c: 形（囲みのみ）, s: 画（[x0,y0,x1,y1,...] 0..1090 の整数）}
"""
import json, collections, sys, os, subprocess, tempfile
KVG=sys.argv[1] if len(sys.argv)>1 else 'kvg_all.json'; OUT=sys.argv[2] if len(sys.argv)>2 else 'parts.json'
d=json.load(open(KVG))
def strokes(n):
    out=list(n.get('own',[]))
    for k in n.get('kids',[]): out+=strokes(k)
    return out
def bbox(st):
    xs=[p[0] for s in st for p in s]; ys=[p[1] for s in st for p in s]; return [min(xs),min(ys),max(xs),max(ys)]
pairs={('left','right'):('L','R'),('top','bottom'):('T','B')}
out=collections.defaultdict(list)
def walk(n,root):
    kids=n.get('kids',[]); m={}; order=[]
    for k in kids:
        key=(k.get('e'),k.get('pos'))
        if key in m: m[key]['st']+=strokes(k); continue
        m[key]={'e':k.get('e'),'pos':k.get('pos'),'st':strokes(k)}; order.append(key)
    if len(order)==2:
        a,b=m[order[0]],m[order[1]]
        for (p1,p2),(c1,c2) in pairs.items():
            if a['pos']==p1 and b['pos']==p2:
                for x,c in ((a,c1),(b,c2)):
                    if x['e'] and x['st']:
                        O=bbox(x['st'])
                        if (O[2]-O[0])<80 and (O[3]-O[1])<80: continue
                        out[c].append({'e':x['e'],'h':root,'O':O,'s':[[v for p in (s[::2]+[s[-1]]) for v in p] for s in x['st']]})
    for k in kids: walk(k,root)
for ch,t in d['tree'].items(): walk(t,ch)
res={}
for c,lst in out.items():
    g=collections.defaultdict(list)
    for q in lst:
        if q['e'].startswith('CDP'): continue
        if len(g[q['e']])<2: g[q['e']].append(q)
    res[c]=[q for v in g.values() for q in v]
# 囲み部品は jigumi の判定をそのまま使う
with tempfile.TemporaryDirectory() as tmp:
    jp=os.path.join(tmp,'jigumi_parts.json')
    subprocess.run([sys.executable,os.path.join(os.path.dirname(__file__),'build_jigumi_parts.py'),KVG,jp],check=True,stdout=subprocess.DEVNULL)
    j=json.load(open(jp))
for key,c in (('nyo','L'),('tsutsumi','7'),('tare','G'),('mon','N'),('uke','U'),('hako','C')):
    res[key]=[q for q in j['encl'] if q['c']==c]
print({k:len(v) for k,v in res.items()})
json.dump(res,open(OUT,'w'),ensure_ascii=False,separators=(',',':'))
print('->',OUT)
