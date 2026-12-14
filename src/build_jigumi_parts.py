"""parts.json を作る：KanjiVG の部品木（kvg_all.json）から、長方形用の部品と囲み用の部品を集める。

使い方:  python src/build_parts.py  kvg_all.json  parts.json
  kvg_all.json は naiji / rigo と同じもの（src/build_kvg_all.py で生成。https://github.com/ogrew/rigo を参照）

囲み用（encl）：KanjiVG の位置属性が tare（垂れ）/ kamae（構え）/ nyo（繞）で、兄弟の部品を穴の中に抱えているもの。
  穴の各辺に沿って部品の線が 6 割以上あれば「閉じている辺」とし、閉じている辺の組み合わせで形を決める。
  G=Γ(⿸) 7=㇆(⿹) L=└(⿺) J=┘(⿽) N=∩(⿵) U=∪(⿶) C=⊏(⿷) D=⊐(⿼) O=口(⿴)
長方形用（rects）：それ以外の名前つき部品。名前と縦横比ごとに 2 例まで。
"""
import json, math, collections, sys
KVG=sys.argv[1] if len(sys.argv)>1 else 'kvg_all.json'; OUT=sys.argv[2] if len(sys.argv)>2 else 'parts.json'
d=json.load(open(KVG))
def strokes(n):
    out=list(n.get('own',[]))
    for k in n.get('kids',[]): out+=strokes(k)
    return out
def bbox(st):
    xs=[p[0] for s in st for p in s]; ys=[p[1] for s in st for p in s]
    return [min(xs),min(ys),max(xs),max(ys)]
# 穴が外枠のどの辺に接しているか → 形の種類
def classify(O,H,tol=0.12):
    w=O[2]-O[0]; h=O[3]-O[1]
    if w<1 or h<1: return None
    L=(H[0]-O[0])/w<tol; R=(O[2]-H[2])/w<tol; T=(H[1]-O[1])/h<tol; B=(O[3]-H[3])/h<tol
    key=(L,R,T,B)
    return {(0,0,0,0):'O',(0,0,0,1):'N',(0,0,1,0):'U',(0,1,0,0):'C',(1,0,0,0):'D',
            (0,1,0,1):'G',(1,0,0,1):'7',(0,1,1,0):'L',(1,0,1,0):'J'}.get(tuple(int(x) for x in key))
# G=Γ(⿸) 7=㇆(⿹) L=└(⿺) J=┘(⿽) N=∩(⿵) U=∪(⿶) C=⊏(⿷) D=⊐(⿼) O=口(⿴)
# その辺に部品の線があるか（穴の辺に沿って 10 区間に分け、6 割以上に線があれば閉じている）
def dense(st,step=8):
    out=[]
    for s_ in st:
        for i in range(len(s_)-1):
            (x0,y0),(x1,y1)=s_[i],s_[i+1]; n=max(1,int(((x1-x0)**2+(y1-y0)**2)**0.5/step))
            for j in range(n): out.append((x0+(x1-x0)*j/n,y0+(y1-y0)*j/n))
        out.append(tuple(s_[-1]))
    return out
def side_closed(side,O,H,pts):
    hw=H[2]-H[0]; hh=H[3]-H[1]; bins=set()
    for x,y in pts:
        if side in 'LR':
            if not (H[1]<=y<=H[3]): continue
            if side=='L' and x<H[0]+0.1*hw: bins.add(int((y-H[1])/max(hh,1)*10))
            if side=='R' and x>H[2]-0.1*hw: bins.add(int((y-H[1])/max(hh,1)*10))
        else:
            if not (H[0]<=x<=H[2]): continue
            if side=='T' and y<H[1]+0.1*hh: bins.add(int((x-H[0])/max(hw,1)*10))
            if side=='B' and y>H[3]-0.1*hh: bins.add(int((x-H[0])/max(hw,1)*10))
    return len(bins)>=6
# 閉じている辺の組み合わせ → 形（G=Γ 7=㇆ L=└ J=┘ N=∩ U=∪ C=⊏ D=⊐ O=口）
CLOSED={('L','T'):'G',('R','T'):'7',('B','L'):'L',('B','R'):'J',('L','R','T'):'N',('B','L','R'):'U',('B','L','T'):'C',('B','R','T'):'D',('B','L','R','T'):'O'}
def classify_ink(O,H,pts):
    cl=tuple(sorted(sd for sd in 'LRTB' if side_closed(sd,O,H,pts)))
    return CLOSED.get(cl)
def open_hole(O,H,c):
    H=list(H)
    op={'G':'RB','7':'LB','L':'RT','J':'LT','N':'B','U':'T','C':'R','D':'L','O':''}[c]
    if 'L' in op: H[0]=O[0]
    if 'R' in op: H[2]=O[2]
    if 'T' in op: H[1]=O[1]
    if 'B' in op: H[3]=O[3]
    return H
rects=[]; encl=[]
def walk(n,root):
    raw=n.get('kids',[]); kids=[]; seen={}
    for k in raw:  # 同じ名前の兄弟（囗 の part1/part2 など）は1つにまとめる
        e=k.get('e')
        if e and e in seen:
            m=seen[e]; m['own']=strokes(m)+strokes(k); m['kids']=[]; continue
        k2=dict(k)
        if e: seen[e]=k2
        kids.append(k2)
    named=[k for k in kids if k.get('e')]
    for a in named:
        sa=strokes(a)
        if not sa: continue
        A=bbox(sa); others=[s for k in kids if k is not a for s in strokes(k)]+list(n.get('own',[]))
        if others:
            Hb=bbox(others)
            inside=sum(1 for s in others for p in s if A[0]-15<=p[0]<=A[2]+15 and A[1]-15<=p[1]<=A[3]+15)/max(1,sum(len(s) for s in others))
            wA=A[2]-A[0]; hA=A[3]-A[1]
            # 構え・垂れ・繞だけを囲みとして扱う
            if a.get('pos') in ('tare','kamae','nyo') and inside>0.95 and (Hb[2]-Hb[0])*(Hb[3]-Hb[1])<0.7*wA*hA and wA>200 and hA>200:
                H=[max(A[0],Hb[0]),max(A[1],Hb[1]),min(A[2],Hb[2]),min(A[3],Hb[3])]
                iw=(H[2]-H[0])*0.12; ih=(H[3]-H[1])*0.12; I=[H[0]+iw,H[1]+ih,H[2]-iw,H[3]-ih]
                pts=[p for s_ in sa for p in s_]; through=sum(1 for p in pts if I[0]<p[0]<I[2] and I[1]<p[1]<I[3])/len(pts)
                c=classify_ink(A,H,dense(sa)) if through<0.03 and (H[2]-H[0])>0.25*wA and (H[3]-H[1])>0.25*hA else None
                if c:  # 開いている辺は穴を外枠まで広げる
                    if c in 'G7NCDO' and False: pass
                    H=open_hole(A,H,c)
                if c:
                    encl.append({'e':a['e'],'host':root,'c':c,'st':sa,'O':A,'H':H}); continue
        rects.append({'e':a['e'],'host':root,'st':sa,'O':A,'n':len(sa)})
    for k in raw: walk(k,root)
for ch,t in d['tree'].items(): walk(t,ch)
# 間引き：名前と縦横比ごとに数個
def thin(lst,keyf,keep):
    g=collections.defaultdict(list)
    for r in lst: g[keyf(r)].append(r)
    out=[]
    for k,v in g.items(): out+=v[:keep]
    return out
asp=lambda r:(r['O'][2]-r['O'][0]+1)/(r['O'][3]-r['O'][1]+1)
rects=[r for r in rects if (r['O'][2]-r['O'][0])>60 or (r['O'][3]-r['O'][1])>60]
rects=thin(rects,lambda r:(r['e'],round(math.log(asp(r))*4)),2)
encl=thin(encl,lambda r:(r['e'],r['c']),4)
# ノイズ除外（CDP の私用名、口 は 口(⿴) のときだけ囲み）
encl=[q for q in encl if not q['e'].startswith('CDP') and not (q['e']=='口' and q['c']!='O')]
rects=[q for q in rects if not q['e'].startswith('CDP')]
print(len(rects),'rects',len(encl),'encl', dict(collections.Counter(r['c'] for r in encl)))
# 出力：各部品 {e:名前, h:取り出し元の字, O:外枠, H:穴(囲みのみ), c:形(囲みのみ), s:画（[x0,y0,x1,y1,...] 0..1090 の整数、16点を間引いて9点）}
def pk(r,enc):
    st=[s_[::2]+([s_[-1]] if len(s_)%2==0 else []) for s_ in r['st']]
    o={'e':r['e'],'h':r['host'],'O':r['O'],'s':[[c for p in s_ for c in p] for s_ in st]}
    if enc: o['c']=r['c']; o['H']=r['H']
    return o
json.dump({'rects':[pk(r,False) for r in rects],'encl':[pk(r,True) for r in encl]},open(OUT,'w'),ensure_ascii=False,separators=(',',':'))
print('->',OUT)
