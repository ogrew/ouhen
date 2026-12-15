// ouhen.js — ouhen（往返）。IDC の形をした部品の塊が、グリッドのマス単位でキャンバスを行き来する。
//  ①偏（左→右）②旁（右→左）③冠（上→下）④脚（下→上）：同じ部品を N 個連ねた塊
//  繞（左下へ）勹・気構え（右上へ）垂（左上へ）：2×2 の L 字を 1 マスずつずらして噛み合わせた塊
//  構え（実験）：もんがまえ・うけばこ・はこがまえ。4×4、1 個ずつランダムウォーク
// 衝突：塊はキャンバス内のマスを占有する。ぶつかったら先頭の部品を 1 個失って折り返す。削れきったら消える（構えは動けない状態が続いたら消える）
const $=id=>document.getElementById(id);
let PARTS=null, MATCH=null, BYE=null, GLYPHS=null, GLYPHS_P=null; // GLYPHS：Match でできる字そのものの画（match-glyphs.json、起動のあとで読み込む） // MATCH：偏＋旁・冠＋脚で実在する字の表（match.json）。BYE：部品名 → 部品（種類ごと）

// ---------- 乱数（Seed 固定） ----------
function rng(seed){ let a=(seed>>>0)||1; const f=()=>{ a+=0x6D2B79F5; let t=a; t=Math.imul(t^(t>>>15),t|1); t^=t+Math.imul(t^(t>>>7),t|61); return ((t^(t>>>14))>>>0)/4294967296; };
  f.get=()=>a; f.set=x=>{ a=x; }; return f; } // get/set：録画のために乱数の状態を保存・復元する
const ri=(r,a,b)=>a+Math.floor(r()*(b-a+1));

// ---------- 種類 ----------
// w,h：部品1個の大きさ（マス）。mask：その中で使うマス（L 字のみ）。hole：囲み部品の穴（L 字・構え）。v：進む向き
const TYPES={
  L:{pool:'L',v:[1,0],w:1,h:2}, R:{pool:'R',v:[-1,0],w:1,h:2}, T:{pool:'T',v:[0,1],w:2,h:1}, B:{pool:'B',v:[0,-1],w:2,h:1},
  nyo:{pool:'nyo',v:[-1,1],w:2,h:2,diag:true,c:'L',hole:[1,0,2,1]},       // 繞：└（右上が空き）→ 左下へ
  tsutsumi:{pool:'tsutsumi',v:[1,-1],w:2,h:2,diag:true,c:'7',hole:[0,1,1,2]}, // 勹・気構え：㇆（左下が空き）→ 右上へ
  tare:{pool:'tare',v:[-1,-1],w:2,h:2,diag:true,c:'G',hole:[1,1,2,2]},     // 垂：Γ（右下が空き）→ 左上へ
  mon:{pool:'mon',w:4,h:4,walk:true,hole:[1,1,3,4]}, uke:{pool:'uke',w:4,h:4,walk:true,hole:[1,0,3,3]}, hako:{pool:'hako',w:4,h:4,walk:true,hole:[1,1,4,3]} };
const ORTH=['L','R','T','B'], DIAGS=['nyo','tsutsumi','tare'], WALKS=['mon','uke','hako'];
// 部品1個が占めるマス（大きさ s 倍、左上基準）
function maskOf(t,s){ const out=[]; const W=t.w*s, H=t.h*s; const hole=t.hole?t.hole.map(q=>q*s):null;
  for(let y=0;y<H;y++)for(let x=0;x<W;x++){ if(hole&&x>=hole[0]&&x+1<=hole[2]&&y>=hole[1]&&y+1<=hole[3])continue; out.push([x,y]); } return out; } /* 穴に完全に入るマスだけ空ける（小さい構えは穴が半端なので全マス占有） */

// ---------- 状態 ----------
let S=null, R=null, playing=true;
// 時間：動きは 1/30 秒の固定のコマ（SIM.k）で進める。同じ状態から始めれば必ず同じ動きになる（録画はこれで「見ていた続き」を描き直す）
const FPS=30, DT=1/FPS; const SIM={k:0}; const simNow=()=>SIM.k*DT;
const VANISH=3; // 構えが動けない状態がこの歩数続いたら消える（以前は Settings の Vanish after、既定 8）
function cfg(){ const nmin=Math.max(1,+$('nmin').value|0), nmax=Math.max(nmin,+$('nmax').value|0); const smin=Math.max(0.1,+$('smin').value), smax=Math.max(smin,+$('smax').value);
  const lmin=Math.max(1,+$('lmin').value|0), lmax=Math.max(lmin,+$('lmax').value|0);
  return {G:+$('grid').value,per:+$('per').value,dper:+$('dper').value,kper:+$('kper').value,seed:+$('seed').value||1,nmin,nmax,smin,smax,lmin,lmax,straight:+$('straight').value,
    big:+$('big').value,ksmall:{big:0,small:1,mix:0.5}[$('ksize').value],mode:$('mode').value,collide:$('mode').value!=='pass',vanish:VANISH,match:$('match').checked,affinity:+$('affinity').value}; } // MODE：collide（衝突あり、既定）／pass（衝突なし）
function V(){ return {style:$('style').value,sw:+$('sw').value,pad:+$('pad').value,fit:$('fit').value,ink:$('ink').value,paper:$('paper').value,gridlines:$('gridlines').checked,boxes:$('boxes').checked,
  hud:$('hud').checked,hudA:$('hudA').checked,hudB:$('hudB').checked,impact:$('impact').checked,impactLast:$('impactLast').value,trail:$('trail').value,lane:$('lane').checked,ruler:$('ruler').checked,labels:$('labels').checked,impactColor:$('impactColor').value}; }

// 塊：{type, part, n, s(大きさ倍率), v(進む向き), hx,hy(先頭の部品の左上), speed, next, entered, dead, stuck, cells(占有中のマス)}
// 部品 k の左上 = 先頭 − k × v × s（塊は進む向きの後ろへ連なる。L 字は 1 マス×s ずつずれて噛み合う）
function pieces(ch){ const out=[]; const n=ch.walk?1:ch.n; for(let k=0;k<n;k++)out.push([ch.hx-k*ch.v[0]*ch.s, ch.hy-k*ch.v[1]*ch.s]); return out; }
function boxIn(ch,x,y,G){ const W=ch.t.w*ch.s, H=ch.t.h*ch.s; return x+W>0&&x<G&&y+H>0&&y<G; }
function anyIn(ch,G){ return pieces(ch).some(([x,y])=>boxIn(ch,x,y,G)); }
function cellsAt(ch,hx,hy,v,G){ const out=[]; const n=ch.walk?1:ch.n; for(let k=0;k<n;k++){ const px=hx-k*v[0]*ch.s, py=hy-k*v[1]*ch.s; ch.mask.forEach(([a,b])=>{ const X=px+a,Y=py+b; if(X>=0&&Y>=0&&X<G&&Y<G)out.push(Y*G+X); }); } return out; }

function newChain(c,type,now){ const t=TYPES[type], G=c.G; const pool=PARTS[t.pool]; const part=pool[Math.floor(R()*pool.length)];
  const s=t.walk?(R()<c.ksmall?0.5:1):(R()<c.big?2:1); /* 大きい塊は 2 倍、小さい構えは 0.5 倍（4×4 → 2×2） */ const ch={type,t,walk:!!t.walk,part,s,mask:maskOf(t,s),n:t.walk?1:ri(R,c.nmin,c.nmax),speed:c.smin+(c.smax-c.smin)*R(),entered:false,dead:false,stuck:0,cells:[],next:now+R()*0.8/1};
  const W=t.w*s, H=t.h*s;
  if(t.walk){ const e=Math.floor(R()*4); // 構え：ランダムな辺の外からまっすぐ入る
    if(e===0){ ch.hx=-W; ch.hy=ri(R,0,G-H); ch.v=[1,0]; } else if(e===1){ ch.hx=G; ch.hy=ri(R,0,G-H); ch.v=[-1,0]; } else if(e===2){ ch.hy=-H; ch.hx=ri(R,0,G-W); ch.v=[0,1]; } else { ch.hy=G; ch.hx=ri(R,0,G-W); ch.v=[0,-1]; }
    ch.phase='in'; ch.life=ri(R,c.lmin,c.lmax); }
  else { ch.v=t.v.slice(); // 先頭がキャンバス内のどこかを通るように選び、進む向きの逆へ外まで戻す
    if(t.diag){ ch.hx=ri(R,-1,G-1); ch.hy=ri(R,-1,G-1); } else if(ch.v[0]){ ch.hx=ri(R,0,G-W); ch.hy=ri(R,0,G-H); } else { ch.hx=ri(R,0,G-W); ch.hy=ri(R,0,G-H); }
    while(boxIn(ch,ch.hx,ch.hy,G)){ ch.hx-=ch.v[0]; ch.hy-=ch.v[1]; }
    if(c.match&&c.affinity>0&&PAIR[type]&&R()<c.affinity)affine(c,ch); }
  ch.next=now+R()*0.8/ch.speed; return ch; }
// --- Match：偏→ と ←旁（冠↓ と ↑脚）が正面から出会い、その組み合わせが実在する字なら「字になる」 ---
// PAIR：種類 → {kind:表の名前, mate:相手の種類, first:左（上）側か, v:相手が進んでいるべき向き}
const PAIR={L:{kind:'LR',mate:'R',first:true,v:[-1,0]},R:{kind:'LR',mate:'L',first:false,v:[1,0]},T:{kind:'TB',mate:'B',first:true,v:[0,-1]},B:{kind:'TB',mate:'T',first:false,v:[0,1]}};
const mates=(kind,firstE,secondE)=>MATCH&&MATCH[kind][firstE]&&secondE!==undefined?MATCH[kind][firstE][secondE]:undefined;
// Affinity：生まれる塊を、画面にいる相手の正面（同じレーンの反対側の外）に、字になる部品で出す
function affine(c,ch){ const p=PAIR[ch.type], G=c.G;
  const cands=S.chains.filter(o=>o.type===p.mate&&o.entered&&!o.dead&&o.s===1&&o.v[0]===p.v[0]&&o.v[1]===p.v[1]&&(p.first?firstOpts(p.kind,o.part.e).length:(MATCH[p.kind][o.part.e]&&Object.keys(MATCH[p.kind][o.part.e]).some(e=>BYE[ch.type][e]))));
  if(!cands.length)return; const o=cands[Math.floor(R()*cands.length)];
  const opts=p.first?firstOpts(p.kind,o.part.e):Object.keys(MATCH[p.kind][o.part.e]).filter(e=>BYE[ch.type][e]); if(!opts.length)return;
  const e=opts[Math.floor(R()*opts.length)], pool=BYE[ch.type][e]; ch.part=pool[Math.floor(R()*pool.length)]; ch.s=1; ch.mask=maskOf(ch.t,1);
  if(ch.v[0]){ ch.hy=o.hy; ch.hx=ch.v[0]>0?-1:G; } else { ch.hx=o.hx; ch.hy=ch.v[1]>0?-1:G; } }
// 相手（旁・脚）の名前 → それと字になる偏・冠の名前（逆引き。最初に使うときに作る）
let REV=null; function firstOpts(kind,secondE){ if(!REV){ REV={LR:{},TB:{}}; for(const k of ['LR','TB'])for(const [a,m] of Object.entries(MATCH[k]))for(const b of Object.keys(m))(REV[k][b]=REV[k][b]||[]).push(a); }
  const fk=kind==='LR'?'L':'T'; return (REV[kind][secondE]||[]).filter(e=>BYE[fk][e]); }
// 2 つの塊の先頭どうしが、字の形（偏が左・旁が右／冠が上・脚が下）に並んでいれば、その字を返す
function matchOf(a,b){ if(!a||!b||a.s!==1||b.s!==1||a.walk||b.walk)return null; let f=null,g=null;
  if(a.type==='L'&&b.type==='R'){ f=a; g=b; } else if(a.type==='R'&&b.type==='L'){ f=b; g=a; } else if(a.type==='T'&&b.type==='B'){ f=a; g=b; } else if(a.type==='B'&&b.type==='T'){ f=b; g=a; } else return null;
  const kind=f.type==='L'?'LR':'TB'; const ok=kind==='LR'?(g.hx===f.hx+1&&g.hy===f.hy):(g.hy===f.hy+1&&g.hx===f.hx); if(!ok)return null;
  const k=mates(kind,f.part.e,g.part.e); return k?{kind,f,g,kanji:k,x:f.hx,y:f.hy}:null; }

// ---------- 占有（衝突） ----------
let OWN=null; // マス → 塊の番号（-1 は空き）
function release(i){ const ch=S.chains[i]; ch.cells.forEach(k=>{ if(OWN[k]===i)OWN[k]=-1; }); ch.cells=[]; }
function claim(i){ const ch=S.chains[i]; ch.cells=cellsAt(ch,ch.hx,ch.hy,ch.v,S.c.G); ch.cells.forEach(k=>{ OWN[k]=i; }); }
function freeFor(i,cells){ return cells.every(k=>OWN[k]===-1||OWN[k]===i); }

// 1 歩。戻り値：動いたか
function step(i){ const c=S.c, G=c.G, ch=S.chains[i]; const col=c.collide;
  const tryMove=(v)=>{ const nx=ch.hx+v[0], ny=ch.hy+v[1]; const cells=cellsAt(ch,nx,ny,v,G); if(col&&!freeFor(i,cells))return false;
    release(i); ch.hx=nx; ch.hy=ny; ch.v=v; claim(i); recMove(ch); return true; };
  let moved=false;
  if(ch.walk){ const M=G-ch.t.w*ch.s;
    const inside=(x,y)=>x>=0&&y>=0&&x<=M&&y<=M;
    if(ch.phase==='in'){ moved=tryMove(ch.v); if(moved&&inside(ch.hx,ch.hy))ch.phase='wander'; }
    else if(ch.phase==='wander'){ const opts=[[1,0],[-1,0],[0,1],[0,-1]].filter(([a,b])=>inside(ch.hx+a,ch.hy+b));
      const order=(R()<c.straight&&inside(ch.hx+ch.v[0],ch.hy+ch.v[1]))?[ch.v].concat(opts):opts.sort(()=>R()-0.5);
      for(const v of order){ if(tryMove(v)){ moved=true; break; } }
      if(moved&&--ch.life<=0){ const d=[[ch.hx,[-1,0]],[M-ch.hx,[1,0]],[ch.hy,[0,-1]],[M-ch.hy,[0,1]]].sort((a,b)=>a[0]-b[0])[0]; ch.v=d[1]; ch.phase='out'; } }
    else { moved=tryMove(ch.v); }
    if(moved)ch.stuck=0; else if(++ch.stuck>=c.vanish){ ch.dead=true; ch.vanish=true; return false; } // 構え：動けない状態が続いたら消える
  } else {
    moved=tryMove(ch.v);
    if(!moved){ // ぶつかった：先頭の部品を失い、残りで折り返す（最後尾が新しい先頭）
      if(!ch.entered){ ch.dead=true; return false; } // 入口でふさがれていたら、入らずに消えて生まれ直す
      const nc=cellsAt(ch,ch.hx+ch.v[0],ch.hy+ch.v[1],ch.v,G); const k=nc.find(q=>OWN[q]!==-1&&OWN[q]!==i), j=k!==undefined?OWN[k]:-1, other=j>=0?S.chains[j]:null;
      const m=c.match?matchOf(ch,other):null;
      if(m){ recMatch(m); loseHead(j); } // Match：ぶつかる代わりに字になる。両方とも先頭の部品を差し出す
      else recImpact(ch,other,k!==undefined?k%G:ch.hx,k!==undefined?Math.floor(k/G):ch.hy);
      if(loseHead(i))return false; } }
  if(anyIn(ch,G)){ if(!ch.entered)STATS.born++; ch.entered=true; } else if(ch.entered)ch.dead=true;
  return moved; }

function rebuild(){ const c=cfg(); R=rng(c.seed); SIM.k=0; const now=0; OWN=new Int32Array(c.G*c.G).fill(-1); S={c,chains:[]};
  const add=type=>{ const i=S.chains.length; let ch=newChain(c,type,now); S.chains.push(ch);
    // 最初から画面の途中にいるように、ランダムな歩数だけ進めておく（重なりは衝突ルールが解く）
    const k=Math.floor(R()*(c.G+ (ch.walk?c.lmax:ch.n*ch.s))); for(let j=0;j<k;j++){ step(i); if(ch.dead){ release(i); S.chains[i]=ch=newChain(c,type,now); break; } } };
  ORTH.forEach(d=>{ for(let i=0;i<c.per;i++)add(d); }); DIAGS.forEach(d=>{ for(let i=0;i<c.dper;i++)add(d); }); WALKS.forEach(d=>{ for(let i=0;i<c.kper;i++)add(d); });
  lastStatus=-1; lastHud=-1; resetOverlays(); resize(); draw(); status(); }
function status(){ if(RENDERING)return; $('status').textContent=S.c.G+'×'+S.c.G+' · '+S.chains.length+' chains · seed '+S.c.seed+(playing?'':' · paused'); }

// 1フレーム：時間が来た塊だけ 1 マス進める（試みる）
let lastStatus=0;
// 先頭の部品を 1 個失い、残りで折り返す（最後尾が新しい先頭）。削れきったら true
function loseHead(i){ const ch=S.chains[i]; if(ch.dead)return true; release(i); ch.n--; if(ch.n<=0){ recLast(ch); ch.dead=true; ch.vanish=true; return true; } // 最後の 1 個を失った瞬間を記録
  ch.hx-=ch.v[0]*ch.s; ch.hy-=ch.v[1]*ch.s; const tail=pieces(ch)[ch.n-1]; ch.hx=tail[0]; ch.hy=tail[1]; ch.v=[-ch.v[0],-ch.v[1]]; claim(i); return false; }
// pass のとき：先頭どうしが字の形に並んだ瞬間を拾う（ぶつからないので、そのまますれ違う）
let ADJ=new Set();
function passMatches(){ const now=new Set(), heads=new Map(); S.chains.forEach((ch,i)=>{ if(!ch.dead&&ch.entered&&PAIR[ch.type])heads.set(ch.type+':'+ch.hx+','+ch.hy,i); });
  S.chains.forEach((ch,i)=>{ if(ch.dead||!ch.entered||(ch.type!=='L'&&ch.type!=='T'))return; const j=heads.get((ch.type==='L'?'R:'+(ch.hx+1)+','+ch.hy:'B:'+ch.hx+','+(ch.hy+1))); if(j===undefined)return;
    const key=i+'-'+j; now.add(key); if(ADJ.has(key))return; const m=matchOf(ch,S.chains[j]); if(m)recMatch(m); }); ADJ=now; }
function tick(now){ let changed=false; const c=S.c;
  S.chains.forEach((ch,i)=>{ if(ch.dead){ release(i); recEnd(ch); S.chains[i]=ch=newChain(c,ch.type,now); } /* 相手の Match で削れきった塊 */ let guard=0; while(now>=ch.next&&guard++<8){ step(i); ch.next+=1/ch.speed; changed=true;
      if(ch.dead){ release(i); recEnd(ch); S.chains[i]=newChain(c,ch.type,now); break; } }
    if(now-S.chains[i].next>1)S.chains[i].next=now; });
  if(c.match&&!c.collide)passMatches();
  if(changed&&now-lastStatus>0.5){ status(); lastStatus=now; }
  return changed; }

// ---------- 描画 ----------
const cv=$('stage'); let g=cv.getContext('2d'), PX=600, CELL=25, DPR=1, OFF=0, PADV=0; // 録画の書き出しでは g・PX・DPR・PADV を一時的に差し替える（PADV：Ruler が OFF のときに取る余白）
function resize(){ if(RENDERING)return; const r=cv.getBoundingClientRect(); DPR=Math.min(2,window.devicePixelRatio||1); PX=Math.round((r.width||600)*DPR); cv.width=PX; cv.height=PX; CELL=PX/S.c.G; }
// 部品の外枠 O を枠 [x0,y0,x1,y1] に写す（stretch：縦横独立、keep：縦横比を保って中央）
function partPaths(part,box,v){ const O=part.O; const w=Math.max(O[2]-O[0],1), h=Math.max(O[3]-O[1],1); const pd=v.pad*CELL;
  const X0=box[0]+pd, Y0=box[1]+pd, X1=box[2]-pd, Y1=box[3]-pd; let sx=(X1-X0)/w, sy=(Y1-Y0)/h, ox=X0, oy=Y0;
  if(v.fit==='keep'){ const s=Math.min(sx,sy); ox=X0+((X1-X0)-w*s)/2; oy=Y0+((Y1-Y0)-h*s)/2; sx=sy=s; }
  return part.s.map(fl=>{ const pts=[]; for(let i=0;i<fl.length;i+=2)pts.push([ox+(fl[i]-O[0])*sx, oy+(fl[i+1]-O[1])*sy]); return pts; }); }
// L 字（2×2、腕1マス）への写像。腕の帯は部品全体の自然な倍率までに抑えて、腕のマスの中央に置く（jigumi と同じ）
function axisMap(src,dst){ return v=>{ for(let i=0;i<src.length-1;i++){ const a=src[i],b=src[i+1]; if(v<=b||i===src.length-2){ if(b-a<1e-6)return dst[i]; return dst[i]+(v-a)/(b-a)*(dst[i+1]-dst[i]); } } return dst[dst.length-1]; }; }
// 囲み部品を W×H マスの枠に写す。hole=[x0,y0,x1,y1]（マス、枠内の穴）。穴が枠の辺に接していない側が「腕」
function encPaths(part,x,y,W,H,hole,v){ const O=part.O, Hq=part.H, C=CELL, pd=v.pad*C; const X0=x*C, Y0=y*C, X1=X0+W*C, Y1=Y0+H*C;
  const arms=(o0,h0,h1,o1,P0,Ph0,Ph1,P1,cl0,cl1)=>{ const gsc=(P1-P0)/Math.max(o1-o0,1e-6); const src=[o0], dst=[];
    if(cl0){ const a=Math.max(h0-o0,1e-6), at=Ph0-P0, sc=Math.min(gsc,at/a), m=(at-a*sc)/2; dst.push(P0+m); src.push(h0); dst.push(P0+m+a*sc); } else { dst.push(P0); src.push(o0); dst.push(P0); }
    if(cl1){ const a=Math.max(o1-h1,1e-6), at=P1-Ph1, sc=Math.min(gsc,at/a), m=(at-a*sc)/2; src.push(h1); dst.push(P1-m-a*sc); src.push(o1); dst.push(P1-m); } else { src.push(o1); dst.push(P1); src.push(o1); dst.push(P1); }
    return axisMap(src,dst); };
  const fx=arms(O[0],Hq[0],Hq[2],O[2], X0+pd, X0+hole[0]*C-pd, X0+hole[2]*C+pd, X1-pd, hole[0]>0, hole[2]<W);
  const fy=arms(O[1],Hq[1],Hq[3],O[3], Y0+pd, Y0+hole[1]*C-pd, Y0+hole[3]*C+pd, Y1-pd, hole[1]>0, hole[3]<H);
  return part.s.map(fl=>{ const pts=[]; for(let i=0;i<fl.length;i+=2)pts.push([fx(fl[i]),fy(fl[i+1])]); return pts; }); }
function mix(a,b,t){ const p=s=>[1,3,5].map(i=>parseInt(s.slice(i,i+2),16)); const A=p(a),B=p(b); return '#'+A.map((v,i)=>Math.round(v+(B[i]-v)*t).toString(16).padStart(2,'0')).join(''); }
// 塊 ch の部品 1 個を、左上 (x,y) マスに描くときの画（点列の配列）
function glyphPaths(ch,x,y,v){ const t=ch.t, W=t.w*ch.s, H=t.h*ch.s, hole=t.hole?t.hole.map(q=>q*ch.s):null;
  return (hole&&!ch.walk)?encPaths(ch.part,x,y,W,H,hole,v):partPaths(ch.part,[x*CELL,y*CELL,(x+W)*CELL,(y+H)*CELL],v); }
function strokePaths(paths){ g.beginPath(); paths.forEach(pts=>{ g.moveTo(pts[0][0],pts[0][1]); for(let i=1;i<pts.length;i++)g.lineTo(pts[i][0],pts[i][1]); }); g.stroke(); }
function draw(vv){ const v=vv||V(), G=S.c.G; OFF=v.ruler?Math.round(PX*0.05):PADV; CELL=(PX-2*OFF)/G; const GS=G*CELL;
  g.setTransform(1,0,0,1,0,0); g.fillStyle=v.paper; g.fillRect(0,0,PX,PX); g.setTransform(1,0,0,1,OFF,OFF);
  if(v.gridlines){ g.lineWidth=Math.max(1,DPR*0.6); for(let i=1;i<G;i++){ const p=Math.round(i*CELL)+0.5; g.strokeStyle=i%2?'rgba(0,0,0,0.05)':'rgba(0,0,0,0.11)'; g.beginPath(); g.moveTo(p,0); g.lineTo(p,GS); g.moveTo(0,p); g.lineTo(GS,p); g.stroke(); } }
  g.save(); g.beginPath(); g.rect(0,0,GS,GS); g.clip(); // 格子の外は描かない
  if(v.lane)ovLane(v,G); if(v.trail!=='off')ovTrail(v,G);
  const lw=v.style==='hair'?Math.max(1,DPR*0.8):Math.max(1,v.sw*CELL); g.lineCap=v.style==='flat'?'butt':'round'; g.lineJoin=v.style==='flat'?'miter':'round';
  S.chains.forEach(ch=>{ if(ch.dead)return;
    pieces(ch).forEach(([x,y])=>{ if(!boxIn(ch,x,y,G))return;
      if(v.boxes){ g.save(); const bw=Math.max(1.5,DPR*1.4); g.lineWidth=bw; g.setLineDash([4*DPR,3*DPR]); g.strokeStyle='rgba(0,0,0,0.25)'; ch.mask.forEach(([a,b])=>g.strokeRect((x+a)*CELL+bw/2,(y+b)*CELL+bw/2,CELL-bw,CELL-bw)); g.restore(); } /* Boxes は Grid（細い実線）と同じ灰色のまま、線を約 2 倍に太くした破線で見分ける */
      g.lineWidth=lw*(ch.s>1?1.4:1); g.strokeStyle=v.ink;
      /* 構えは部品全体を枠にそのまま写す（門 のように腕が厚い部品を、1 マスの腕に押し込むと潰れるため）。斜めの L 字だけ腕に合わせて写す */
      const paths=glyphPaths(ch,x,y,v);
      strokePaths(paths); }); });
  // OVERLAYS（上に重ねるもの）：消すときはここの行と関数を消す
  if(v.labels)ovLabels(v,G);
  if(S.c.match)ovMatch(v,G,lw);
  if(v.impact){ ovLast(v,G,lw); ovImpact(v,G); } // Last（最後の 1 個）も Impact の一部
  if(v.hud)ovHud(v,G);
  g.restore();
  if(v.ruler)ovRuler(v,G);
}

// =====================================================================
// OVERLAY（仮実装）。どれも独立している。削除するときは、
//   ① この下の該当する関数  ② index.html の該当チェックボックス  ③ draw() の OVERLAYS 一覧の 1 行
// を消せばよい。記録用のフック（rec*）は、関数が無くなっても空で残せば動く。
// =====================================================================
const TYPE_JA={L:'偏',R:'旁',T:'冠',B:'脚',nyo:'繞',tsutsumi:'勹',tare:'垂',mon:'門構',uke:'凵',hako:'匚'};
const cp=s=>'U+'+[...s][0].codePointAt(0).toString(16).toUpperCase().padStart(4,'0');
const STATS={born:0,lost:0,vanished:0,exited:0,t0:0}; let IMPACTS=[], LASTS=[], LOG=[], MATCHES=[];
function resetOverlays(){ Object.assign(STATS,{born:S.chains.filter(c=>c.entered).length,lost:0,vanished:0,exited:0,t0:simNow()}); IMPACTS=[]; LASTS=[]; LOG=[]; MATCHES=[]; SNDQ=[]; ADJ=new Set(); STATS.matched=0; S.chains.forEach(ch=>{ ch.trail=[]; }); }
// --- 記録用のフック（step / tick から呼ぶ） ---
function recMove(ch){ (ch.trail=ch.trail||[]).push([ch.hx+ch.t.w*ch.s/2, ch.hy+ch.t.h*ch.s/2]); if(ch.trail.length>14)ch.trail.shift(); }
function recImpact(ch,other,x,y){ STATS.lost++; const now=simNow(); IMPACTS.push({x,y,t:now}); SNDQ.push({kind:'hit',x,y,type:ch.type,s:ch.s,last:ch.n<=1});
  const a=TYPE_JA[ch.type]+'「'+ch.part.e+'」', b=other?TYPE_JA[other.type]+'「'+other.part.e+'」':'—';
  LOG.push(a+' × '+b+' → '+ch.part.e+' −1'+(ch.n<=1?'（消滅）':'')); if(LOG.length>4)LOG.shift(); }
// 衝突で最後の 1 個を失った瞬間：その部品の位置・形・向きを残す（Impact の Last 演出で使う）
function recLast(ch){ LASTS.push({ch:{t:ch.t,s:ch.s,walk:ch.walk,part:ch.part,type:ch.type,mask:ch.mask},x:ch.hx,y:ch.hy,v:ch.v.slice(),t:simNow(),seed:LASTS.length+STATS.lost}); }
// Match：字になった瞬間。2 つの部品・字・位置を残す（Match の演出と HUD・下の一覧で使う）
function recMatch(m){ STATS.matched=(STATS.matched||0)+1; const e={kind:m.kind,f:{t:m.f.t,s:1,walk:false,part:m.f.part,type:m.f.type,mask:m.f.mask},g:{t:m.g.t,s:1,walk:false,part:m.g.part,type:m.g.type,mask:m.g.mask},kanji:m.kanji,x:m.x,y:m.y,t:simNow()};
  MATCHES.push(e); SNDQ.push({kind:'match',kanji:m.kanji}); LOG.push(m.f.part.e+' ＋ '+m.g.part.e+' → '+m.kanji+'（'+cp(m.kanji)+'）'); if(LOG.length>4)LOG.shift(); if(!RENDERING)harvest(m.kanji); }
function recEnd(ch){ if(ch.dead&&ch.entered){ if(ch.vanish)STATS.vanished++; else STATS.exited++; } } // 入口でふさがれて入らなかった塊は数えない

// --- Lane：各塊の進路を、端から端まで薄い点線で ---
function ovLane(v,G){ g.save(); g.setLineDash([2*DPR,4*DPR]); g.lineWidth=Math.max(1,DPR*0.6); g.strokeStyle=mix(v.ink,v.paper,0.78);
  S.chains.forEach(ch=>{ if(ch.walk)return; const cx=ch.hx+ch.t.w*ch.s/2, cy=ch.hy+ch.t.h*ch.s/2, [vx,vy]=ch.v; g.beginPath();
    if(!vy){ g.moveTo(0,cy*CELL); g.lineTo(G*CELL,cy*CELL); } else if(!vx){ g.moveTo(cx*CELL,0); g.lineTo(cx*CELL,G*CELL); }
    else { const k=G*2; g.moveTo((cx-vx*k)*CELL,(cy-vy*k)*CELL); g.lineTo((cx+vx*k)*CELL,(cy+vy*k)*CELL); } g.stroke(); }); g.restore(); }
// --- Trail：通ってきたマスに点（または点線）。古いほど薄い ---
function ovTrail(v,G){ g.save(); S.chains.forEach(ch=>{ const tr=ch.trail; if(!tr||tr.length<2)return; const n=tr.length;
    for(let i=0;i<n-1;i++){ const a=(i+1)/n; g.fillStyle=g.strokeStyle=mix(v.paper,v.ink,0.15+0.45*a); const [x,y]=tr[i];
      if(v.trail==='line'){ const [x2,y2]=tr[i+1]; g.lineWidth=Math.max(1,DPR*1.2); g.setLineDash([2*DPR,3*DPR]); g.beginPath(); g.moveTo(x*CELL,y*CELL); g.lineTo(x2*CELL,y2*CELL); g.stroke(); }
      else { g.beginPath(); g.arc(x*CELL,y*CELL,Math.max(1.2*DPR,CELL*0.07),0,Math.PI*2); g.fill(); } } }); g.restore(); }
// --- Labels：各塊の先頭に、部品名とコードポイント ---
function ovLabels(v,G){ g.save(); const fs=Math.max(8*DPR,CELL*0.28); g.font=fs+'px Mono, ui-monospace, monospace'; g.fillStyle=mix(v.ink,v.paper,0.45); g.textBaseline='top';
  S.chains.forEach(ch=>{ const [x,y]=pieces(ch)[0]; if(!boxIn(ch,x,y,G))return; g.fillText(ch.part.e+' '+cp(ch.part.e)+(ch.walk?'':' ×'+ch.n),x*CELL+2*DPR,y*CELL-fs*1.05); }); g.restore(); }
// --- Impact：衝突したマスに一瞬 × ---
function ovImpact(v,G){ const now=simNow(); IMPACTS=IMPACTS.filter(e=>now-e.t<0.7); g.save(); g.lineWidth=Math.max(1.5,DPR*1.6);
  const ic=v.impactColor; IMPACTS.forEach(e=>{ const a=1-(now-e.t)/0.7; g.strokeStyle=mix(v.paper,ic,a); /* 色は Impact の色を選べる。消えていくときは紙の色へ */ const r=CELL*0.42, x=(e.x+0.5)*CELL, y=(e.y+0.5)*CELL; g.beginPath(); g.moveTo(x-r,y-r); g.lineTo(x+r,y+r); g.moveTo(x+r,y-r); g.lineTo(x-r,y+r); g.stroke(); }); g.restore(); }
// --- Last：衝突で塊の最後の 1 個が消えるときの演出（Impact の一部。Impact が OFF なら出ない）。色は Impact の色、消えるときは紙の色へ ---
// 演出は Impact 横の Last で選ぶ（ghost / epitaph）。1 つに決めたら、もう片方を LAST_FX と index.html の option から消す
const LAST_FX={
  // Ghost：最後の部品が Impact の色でその場に残り、段階的に薄れて消える
  ghost:{dur:1.6, draw(e,p,v,lw){ const a=Math.ceil((p<0.35?1:1-(p-0.35)/0.65)*4)/4; g.strokeStyle=mix(v.paper,v.impactColor,a); g.lineWidth=lw*(e.ch.s>1?1.4:1); strokePaths(glyphPaths(e.ch,e.x,e.y,v)); }},
  // Epitaph：消えた部品のマスを破線で囲み、部品名・コードポイント・×0 をしばらく残す（Labels と同じ書式）
  epitaph:{dur:4.0, draw(e,p,v){ const a=p<0.6?1:1-(p-0.6)/0.4, c=mix(v.paper,v.impactColor,a), fs=Math.max(8*DPR,CELL*0.28);
    g.save(); g.strokeStyle=c; g.lineWidth=Math.max(1,DPR*0.9); g.setLineDash([3*DPR,3*DPR]); e.ch.mask.forEach(([u,w])=>g.strokeRect((e.x+u)*CELL+0.5,(e.y+w)*CELL+0.5,CELL-1,CELL-1)); g.setLineDash([]);
    g.font='700 '+fs+'px Mono, ui-monospace, monospace'; g.textBaseline='top'; const txt=e.ch.part.e+' '+cp(e.ch.part.e)+' ×0', tx=e.x*CELL+2*DPR, ty=e.y*CELL-fs*1.05;
    g.lineWidth=3*DPR; g.strokeStyle=v.paper; g.strokeText(txt,tx,ty); g.fillStyle=c; g.fillText(txt,tx,ty); g.restore(); }},
};
function ovLast(v,G,lw){ const fx=LAST_FX[v.impactLast], now=simNow(); LASTS=fx?LASTS.filter(e=>now-e.t<fx.dur):[]; if(!fx)return;
  g.save(); LASTS.forEach(e=>fx.draw(e,(now-e.t)/fx.dur,v,lw)); g.restore(); }
// --- Match：字になった 2×2 のマスに、完成した字そのものを Impact の色で描き、枠と「女＋子→好」を出す（3 秒）---
// 字の画（GLYPHS）がまだ読み込めていないときだけ、2 つの部品を並べて描く
function ovMatch(v,G,lw){ const now=simNow(), D=3; MATCHES=MATCHES.filter(e=>now-e.t<D); if(!MATCHES.length)return; g.save();
  MATCHES.forEach(e=>{ const p=(now-e.t)/D, a=p<0.6?1:1-(p-0.6)/0.4, c=mix(v.paper,v.impactColor,a), lr=e.kind==='LR', gl=GLYPHS&&GLYPHS[e.kanji];
    g.strokeStyle=c; g.lineWidth=lw*1.4; /* 2×2 の大きさなので、大きい塊と同じ太さ */
    if(gl)strokePaths(partPaths(gl,[e.x*CELL,e.y*CELL,(e.x+2)*CELL,(e.y+2)*CELL],v));
    else { strokePaths(glyphPaths(e.f,e.x,e.y,v)); strokePaths(glyphPaths(e.g,lr?e.x+1:e.x,lr?e.y:e.y+1,v)); }
    g.lineWidth=Math.max(1.5,DPR*1.6); g.strokeRect(e.x*CELL,e.y*CELL,2*CELL,2*CELL);
    const fs=Math.max(12*DPR,CELL*0.56); g.font='700 '+fs+'px Mono, "Hiragino Mincho ProN", "Noto Serif JP", serif'; g.textBaseline='bottom'; const txt=e.f.part.e+'＋'+e.g.part.e+'→'+e.kanji;
    g.lineWidth=3*DPR; g.strokeStyle=v.paper; g.strokeText(txt,e.x*CELL,e.y*CELL-2*DPR); g.fillStyle=c; g.fillText(txt,e.x*CELL,e.y*CELL-2*DPR); });
  g.restore(); }
// 画面の下に、この回に生まれた字を並べる（動画には入らない）
function harvest(k){ const h=$('harvest'); if(!h)return; const sp=document.createElement('span'); sp.textContent=k; sp.title=cp(k); h.appendChild(sp); while(h.children.length>60)h.removeChild(h.firstChild); }
// --- HUD：右上に A（統計と経過時間）、左下に B（直近 4 件の衝突ログ）。A・B は HUD が ON のときだけ出る ---
function ovHud(v,G){ const now=simNow(), el=Math.max(0,now-STATS.t0), mm=String(Math.floor(el/60)).padStart(2,'0'), ss=String(Math.floor(el%60)).padStart(2,'0');
  const fs=Math.max(9*DPR,Math.min(13*DPR,CELL*0.36)), lh=fs*1.35, pad=6*DPR, S0=G*CELL;
  const put=(s,x,y,weight,size,col)=>{ g.font=(weight||'')+' '+size+'px Mono, ui-monospace, monospace'; g.lineWidth=3*DPR; g.strokeStyle=v.paper; g.strokeText(s,x,y); g.fillStyle=col; g.fillText(s,x,y); };
  g.save(); g.textBaseline='top';
  if(v.hudA){ // A：右上。統計と経過時間
    g.textAlign='right'; put('chains '+S.chains.length+' · born '+STATS.born+' · lost '+STATS.lost+' · vanished '+STATS.vanished+(S.c.match?' · matched '+(STATS.matched||0):''),S0-pad,pad,'700',fs,mix(v.ink,v.paper,0.25));
    put('t '+mm+':'+ss,S0-pad,pad+lh,'700',fs*0.92,mix(v.ink,v.paper,0.25)); }
  if(v.hudB&&LOG.length){ // B：左下。直近 4 件の衝突ログ（いちばん下が最新）
    g.textAlign='left'; g.textBaseline='bottom'; LOG.forEach((s,k)=>{ const y=S0-pad-(LOG.length-1-k)*lh; put(s,pad,y,'',fs*0.92,mix(v.ink,v.paper,k===LOG.length-1?0.3:0.5)); }); }
  g.restore(); }
// --- Ruler：四辺の外側にマス目盛り（4 マスごとに数字）。ON のときは周りに余白を取る ---
function ovRuler(v,G){ g.save(); const c=mix(v.ink,v.paper,0.5); g.strokeStyle=c; g.fillStyle=c; g.lineWidth=Math.max(1,DPR*0.7); const fs=Math.max(8*DPR,OFF*0.32); g.font=fs+'px Mono, ui-monospace, monospace';
  const S0=G*CELL; g.beginPath(); for(let i=0;i<=G;i++){ const p=i*CELL, L=(i%4===0)?OFF*0.38:OFF*0.18; g.moveTo(p,-3*DPR); g.lineTo(p,-3*DPR-L); g.moveTo(p,S0+3*DPR); g.lineTo(p,S0+3*DPR+L); g.moveTo(-3*DPR,p); g.lineTo(-3*DPR-L,p); g.moveTo(S0+3*DPR,p); g.lineTo(S0+3*DPR+L,p); } g.stroke();
  g.textBaseline='bottom'; for(let i=0;i<=G;i+=4){ g.textAlign='left'; g.fillText(String(i),i*CELL+2*DPR,-3*DPR-OFF*0.2); g.textAlign='right'; g.fillText(String(i),-3*DPR-OFF*0.2,i*CELL+fs+2*DPR); } g.restore(); }

// ---------- ループ ----------
// 1 コマ進める（ライブも録画の書き出しも、これだけで動きを進める）
function simStep(){ SIM.k++; return tick(simNow()); }
// ライブ：実時間の経過ぶんだけ固定のコマを進める（タブが隠れていた間などの大きな空白は 0.25 秒で打ち切る＝その間は止まっていたことにする）
let lastHud=0, lastReal=null, acc=0;
function loop(t){ const real=t/1000; const gap=lastReal===null?0:Math.min(0.25,real-lastReal); lastReal=real;
  if(playing&&S&&!RENDERING){ acc+=gap; let ch=false; while(acc>=DT){ acc-=DT; ch=simStep()||ch; playSounds(takeSounds()); if(REC)recTick(); } const now=simNow(), v=V();
    if(ch||MATCHES.length||(v.impact&&(IMPACTS.length||LASTS.length))||(v.hud&&now-lastHud>0.5)){ draw(); lastHud=now; } }
  else acc=0;
  requestAnimationFrame(loop); }
function setPlaying(p){ playing=p; $('playbtn').textContent=playing?'❚❚ Pause':'▶ Play'; if(S)status(); } // 止めている間は SIM が進まないので、再開してもそのまま続く

// =====================================================================
// 音（Sound）。rigo / naiji / jigumi と同じ矩形波（Web Audio）。2 種類：
//   hit   ぶつかって先頭の部品を失う音。短い下降音。ぶつかった位置で高さが決まる（上の列・左の列ほど高い、5 音音階で 2 オクターブ）。
//         大きい塊は 1 オクターブ下。最後の 1 個を失うときは、さらに 1 オクターブ下で長め
//   match 字になる音。字のコードポイントで決まる根音から、長三和音を上へ 4 音のアルペジオ（同じ字はいつも同じ音型）
// 出来事はシミュレーションが SNDQ に積み、1 コマごとに取り出す（ライブは即座に鳴らし、録画は同じ出来事から合成して動画に入れる）
// =====================================================================
let SNDQ=[];
const PENT=[0,3,5,7,10], note=(base,i)=>base*Math.pow(2,(12*Math.floor(i/5)+PENT[((i%5)+5)%5])/12);
// 1 コマぶんの音：hit は 3 個まで、match は 2 個まで（多すぎると濁るので）
function takeSounds(){ const q=SNDQ; SNDQ=[]; let h=0,m=0; return q.filter(e=>e.kind==='hit'?h++<3:m++<2); }
function scheduleSound(ac,dest,e,t0,vol){ vol=vol||1; const G=S?S.c.G:24;
  const tone=(f0,f1,at,len,amp)=>{ const o=ac.createOscillator(), g=ac.createGain(); o.type='square'; o.connect(g); g.connect(dest);
    o.frequency.setValueAtTime(f0,at); o.frequency.exponentialRampToValueAtTime(f1,at+len); g.gain.setValueAtTime(0.0001,t0); g.gain.setValueAtTime(amp*vol,at); g.gain.exponentialRampToValueAtTime(0.0001,at+len); o.start(t0); o.stop(at+len+0.02); };
  if(e.kind==='hit'){ const pos=(e.type==='L'||e.type==='R')?e.y:(e.type==='T'||e.type==='B')?e.x:(e.x+e.y)/2; const idx=9-Math.max(0,Math.min(9,Math.floor(pos/G*10)));
    let f=note(196,idx)*(e.s>1?0.5:1); if(e.last)f*=0.5; tone(f,f*0.7,t0,e.last?0.16:0.05,e.last?0.11:0.07); }
  else { const c=e.kanji.codePointAt(0), root=note(392,c%10); [1,1.25,1.5,2].forEach((r,k)=>tone(root*r,root*r*0.98,t0+k*0.07,0.3,0.06)); } }
// ライブ：AudioContext（最初の操作のあとで鳴る）。圧縮をかけて、重なっても割れないようにする
let AC=null, ACOUT=null;
function playSounds(list){ if(!list.length||!$('sound').checked||RENDERING)return; try{ if(!AC){ AC=new (window.AudioContext||window.webkitAudioContext)(); ACOUT=AC.createDynamicsCompressor(); ACOUT.connect(AC.destination); }
  if(AC.state==='suspended')AC.resume(); const t=AC.currentTime+0.01, vol=+$('vol').value; list.forEach(e=>scheduleSound(AC,ACOUT,e,t,vol)); }catch(err){} }
// 録画：コマごとの出来事 [{f, e}] から、OfflineAudioContext で合成する。Edges=fade なら音も同じ長さでフェード
async function renderAudio(events,total,fadeFrames,vol){ const sr=48000, dur=total/FPS; const ac=new OfflineAudioContext(1,Math.ceil((dur+0.6)*sr),sr);
  const master=ac.createGain(), comp=ac.createDynamicsCompressor(); master.connect(comp); comp.connect(ac.destination);
  if(fadeFrames){ const fd=fadeFrames/FPS; master.gain.setValueAtTime(0,0); master.gain.linearRampToValueAtTime(1,fd); master.gain.setValueAtTime(1,Math.max(fd,dur-fd)); master.gain.linearRampToValueAtTime(0,dur); }
  else { master.gain.setValueAtTime(1,dur-0.02); master.gain.linearRampToValueAtTime(0,dur); }
  events.forEach(({f,e})=>scheduleSound(ac,master,e,f/FPS,vol)); return await ac.startRendering(); }

// =====================================================================
// 録画（REC）。⏺ を押した瞬間の状態を保存し、■ までのコマ数を数える。
// ■ のあと、保存した状態から同じ動きを 1 コマずつ描き直して、30fps の動画（MP4、非対応なら WebM）に書き出す。
// 動きは固定のコマで進むので、書き出した動画は画面で見ていたものと同じになる。見た目の設定の切り替えも、コマごとに記録して反映する。
// =====================================================================
let RENDERING=false, REC=null;
const REC_MAX=120; // 録画の上限（秒）。動画をメモリ上で組み立てるため
const recFrames=()=>REC?SIM.k-REC.k0:0;
const mmss=sec=>String(Math.floor(sec/60)).padStart(2,'0')+':'+String(Math.floor(sec%60)).padStart(2,'0');
// --- 状態の保存・復元（塊・占有・乱数・コマ・統計・重ね描きの記録） ---
function cloneChain(ch){ return Object.assign({},ch,{v:ch.v.slice(),cells:ch.cells.slice(),trail:(ch.trail||[]).map(p=>p.slice())}); }
function snapshot(){ return {c:S.c,chains:S.chains.map(cloneChain),own:OWN.slice(),rng:R.get(),k:SIM.k,stats:Object.assign({},STATS),impacts:IMPACTS.map(e=>Object.assign({},e)),lasts:LASTS.map(e=>Object.assign({},e)),matches:MATCHES.map(e=>Object.assign({},e)),adj:[...ADJ],log:LOG.slice(),lastStatus,lastHud}; }
function restore(sn){ S={c:sn.c,chains:sn.chains.map(cloneChain)}; OWN=sn.own.slice(); R=rng(1); R.set(sn.rng); SIM.k=sn.k; Object.assign(STATS,sn.stats);
  IMPACTS=sn.impacts.map(e=>Object.assign({},e)); LASTS=sn.lasts.map(e=>Object.assign({},e)); SNDQ=[]; MATCHES=(sn.matches||[]).map(e=>Object.assign({},e)); ADJ=new Set(sn.adj||[]); LOG=sn.log.slice(); lastStatus=sn.lastStatus; lastHud=sn.lastHud; }
// --- ⏺ / ■ ---
function startRec(){ if(!S||RENDERING||REC)return; $('result').innerHTML=''; REC={snap:snapshot(),k0:SIM.k,vis:[{k:SIM.k,v:V()}]}; recUI(); }
function endRec(){ if(!REC)return null; const r=REC; r.k1=SIM.k; REC=null; recUI(); return r; }
function recVis(){ if(!REC)return; const e={k:SIM.k,v:V()}; const last=REC.vis[REC.vis.length-1]; if(last.k===e.k)REC.vis[REC.vis.length-1]=e; else REC.vis.push(e); } // 見た目の設定を切り替えたコマを記録
function recTick(){ if(recFrames()>=Math.round(Math.min(REC_MAX,Math.max(1,+$('recmax').value||REC_MAX))*FPS))renderRec(endRec()); else if(recFrames()%15===0)recUI(); }
function recUI(){ const b=$('recbtn'); if(REC){ b.textContent='■ '+mmss(recFrames()/FPS); b.classList.add('rec'); b.title='録画を止めて書き出す（R）'; }
  else { b.textContent='⏺ Rec'; b.classList.remove('rec'); b.title='ここから録画（R）。■ で止めると、同じ動きを動画に書き出す'; } }
function toggleRec(){ if(RENDERING)return; if(REC)renderRec(endRec()); else startRec(); }
// --- 書き出し ---
let downloads=null; (async()=>{try{if(window.claude&&claude.use){downloads=await claude.use('downloads');}}catch(e){downloads=null;}})();
async function pickCodecs(W,H,fps,withAudio){ if(!('VideoEncoder' in window))return null;
  const tryV=async c=>{ try{ return (await VideoEncoder.isConfigSupported({codec:c,width:W,height:H,framerate:fps,bitrate:12_000_000})).supported; }catch(e){ return false; } };
  const tryA=async c=>{ if(!withAudio)return true; if(!('AudioEncoder' in window))return false; try{ return (await AudioEncoder.isConfigSupported({codec:c,sampleRate:48000,numberOfChannels:1,bitrate:128000})).supported; }catch(e){ return false; } };
  const v264=W>1920?'avc1.640033':'avc1.640028';
  if(await tryV(v264)&&await tryA('mp4a.40.2'))return {container:'mp4',v:v264,a:'mp4a.40.2'};
  if(await tryV('avc1.4d0028')&&await tryA('mp4a.40.2'))return {container:'mp4',v:'avc1.4d0028',a:'mp4a.40.2'};
  if(await tryV('vp09.00.40.08')&&await tryA('opus'))return {container:'webm',v:'vp09.00.40.08',a:'opus'};
  if(await tryV('vp8')&&await tryA('opus'))return {container:'webm',v:'vp8',a:'opus'};
  return null; }
// 下端中央のクレジット 1 行（rigo / naiji / jigumi の export-credits.js と同じ文言・同じ色の決め方。ouhen は Canvas なのでここで描く）
const CREDIT='credits: ogrew.github.io/ouhen/credits.html';
function creditColor(paper){ const rgb=/^#[0-9a-f]{6}$/i.test(paper)?paper.slice(1).match(/../g).map(x=>parseInt(x,16)):[255,255,255];
  const lin=rgb.map(x=>{ x/=255; return x<=0.04045?x/12.92:((x+0.055)/1.055)**2.4; }); const light=lin[0]*0.2126+lin[1]*0.7152+lin[2]*0.0722, ink=light>0.179?0:255;
  return 'rgb('+rgb.map(x=>Math.round(ink*0.8+x*0.2)).join(',')+')'; }
function drawCredit(ctx,W,margin,paper){ const size=Math.min(W*0.0105,margin*0.65); ctx.save(); ctx.setTransform(1,0,0,1,0,0); ctx.font=size+'px Mono, ui-monospace, Menlo, monospace'; ctx.fillStyle=creditColor(paper);
  ctx.textAlign='center'; ctx.textBaseline='middle'; ctx.fillText(CREDIT,W/2,W-margin*0.4); ctx.restore(); } // Ruler の目盛りより少し下（余白の下寄り）
const vname=(r,ext,W)=>'ouhen_'+r.snap.c.G+'x'+r.snap.c.G+'_s'+r.snap.c.seed+'_t'+mmss(r.k0/FPS).replace(':','m')+'s_'+((r.k1-r.k0)/FPS).toFixed(1)+'s_'+W+'.'+ext;
async function renderRec(r){ if(!r)return; const total=r.k1-r.k0; if(total<FPS/2){ $('status').textContent='録画が短すぎるため書き出しませんでした（0.5 秒未満）'; return; }
  const W=+$('recsize').value, fade=$('recedge').value==='fade'?Math.min(Math.round(FPS*0.5),Math.floor(total/3)):0;
  const withAudio=$('sound').checked, codecs=await pickCodecs(W,W,FPS,withAudio); if(!codecs){ $('status').textContent='このブラウザでは動画を書き出せません（WebCodecs 非対応）。Chrome / Edge をお使いください'; return; }
  try{ await document.fonts.load('10px Mono'); }catch(e){}
  if(GLYPHS_P&&!GLYPHS){ $('status').textContent='loading glyphs…'; await GLYPHS_P; } // 動画では、字になったところを完成した字で描く
  RENDERING=true; document.body.classList.add('rendering'); $('prog').style.display=''; $('bar').style.width='0%'; $('result').innerHTML='';
  const live=snapshot(), sw={g,PX,DPR,PADV}; const off=document.createElement('canvas'); off.width=off.height=W; const og=off.getContext('2d');
  const isMp4=codecs.container==='mp4'; let muxer,target;
  if(isMp4){ target=new Mp4Muxer.ArrayBufferTarget(); muxer=new Mp4Muxer.Muxer({target,video:{codec:'avc',width:W,height:W},audio:withAudio?{codec:'aac',sampleRate:48000,numberOfChannels:1}:undefined,fastStart:'in-memory'}); }
  else { target=new WebMMuxer.ArrayBufferTarget(); muxer=new WebMMuxer.Muxer({target,video:{codec:codecs.v.startsWith('vp8')?'V_VP8':'V_VP9',width:W,height:W,frameRate:FPS},audio:withAudio?{codec:'A_OPUS',sampleRate:48000,numberOfChannels:1}:undefined}); }
  let failed=null; const venc=new VideoEncoder({output:(ch,meta)=>muxer.addVideoChunk(ch,meta),error:e=>{failed=e;}});
  venc.configure({codec:codecs.v,width:W,height:W,framerate:FPS,bitrate:W>1440?24_000_000:12_000_000,...(isMp4?{avc:{format:'avc'}}:{})});
  const visAt=k=>{ let v=r.vis[0].v; for(const e of r.vis){ if(e.k<=k)v=e.v; else break; } return v; };
  const onScreen=v=>{ g=sw.g; PX=sw.PX; DPR=sw.DPR; PADV=0; draw(v); }; // 10 コマごとに画面にも同じコマを出す
  try{
    if(withAudio){ // 音：同じ区間をもう一度（描かずに）動かして出来事を集め、合成してから入れる
      $('status').textContent='rendering sound…'; restore(r.snap); const events=[]; for(let f=0;f<total;f++){ simStep(); takeSounds().forEach(e=>events.push({f:f+1,e})); }
      const buf=await renderAudio(events,total,fade,+$('vol').value); const aenc=new AudioEncoder({output:(ch,meta)=>muxer.addAudioChunk(ch,meta),error:e=>{failed=e;}});
      aenc.configure({codec:codecs.a,sampleRate:48000,numberOfChannels:1,bitrate:128000}); const data=buf.getChannelData(0), CH=4800, n=Math.min(data.length,Math.ceil(total/FPS*48000));
      for(let i=0;i<n;i+=CH){ const m=Math.min(CH,n-i); const ad=new AudioData({format:'f32-planar',sampleRate:48000,numberOfFrames:m,numberOfChannels:1,timestamp:Math.round(i/48000*1e6),data:data.subarray(i,i+m)}); aenc.encode(ad); ad.close(); }
      await aenc.flush(); aenc.close(); }
    restore(r.snap); const t0=performance.now();
    for(let f=0;f<total;f++){ if(failed)throw failed; const v=visAt(SIM.k);
      g=og; PX=W; DPR=W/640; PADV=v.ruler?0:Math.round(W*0.03); draw(v);
      const margin=v.ruler?Math.round(W*0.05):PADV;
      if(fade){ const a=f<fade?1-f/fade:(f>=total-fade?(f-(total-fade)+1)/fade:0); if(a>0){ og.save(); og.setTransform(1,0,0,1,0,0); og.globalAlpha=Math.min(1,a); og.fillStyle=v.paper; og.fillRect(0,0,W,W); og.restore(); } }
      drawCredit(og,W,margin,v.paper);
      const vf=new VideoFrame(off,{timestamp:Math.round(f*1e6/FPS),duration:Math.round(1e6/FPS)}); venc.encode(vf,{keyFrame:f%(FPS*2)===0}); vf.close();
      while(venc.encodeQueueSize>6)await new Promise(res=>setTimeout(res,5));
      if(f%10===0){ onScreen(v); const pc=Math.round((f+1)/total*100); $('bar').style.width=pc+'%'; const el=(performance.now()-t0)/1000; $('status').textContent='rendering '+(f+1)+'/'+total+'  '+pc+'%  残り約 '+Math.ceil(el/(f+1)*(total-f-1))+'s'; await new Promise(res=>setTimeout(res,0)); }
      simStep(); SNDQ=[]; }
    await venc.flush(); venc.close(); muxer.finalize();
    const blob=new Blob([target.buffer],{type:isMp4?'video/mp4':'video/webm'}); const name=vname(r,isMp4?'mp4':'webm',W); const url=URL.createObjectURL(blob);
    const vid=document.createElement('video'); vid.controls=true; vid.loop=true; vid.src=url; vid.style.width='min(60vw,420px)'; $('result').appendChild(vid);
    const info=document.createElement('div'); info.className='hint'; info.textContent=name+'  ('+(blob.size/1048576).toFixed(1)+' MB, '+codecs.container.toUpperCase()+' '+codecs.v+(withAudio?' + '+codecs.a:'')+', '+total+' frames @'+FPS+'fps)'; $('result').appendChild(info);
    let saved=false; if(downloads){ try{ await downloads.save({filename:name,data:blob}); saved=true; }catch(e){} }
    if(!saved){ const a=document.createElement('a'); a.href=url; a.download=name; a.textContent='⤓ Download '+name; a.className='dl'; $('result').appendChild(a); try{a.click();}catch(e){} }
    $('bar').style.width='100%'; RENDERING=false; restore(live); g=sw.g; PX=sw.PX; DPR=sw.DPR; PADV=0; status(); $('status').textContent+=' · saved '+(total/FPS).toFixed(1)+'s';
  }catch(e){ console.error(e); RENDERING=false; restore(live); g=sw.g; PX=sw.PX; DPR=sw.DPR; PADV=0; $('status').textContent='render failed: '+(e&&e.message||e); }
  document.body.classList.remove('rendering'); $('prog').style.display='none'; resize(); draw(); }

// ---------- UI ----------
// MODE ごとの説明
const MODE_HINT={collide:'ぶつかるたびに先頭の部品を1個失って折り返す。削れきったら消える（構えは動けない状態が 3 歩続いたら消える）',
  pass:'ぶつからない。塊どうしは同じマスに重ねて描かれ、そのまま進む向きへ枠の外まで抜けていく（構えは歩き終えたら一番近い辺から抜ける）'};
function readouts(){ $('modehint').textContent=MODE_HINT[$('mode').value]||''; $('hudopts').style.display=$('hud').checked?'inline-flex':'none'; $('impactopts').style.display=$('impact').checked?'inline-flex':'none'; $('gridv').textContent=$('grid').value; $('perv').textContent=$('per').value; $('dperv').textContent=$('dper').value; $('kperv').textContent=$('kper').value; $('soundopts').style.display=$('sound').checked?'inline-flex':'none'; $('volv').textContent=(+$('vol').value).toFixed(2); $('affinityv').textContent=(+$('affinity').value).toFixed(2); $('straightv').textContent=(+$('straight').value).toFixed(2); $('bigv').textContent=(+$('big').value).toFixed(2); $('swv').textContent=(+$('sw').value).toFixed(3); $('padv').textContent=(+$('pad').value).toFixed(2); }
// 動きに関わる設定を変えると全体を作り直す。録画中なら、そこまでを書き出す
function rebuildFromUI(){ const r=endRec(); rebuild(); if(r)renderRec(r); }
['grid','per','dper','kper','lmin','lmax','straight','seed','nmin','nmax','smin','smax','big','mode','ksize','match','affinity'].forEach(k=>{ $(k).oninput=readouts; $(k).onchange=()=>{ readouts(); rebuildFromUI(); }; });
['style','sw','pad','fit','ink','paper','gridlines','boxes','hud','hudA','hudB','impact','trail','lane','ruler','labels','impactColor','impactLast'].forEach(k=>{ $(k).oninput=()=>{ readouts(); recVis(); if(S)draw(); }; $(k).onchange=$(k).oninput; });
$('playbtn').onclick=()=>setPlaying(!playing);
$('resetbtn').onclick=()=>{ $('seed').value=1+Math.floor(Math.random()*999999); rebuildFromUI(); };
$('recbtn').onclick=toggleRec; recUI();
$('vol').oninput=readouts; $('sound').onchange=()=>{ readouts(); if($('sound').checked)playSounds([{kind:'match',kanji:'往'}]); }; // ON にしたとき試しに 1 回鳴らす（音はユーザーの操作のあとでないと出ないため）
document.addEventListener('keydown',e=>{ if(['INPUT','SELECT'].includes(e.target.tagName)||e.metaKey||e.ctrlKey||e.altKey)return; if(e.code==='Space'){ e.preventDefault(); if(!RENDERING)setPlaying(!playing); } else if(e.code==='KeyR'){ e.preventDefault(); toggleRec(); } });
document.addEventListener('mousedown',e=>{ if(e.target.closest&&e.target.closest('button'))e.preventDefault(); },true);
let settingsOpen=true; $('settoggle').onclick=()=>{ settingsOpen=!settingsOpen; $('settings').style.display=settingsOpen?'':'none'; $('settoggle').classList.toggle('on',!settingsOpen); if(S){ resize(); draw(); } };
window.addEventListener('resize',()=>{ if(S&&!RENDERING){ resize(); draw(); } });
readouts();
Promise.all([fetch('parts.json').then(r=>r.json()),fetch('match.json').then(r=>r.json())]).then(([d,m])=>{ PARTS=d; MATCH=m; GLYPHS_P=fetch('match-glyphs.json').then(r=>r.json()).then(gs=>{ for(const k in gs){ const q=gs[k]; q.O=q.O.map(x=>x*10); q.s=q.s.map(st=>st.map(x=>x*10)); } GLYPHS=gs; }).catch(()=>{}); BYE={}; for(const k of ['L','R','T','B']){ BYE[k]={}; d[k].forEach(q=>{ (BYE[k][q.e]=BYE[k][q.e]||[]).push(q); }); } if(innerWidth<=820)$('settoggle').click(); rebuild(); requestAnimationFrame(loop); });
