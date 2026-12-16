// bunkai — 名前の漢字を IDC の構成どおり部品にほどき、キャンバスに転がす。
// データ：kanji.json（src/build_bunkai.py、KanjiVG の部品の木と筆画）。座標は 109×109。
'use strict';

const SAMPLE = '往返\n漢字分解';
const LS_KEY = 'bunkai.names';

const cv = document.getElementById('stage');
const g = cv.getContext('2d');
const $ = id => document.getElementById(id);

let KVG = null;          // {字: 木}
let NAMES = [];          // ['伊藤 直樹', ...]
let depth = Infinity;    // 1 または Infinity
let bodies = [];         // キャンバス上のパーツ
let W = 0, H = 0, DPR = 1;
let K = 1;               // 109 単位 → px
let grab = null;         // {b, dx, dy}

// ---------- 筆画：SVG パス → 折れ線 ----------
function parsePath(d) {
  const tok = d.match(/[A-Za-z]|-?\d*\.?\d+(?:e-?\d+)?/g);
  const pts = [];
  let i = 0, cmd = '', x = 0, y = 0, cx2 = 0, cy2 = 0, prevC = false;
  const n = () => parseFloat(tok[i++]);
  const cubic = (x1, y1, x2, y2, x3, y3) => {
    const N = 10;
    for (let s = 1; s <= N; s++) {
      const t = s / N, u = 1 - t;
      pts.push(u*u*u*x + 3*u*u*t*x1 + 3*u*t*t*x2 + t*t*t*x3,
               u*u*u*y + 3*u*u*t*y1 + 3*u*t*t*y2 + t*t*t*y3);
    }
    cx2 = x2; cy2 = y2; x = x3; y = y3; prevC = true;
  };
  while (i < tok.length) {
    if (/[A-Za-z]/.test(tok[i])) cmd = tok[i++];
    const rel = cmd === cmd.toLowerCase(), ox = rel ? x : 0, oy = rel ? y : 0;
    switch (cmd.toUpperCase()) {
      case 'M': x = ox + n(); y = oy + n(); pts.push(x, y); prevC = false; cmd = rel ? 'l' : 'L'; break;
      case 'L': x = ox + n(); y = oy + n(); pts.push(x, y); prevC = false; break;
      case 'C': { const a = ox + n(), b = oy + n(), c = ox + n(), e = oy + n(), f = ox + n(), h = oy + n(); cubic(a, b, c, e, f, h); break; }
      case 'S': {
        const a = prevC ? 2*x - cx2 : x, b = prevC ? 2*y - cy2 : y;
        const c = ox + n(), e = oy + n(), f = ox + n(), h = oy + n(); cubic(a, b, c, e, f, h); break;
      }
      default: i++; // 想定外（KanjiVG は M/C/S のみ）
    }
  }
  return pts;
}

// ---------- 木 → パーツ ----------
// 節：{e, p(分割の鍵), groups, loose(筆画), parent}
function buildTree(arr, strokes, parent) {
  const n = {e: arr[0], p: arr[1] ? arr[0] + '|' + (arr[1].split('.')[1] || '') : '', groups: [], loose: [], parent};
  for (let i = 2; i < arr.length; i++) {
    const k = arr[i];
    if (typeof k === 'string') { strokes.push(parsePath(k)); n.loose.push(strokes.length - 1); }
    else n.groups.push(buildTree(k, strokes, n));
  }
  return n;
}
const allStrokes = n => n.loose.concat(...n.groups.map(allStrokes));
const hasNamed = n => n.groups.some(c => c.e || hasNamed(c));
const atomic = n => !hasNamed(n);
const isDesc = (a, anc) => { for (let x = a.parent; x; x = x.parent) if (x === anc) return true; return false; };
function splitsIn(n, out = []) { for (const c of n.groups) { if (c.p) out.push(c); splitsIn(c, out); } return out; }

// maxDepth：1 なら 1 段、Infinity なら最後まで。返り値：[{e, s:[筆画番号]}]
function decompose(root, maxDepth) {
  let r = root;
  while (r.groups.length === 1 && !r.loose.length) r = r.groups[0];
  if (atomic(r)) return [{e: root.e, s: allStrokes(r)}];
  const ent = [];
  (function expand(n, d) {
    for (const c of n.groups) {
      if (c.p || d + 1 >= maxDepth || atomic(c)) ent.push(c);
      else expand(c, d + 1);
    }
    if (n.loose.length) ent.push({e: '', loose: n.loose, groups: [], p: ''});
  })(r, 0);
  // 2 か所に分かれた部品（裏 の 衣 など）：相方が外にあるなら、入れ物から抜き出して相方とつなぐ
  const splits = splitsIn(r);
  const extract = new Set();
  for (const n of ent) {
    if (n.p || !n.parent) continue;
    for (const s of splits) {
      if (!isDesc(s, n)) continue;
      if (splits.some(o => o !== s && o.p === s.p && !isDesc(o, n))) extract.add(s);
    }
  }
  const out = [], byKey = new Map();
  const take = (n, strokes) => {
    if (!strokes.length) return;
    if (n.p) {
      if (byKey.has(n.p)) { byKey.get(n.p).s.push(...strokes); return; }
      const q = {e: n.e, s: strokes}; byKey.set(n.p, q); out.push(q); return;
    }
    out.push({e: n.e, s: strokes});
  };
  for (const n of ent) {
    let s = allStrokes(n);
    if (!n.p) for (const x of extract) if (isDesc(x, n)) { const rm = new Set(allStrokes(x)); s = s.filter(i => !rm.has(i)); }
    take(n, s);
  }
  for (const x of extract) if (!ent.includes(x)) take(x, allStrokes(x));
  return out;
}

const CHAR = new Map(); // 字 → {strokes, root}
function charInfo(c) {
  if (!CHAR.has(c)) {
    const t = KVG[c];
    if (!t) CHAR.set(c, null);
    else { const strokes = []; CHAR.set(c, {strokes, root: buildTree(t, strokes, null)}); }
  }
  return CHAR.get(c);
}

function bbox(strokes, ids) {
  let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
  for (const i of ids) {
    const p = strokes[i];
    for (let j = 0; j < p.length; j += 2) {
      if (p[j] < x0) x0 = p[j]; if (p[j] > x1) x1 = p[j];
      if (p[j+1] < y0) y0 = p[j+1]; if (p[j+1] > y1) y1 = p[j+1];
    }
  }
  return [x0, y0, x1, y1];
}

const isHan = c => /\p{Script=Han}/u.test(c);

// パーツの一覧。src に「どの名前の何文字目の、字の中のどこ」を持たせる（名前から弾ける演出のため）
function makeParts() {
  const parts = [];
  NAMES.forEach((name, mi) => {
    [...name].forEach((c, ci) => {
      if (!isHan(c)) return;
      const info = charInfo(c);
      if (!info) { parts.push({e: c, text: c, O: [5, 5, 104, 104], src: {mi, ci, c}}); return; }
      for (const q of decompose(info.root, depth)) {
        parts.push({e: q.e, strokes: q.s.map(i => info.strokes[i]), O: bbox(info.strokes, q.s), src: {mi, ci, c}});
      }
    });
  });
  return parts;
}

// ---------- 配置と物理 ----------
const SW = 3;      // 線幅（109 単位、KanjiVG と同じ）
const GAP = 3;     // パーツ間のすき間（px）

function sizeOf(p) { return [(p.O[2] - p.O[0] + SW) * K, (p.O[3] - p.O[1] + SW) * K]; }

// 全パーツの外枠の面積が画面の FILL になるよう K を決める
const FILL = 0.3;
function fitScale(parts) {
  let a = 0;
  for (const p of parts) a += (p.O[2] - p.O[0] + SW) * (p.O[3] - p.O[1] + SW);
  K = a ? Math.min(3, Math.sqrt(FILL * W * H / a)) : 1;
}

function layoutScatter(parts) {
  fitScale(parts);
  bodies = parts.map(p => {
    const [w, h] = sizeOf(p);
    return {p, w, h, x: w/2 + Math.random() * Math.max(1, W - w), y: h/2 + Math.random() * Math.max(1, H - h), vx: 0, vy: 0};
  });
}

function resizeBodies() { for (const b of bodies) [b.w, b.h] = sizeOf(b.p); }

const PUSH = 0.04, DAMP = 0.86, VMAX = 6, WALL = 0.2;
function step() {
  const n = bodies.length, gb = grab && grab.b;
  for (let i = 0; i < n; i++) {
    const a = bodies[i];
    for (let j = i + 1; j < n; j++) {
      const b = bodies[j];
      const dx = b.x - a.x, dy = b.y - a.y;
      const ox = (a.w + b.w) / 2 + GAP - Math.abs(dx);
      if (ox <= 0) continue;
      const oy = (a.h + b.h) / 2 + GAP - Math.abs(dy);
      if (oy <= 0) continue;
      // めり込みの浅い向きへ、めり込みに比例して押し合う（風船どうしのように、ゆるく）
      let fx = 0, fy = 0;
      if (ox < oy) fx = (dx === 0 ? Math.random() - .5 : Math.sign(dx)) * ox * PUSH;
      else fy = (dy === 0 ? Math.random() - .5 : Math.sign(dy)) * oy * PUSH;
      const wa = a === gb ? 0 : b === gb ? 2 : 1, wb = b === gb ? 0 : a === gb ? 2 : 1;
      a.vx -= fx * wa; a.vy -= fy * wa; b.vx += fx * wb; b.vy += fy * wb;
    }
  }
  for (const b of bodies) {
    if (b === gb) { b.vx = b.vy = 0; continue; }
    // 壁：はみ出した分だけ押し戻す
    const l = b.w/2 - b.x, r = b.x + b.w/2 - W, t = b.h/2 - b.y, bt = b.y + b.h/2 - H;
    if (l > 0) b.vx += l * WALL; if (r > 0) b.vx -= r * WALL;
    if (t > 0) b.vy += t * WALL; if (bt > 0) b.vy -= bt * WALL;
    b.vx *= DAMP; b.vy *= DAMP;
    const v = Math.hypot(b.vx, b.vy);
    if (v > VMAX) { b.vx *= VMAX / v; b.vy *= VMAX / v; }
    b.x += b.vx; b.y += b.vy;
  }
}

// ---------- 描画 ----------
function draw() {
  g.setTransform(DPR, 0, 0, DPR, 0, 0);
  g.fillStyle = '#fff'; g.fillRect(0, 0, W, H);
  g.strokeStyle = g.fillStyle = '#111';
  g.lineCap = g.lineJoin = 'round';
  for (const b of bodies) {
    const p = b.p;
    const ox = b.x - b.w/2 + (SW/2 - p.O[0]) * K, oy = b.y - b.h/2 + (SW/2 - p.O[1]) * K;
    if (p.text) {
      g.font = `${100 * K}px "Hiragino Sans","Noto Sans JP",sans-serif`;
      g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText(p.text, b.x, b.y);
      continue;
    }
    g.lineWidth = SW * K;
    g.beginPath();
    for (const s of p.strokes) {
      g.moveTo(ox + s[0] * K, oy + s[1] * K);
      for (let j = 2; j < s.length; j += 2) g.lineTo(ox + s[j] * K, oy + s[j+1] * K);
    }
    g.stroke();
  }
}

function loop() { step(); draw(); requestAnimationFrame(loop); }

function resize() {
  const r = cv.getBoundingClientRect();
  const nw = Math.max(1, r.width), nh = Math.max(1, r.height);
  if (W && H) for (const b of bodies) { b.x *= nw / W; b.y *= nh / H; }
  W = nw; H = nh; DPR = window.devicePixelRatio || 1;
  cv.width = Math.round(W * DPR); cv.height = Math.round(H * DPR);
  if (bodies.length) { fitScale(bodies.map(b => b.p)); resizeBodies(); }
}

// ---------- 掴む・離す ----------
function pos(e) { const r = cv.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; }
cv.addEventListener('pointerdown', e => {
  const [x, y] = pos(e);
  for (let i = bodies.length - 1; i >= 0; i--) {   // 上に描かれているものから
    const b = bodies[i];
    if (Math.abs(x - b.x) <= b.w/2 && Math.abs(y - b.y) <= b.h/2) {
      bodies.splice(i, 1); bodies.push(b);           // 掴んだものを一番上に
      grab = {b, dx: b.x - x, dy: b.y - y, id: e.pointerId};
      cv.setPointerCapture(e.pointerId);
      break;
    }
  }
});
cv.addEventListener('pointermove', e => {
  if (!grab || e.pointerId !== grab.id) return;
  const [x, y] = pos(e);
  grab.b.x = Math.min(W, Math.max(0, x + grab.dx));
  grab.b.y = Math.min(H, Math.max(0, y + grab.dy));
});
const drop = e => { if (grab && e.pointerId === grab.id) grab = null; };
cv.addEventListener('pointerup', drop);
cv.addEventListener('pointercancel', drop);

// ---------- UI ----------
function rebuild() {
  grab = null;
  layoutScatter(makeParts());
  const nk = NAMES.reduce((s, n) => s + [...n].filter(isHan).length, 0);
  $('status').textContent = `${NAMES.length} names · ${nk} kanji → ${bodies.length} parts`;
}
function setDepth(d) {
  depth = d;
  $('d1').classList.toggle('on', d === 1); $('dall').classList.toggle('on', d !== 1);
  rebuild();
}
$('d1').onclick = () => setDepth(1);
$('dall').onclick = () => setDepth(Infinity);
$('scatter').onclick = rebuild;
$('namesbtn').onclick = () => { $('names').classList.toggle('open'); $('namesbtn').classList.toggle('on'); resize(); };
$('apply').onclick = () => {
  const t = $('namestext').value;
  localStorage.setItem(LS_KEY, t);
  NAMES = splitNames(t); rebuild();
};
const splitNames = t => t.split(/\r?\n/).map(s => s.trim()).filter(Boolean);
window.addEventListener('resize', resize);

(async function init() {
  // 名前：ブラウザに保存したもの → 同じフォルダの names.txt（任意） → 見本
  let text = localStorage.getItem(LS_KEY);
  if (text == null) {
    try { const r = await fetch('names.txt'); if (r.ok) text = await r.text(); } catch (e) {}
  }
  if (text == null) text = SAMPLE;
  $('namestext').value = text;
  NAMES = splitNames(text);
  KVG = await (await fetch('kanji.json')).json();
  resize();
  rebuild();
  requestAnimationFrame(loop);
})();
