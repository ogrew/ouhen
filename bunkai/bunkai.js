// bunkai — 名前の漢字を IDC の構成どおり部品にほどき、キャンバスに転がす。
// データ：kanji.json（src/build_bunkai.py、KanjiVG の部品の木と筆画）。座標は 109×109。
'use strict';

const SAMPLE = '往返\n漢字分解';
const LS_KEY = 'bunkai.names.v2';   // 名前＋URL の形になったので、以前に保存した名前（URL なし）は読まない

const cv = document.getElementById('stage');
const g = cv.getContext('2d');
const $ = id => document.getElementById(id);

let KVG = null;          // {字: 木}
let NAMES = [];          // [{name: '伊藤 直樹', url: 'https://prty.jp/members/naoki_ito'}, ...]
let depth = Infinity;    // 1 または Infinity
let bodies = [];         // キャンバス上のパーツ
let W = 0, H = 0, DPR = 1;
let K = 1;               // 109 単位 → px
let grab = null;         // {b, dx, dy}
// ホバー：同じ人の名前から来たパーツを少し太く、ほかを薄くする。
// 切り替えはマウスの位置から波のように広がり（WAVE_SPEED px/秒）、波が届いたパーツから順に HL_EASE でじわっと変わる
let hoverMi = -1, lastPtr = [0, 0];
let WAVE = {mi: -1, x: 0, y: 0, t0: 0};
const HL_WIDTH = 1.6, HL_DIM = 0.72, HL_EASE = 0.05, WAVE_SPEED = 700;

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
// 節：{e, p(分割の鍵), pos(位置), groups, loose(筆画), parent}
function buildTree(arr, strokes, parent) {
  const n = {e: arr[0], p: arr[1] ? arr[0] + '|' + (arr[1].split('.')[1] || '') : '', pos: arr[2], groups: [], loose: [], parent};
  for (let i = 3; i < arr.length; i++) {
    const k = arr[i];
    if (typeof k === 'string') { strokes.push(parsePath(k)); n.loose.push(strokes.length - 1); }
    else n.groups.push(buildTree(k, strokes, n));
  }
  return n;
}
const allStrokes = n => n.loose.concat(...n.groups.map(allStrokes));
// 部品として数えるまとまり：名前があるもの。名前がなくても、位置が記録されていて 2 画以上あるもの（羽 の 习 など）。
// 1 画だけのまとまり（二 の上下など）は部品にしない
const countStrokes = n => n.loose.length + n.groups.reduce((s, c) => s + countStrokes(c), 0);
const isComp = c => !!c.e || (!!c.pos && countStrokes(c) >= 2);
const hasNamed = n => n.groups.some(c => isComp(c) || hasNamed(c));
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
  // 抜き出すものの中にさらに抜き出すもの（重 の 千 の中の 十）があれば、外側だけを抜き出す（画が二重にならないように）
  for (const x of [...extract]) for (const y of extract) if (y !== x && isDesc(x, y)) { extract.delete(x); break; }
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

// KanjiVG に無い文字の予備：フォントの字をオフスクリーンに描き、インクのある範囲（外枠）と、接触に使う点を取る（109 単位）
const TEXT_FONT = '300 96px "Hiragino Sans","Noto Sans JP","Helvetica Neue",Arial,sans-serif';
const TEXT = new Map();
function textGlyph(c) {
  if (TEXT.has(c)) return TEXT.get(c);
  const S = 2, N = 109 * S, oc = document.createElement('canvas');
  oc.width = oc.height = N;
  const x = oc.getContext('2d', {willReadFrequently: true});
  x.scale(S, S); x.font = TEXT_FONT; x.textAlign = 'center'; x.textBaseline = 'alphabetic';
  x.fillStyle = '#000'; x.fillText(c, 54.5, 88);
  const a = x.getImageData(0, 0, N, N).data;
  let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
  const pts = [], step = 2 * S;                 // 2 単位ごとに、インクのある画素を接触の点にする
  for (let py = 0; py < N; py++) for (let px = 0; px < N; px++) {
    if (a[(py * N + px) * 4 + 3] < 128) continue;
    const ux = px / S, uy = py / S;
    if (ux < x0) x0 = ux; if (ux > x1) x1 = ux; if (uy < y0) y0 = uy; if (uy > y1) y1 = uy;
    if (px % step === 0 && py % step === 0) pts.push(ux, uy);
  }
  const r = x0 > x1 ? null : {O: [x0, y0, x1, y1], pts};
  TEXT.set(c, r);
  return r;
}

// パーツの一覧。src に「どの名前の何文字目の、字の中のどこ」を持たせる（名前から弾ける演出のため）
function makeParts() {
  const parts = [];
  NAMES.forEach(({name}, mi) => {
    [...name].forEach((c, ci) => {
      if (/\s/.test(c)) return;
      const info = charInfo(c);
      if (info && !isHan(c)) {
        // かな・ローマ字：分解せず、KanjiVG の筆画で 1 文字をそのまま 1 パーツにする（漢字の部品と同じ線）
        const ids = info.strokes.map((_, i) => i);
        parts.push({e: c, strokes: info.strokes, O: bbox(info.strokes, ids), src: {mi, ci, c}});
        return;
      }
      if (!info) {
        // KanjiVG に無い文字だけ、予備としてフォントで描く
        const t = textGlyph(c);
        if (t) parts.push({e: c, text: c, O: t.O, tpts: t.pts, src: {mi, ci, c}});
        return;
      }
      for (const q of decompose(info.root, depth)) {
        parts.push({e: q.e, strokes: q.s.map(i => info.strokes[i]), O: bbox(info.strokes, q.s), src: {mi, ci, c}});
      }
    });
  });
  return parts;
}

// ---------- 配置と物理 ----------
// 各パーツは回転する剛体。2 種類の力で動く：
//  1. 柔らかい円（cushion）：本体より一回り大きい円どうしが押し合う。円の面積の合計を画面より少し大きくとるので、
//     押し合ううちに詰まりきり、画面全体へほぼ一様に広がる（何もないところが残らない）
//  2. 線の接触：筆画の上に取った点どうしがすき間 GAP より近づくと押し返す。接点で押すので回転も生じる
const SW = 3;          // 線幅（109 単位、KanjiVG と同じ）
const GAP = 2;         // 線どうしのすき間（px）
const INK = 0.36;      // パーツの外枠の面積の合計 ÷ 画面の面積（大きいほど字が大きい）
const CUSHION = 0.92;  // 柔らかい円の面積の合計 ÷ 画面の面積（1 を超えると詰まりきって窮屈になる）
const SPACING = 3;     // 接触の点の間隔（109 単位）

// 筆画を一定の間隔の点にする（109 単位、部品の外枠の中心が原点）
function samplePoints(p) {
  const cx = (p.O[0] + p.O[2]) / 2, cy = (p.O[1] + p.O[3]) / 2, out = [];
  if (p.text) {
    for (let i = 0; i < p.tpts.length; i += 2) out.push(p.tpts[i] - cx, p.tpts[i+1] - cy);
    return out;
  }
  for (const s of p.strokes) {
    out.push(s[0] - cx, s[1] - cy);
    let carry = 0;
    for (let j = 2; j < s.length; j += 2) {
      const ax = s[j-2], ay = s[j-1], bx = s[j], by = s[j+1];
      const L = Math.hypot(bx - ax, by - ay);
      let t = SPACING - carry;
      while (t <= L) { out.push(ax + (bx - ax) * t / L - cx, ay + (by - ay) * t / L - cy); t += SPACING; }
      carry = L - (t - SPACING);
    }
    out.push(s[s.length-2] - cx, s[s.length-1] - cy);
  }
  return out;
}

function makeBody(p) {
  const pts = samplePoints(p);
  const bw = p.O[2] - p.O[0] + SW, bh = p.O[3] - p.O[1] + SW;
  let r2 = 0, rmax = 0;
  for (let i = 0; i < pts.length; i += 2) { const q = pts[i]*pts[i] + pts[i+1]*pts[i+1]; r2 += q; if (q > rmax) rmax = q; }
  return {p, pts, area: bw * bh, bw, bh,
          rg2: r2 / (pts.length / 2) + 1, rmax: Math.sqrt(rmax) + SW,  // 慣性用の平均二乗半径・外接円（109 単位）
          x: 0, y: 0, a: 0, vx: 0, vy: 0, va: 0, w: [], D: 0};
}

// K（109 単位 → px）と、柔らかい円の直径 D を、画面とパーツの量から決める
let CUSH = 1;
function fitScale() {
  let a = 0;
  for (const b of bodies) a += b.area;
  if (!a) return;
  // 中央の社名が占める四角の分だけ、パーツが使える面積は減る（四角の大きさも K で変わるので 2 回まわす）
  let free = W * H;
  for (let k = 0; k < 2; k++) {
    K = Math.min(3, Math.sqrt(INK * free / a));
    layoutTitle();
    free = Math.max(W * H * 0.3, W * H - (TR.x1 - TR.x0) * (TR.y1 - TR.y0));
  }
  // Σ π/4 (c·√area·K)² = CUSHION·free
  CUSH = Math.sqrt(CUSHION * free / (Math.PI / 4 * a * K * K));
  for (const b of bodies) b.D = CUSH * Math.sqrt(b.area) * K;
}

// ---------- 中央の社名 ----------
// 分解せず、動かさず、回さない。KanjiVG の筆画で描き、線の太さ（px）はパーツと同じ。字の大きさだけパーツより大きい
const TITLE = '株式会社パーティー';
const TSCALE = 1.7;    // 社名の字の大きさ ÷ パーツの元の字の大きさ
const TADV = 100;      // 字送り（109 単位）
const TPAD = 0.35;     // 社名のまわりの空き（パーツの元の字の大きさに対する比）
let TG = null;         // 社名の筆画（109 単位、社名の中心が原点）
let TK = 1;            // 社名の 109 単位 → px
let TR = {x0: 0, y0: 0, x1: 0, y1: 0};   // パーツが入らない四角（px）
function titleGlyphs() {
  if (TG) return TG;
  TG = [];
  const n = [...TITLE].length;
  [...TITLE].forEach((c, i) => {
    const info = charInfo(c);
    if (!info) return;
    const ox = (i - (n - 1) / 2) * TADV - 54.5, oy = -54.5;
    for (const st of info.strokes) TG.push(st.map((v, j) => v + (j % 2 ? oy : ox)));
  });
  return TG;
}
function layoutTitle() {
  const n = [...TITLE].length;
  TK = Math.min(K * TSCALE, 0.86 * W / (n * TADV), 0.5 * H / 109);
  const hw = n * TADV * TK / 2, hh = 109 * TK / 2, pad = TPAD * 109 * K;
  TR = {x0: W/2 - hw - pad, y0: H/2 - hh - pad, x1: W/2 + hw + pad, y1: H/2 + hh + pad};
}
const inTR = (x, y, m = 0) => x > TR.x0 - m && x < TR.x1 + m && y > TR.y0 - m && y < TR.y1 + m;

function layoutScatter(parts) {
  bodies = parts.map(makeBody);
  fitScale();
  // 画面をパーツの数だけのマスに区切り、1 マスに 1 個ずつ、少しずらして置く。
  // はじめから一様に散っているので、開いた直後に場所を奪い合って震えることがない
  // 中央の社名の四角にかかるマスは使わないので、その分だけマスを多めに切る
  const n = bodies.length, free = W * H - (TR.x1 - TR.x0) * (TR.y1 - TR.y0);
  const m = Math.ceil(n * W * H / Math.max(free, W * H * 0.3));
  const rows = Math.max(1, Math.round(Math.sqrt(m * H / W))), cols = Math.ceil(m / rows);
  const cw = W / cols, ch = H / rows, cells = [];
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    const x = (c + 0.5 + (r % 2 ? 0.25 : -0.25)) * cw, y = (r + 0.5) * ch;
    if (!inTR(x, y)) cells.push([x, y]);
  }
  for (let i = cells.length - 1; i > 0; i--) { const j = Math.random() * (i + 1) | 0; [cells[i], cells[j]] = [cells[j], cells[i]]; }
  bodies.forEach((b, i) => {
    if (i < cells.length) {
      b.x = cells[i][0] + (Math.random() - 0.5) * 0.5 * cw;
      b.y = cells[i][1] + (Math.random() - 0.5) * 0.5 * ch;
    } else { b.x = Math.random() * W; b.y = Math.random() < 0.5 ? Math.random() * TR.y0 : TR.y1 + Math.random() * (H - TR.y1); }
    b.a = Math.random() * Math.PI * 2;
  });
}

const KS = 0.02;     // 柔らかい円の押し合いの強さ
const KC = 0.25;     // 線の接触の強さ
const DAMP = 0.82, ADAMP = 0.7, VMAX = 8, WALL = 0.1;
const FLOW = 0.13;   // 流れるプールのいちばん速いところ（px/コマ。60 コマ/秒で約 8 px/秒）

// 点の世界座標（毎コマ更新）
function updatePoints() {
  for (const b of bodies) {
    const c = Math.cos(b.a) * K, s = Math.sin(b.a) * K, P = b.pts;
    if (b.w.length !== P.length) b.w = new Float32Array(P.length);
    let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
    for (let i = 0; i < P.length; i += 2) {
      const x = b.w[i] = b.x + P[i] * c - P[i+1] * s;
      const y = b.w[i+1] = b.y + P[i] * s + P[i+1] * c;
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
    }
    // 線が画面からはみ出さないよう、位置をそのまま押し戻す
    const e = SW * K / 2 + 1;
    const sx = x0 < e ? e - x0 : x1 > W - e ? Math.max(e - x0, W - e - x1) : 0;
    const sy = y0 < e ? e - y0 : y1 > H - e ? Math.max(e - y0, H - e - y1) : 0;
    if (sx || sy) {
      b.x += sx; b.y += sy;
      for (let i = 0; i < P.length; i += 2) { b.w[i] += sx; b.w[i+1] += sy; }
    }
  }
}

// 力 (fx, fy) を世界座標の点 (px, py) で b に加える
function push(b, fx, fy, px, py, wt) {
  if (!wt) return;
  const m = b.area / 2500;                 // 大きい部品ほど重い
  b.vx += fx * wt / m; b.vy += fy * wt / m;
  const rx = px - b.x, ry = py - b.y;
  b.va += (rx * fy - ry * fx) * wt / (m * b.rg2 * K * K);
}

const gridB = new Map(), gridP = new Map();
function step() {
  const gb = grab && grab.b;
  const wt = (a, b) => a === gb ? 0 : b === gb ? 2 : 1;   // 掴んでいるものは動かず、相手を強く押す
  updatePoints();

  // 1. 柔らかい円
  let cell = 1;
  for (const b of bodies) if (b.D > cell) cell = b.D;
  gridB.clear();
  bodies.forEach((b, i) => {
    const k = ((b.x / cell) | 0) * 65536 + ((b.y / cell) | 0);
    (gridB.get(k) || gridB.set(k, []).get(k)).push(i);
  });
  for (let i = 0; i < bodies.length; i++) {
    const a = bodies[i], gx = (a.x / cell) | 0, gy = (a.y / cell) | 0;
    for (let ox = -1; ox <= 1; ox++) for (let oy = -1; oy <= 1; oy++) {
      const lst = gridB.get((gx + ox) * 65536 + gy + oy);
      if (!lst) continue;
      for (const j of lst) {
        if (j <= i) continue;
        const b = bodies[j], dx = b.x - a.x, dy = b.y - a.y, R = (a.D + b.D) / 2;
        const d2 = dx*dx + dy*dy;
        if (d2 >= R*R) continue;
        const d = Math.sqrt(d2) || 0.01, ux = d2 ? dx / d : Math.random() - .5, uy = d2 ? dy / d : Math.random() - .5;
        const f = KS * (R - d);
        push(a, -ux * f, -uy * f, a.x, a.y, wt(a, b));
        push(b, ux * f, uy * f, b.x, b.y, wt(b, a));
      }
    }
  }

  // 2. 線の接触（点どうし）
  const rp = GAP + SW * K, cs = rp;       // 点の間の最小距離＝線幅＋すき間
  gridP.clear();
  bodies.forEach((b, bi) => {
    for (let i = 0; i < b.w.length; i += 2) {
      const k = ((b.w[i] / cs) | 0) * 65536 + ((b.w[i+1] / cs) | 0);
      (gridP.get(k) || gridP.set(k, []).get(k)).push(bi, i);
    }
  });
  for (const [k, lst] of gridP) {
    const gx = Math.floor(k / 65536), gy = k - gx * 65536;
    for (let ox = 0; ox <= 1; ox++) for (let oy = -1; oy <= 1; oy++) {
      if (ox === 0 && oy < 0) continue;
      const other = (ox === 0 && oy === 0) ? lst : gridP.get((gx + ox) * 65536 + gy + oy);
      if (!other) continue;
      for (let m = 0; m < lst.length; m += 2) {
        const A = bodies[lst[m]], ia = lst[m+1];
        for (let n = (other === lst ? m + 2 : 0); n < other.length; n += 2) {
          if (other[n] === lst[m]) continue;
          const B = bodies[other[n]], ib = other[n+1];
          const dx = B.w[ib] - A.w[ia], dy = B.w[ib+1] - A.w[ia+1], d2 = dx*dx + dy*dy;
          if (d2 >= rp*rp) continue;
          const d = Math.sqrt(d2) || 0.01, f = KC * (rp - d) / d;
          const px = (A.w[ia] + B.w[ib]) / 2, py = (A.w[ia+1] + B.w[ib+1]) / 2;
          push(A, -dx * f, -dy * f, px, py, wt(A, B));
          push(B, dx * f, dy * f, px, py, wt(B, A));
        }
      }
    }
  }

  // 3. 壁：柔らかい円が壁にめり込んだ分と、線が画面からはみ出た分を押し戻す
  for (const b of bodies) {
    if (b === gb) continue;
    const h = b.D / 2;
    if (b.x < h) b.vx += (h - b.x) * KS * 0.5; if (b.x > W - h) b.vx -= (b.x - W + h) * KS * 0.5;
    if (b.y < h) b.vy += (h - b.y) * KS * 0.5; if (b.y > H - h) b.vy -= (b.y - H + h) * KS * 0.5;
    const e = SW * K / 2 + 1;
    for (let i = 0; i < b.w.length; i += 2) {
      const x = b.w[i], y = b.w[i+1];
      if (x < e) push(b, (e - x) * WALL, 0, x, y, 1); else if (x > W - e) push(b, (W - e - x) * WALL, 0, x, y, 1);
      if (y < e) push(b, 0, (e - y) * WALL, x, y, 1); else if (y > H - e) push(b, 0, (H - e - y) * WALL, x, y, 1);
    }
  }

  // 4. 中央の社名：柔らかい円が四角に入り込んだ分と、線が四角に入った分を押し出す
  for (const b of bodies) {
    if (b === gb) continue;
    const h = b.D / 2;
    if (inTR(b.x, b.y, h)) {
      const qx = Math.max(TR.x0, Math.min(TR.x1, b.x)), qy = Math.max(TR.y0, Math.min(TR.y1, b.y));
      let dx = b.x - qx, dy = b.y - qy, d = Math.hypot(dx, dy), depth;
      if (d > 0) { dx /= d; dy /= d; depth = h - d; }
      else {   // 中心が四角の中：いちばん近い辺から出す
        const l = b.x - TR.x0, r = TR.x1 - b.x, t = b.y - TR.y0, bt = TR.y1 - b.y, mn = Math.min(l, r, t, bt);
        [dx, dy] = mn === l ? [-1, 0] : mn === r ? [1, 0] : mn === t ? [0, -1] : [0, 1];
        depth = h + mn;
      }
      b.vx += dx * depth * KS; b.vy += dy * depth * KS;
    }
    for (let i = 0; i < b.w.length; i += 2) {
      const x = b.w[i], y = b.w[i+1];
      if (!inTR(x, y)) continue;
      const l = x - TR.x0, r = TR.x1 - x, t = y - TR.y0, bt = TR.y1 - y, mn = Math.min(l, r, t, bt);
      if (mn === l) push(b, -l * WALL, 0, x, y, 1); else if (mn === r) push(b, r * WALL, 0, x, y, 1);
      else if (mn === t) push(b, 0, -t * WALL, x, y, 1); else push(b, 0, bt * WALL, x, y, 1);
    }
  }

  // 5. 流れるプール：枠の中をゆっくり一周する流れ（流れ関数 ψ = sin(πx/W)·sin(πy/H)）。
  //    壁に向かう成分がないので端に溜まらない。端ほど速く、中央（社名のあたり）はほぼ止まる。
  //    パーツは流れの渦に合わせてゆっくり回る
  const A = FLOW * Math.min(W, H) / Math.PI;
  const wz = A * Math.PI * Math.PI * (1 / (W * W) + 1 / (H * H)) / 2;
  for (const b of bodies) {
    if (b === gb) continue;
    const sx = Math.sin(Math.PI * b.x / W), cx = Math.cos(Math.PI * b.x / W);
    const sy = Math.sin(Math.PI * b.y / H), cy = Math.cos(Math.PI * b.y / H);
    b.vx += A * Math.PI / H * sx * cy * (1 - DAMP);
    b.vy -= A * Math.PI / W * cx * sy * (1 - DAMP);
    b.va -= wz * sx * sy * (1 - ADAMP);
  }

  for (const b of bodies) {
    if (b === gb) { b.vx = b.vy = b.va = 0; continue; }
    b.vx *= DAMP; b.vy *= DAMP; b.va *= ADAMP;
    const v = Math.hypot(b.vx, b.vy);
    if (v > VMAX) { b.vx *= VMAX / v; b.vy *= VMAX / v; }
    if (b.va > 0.1) b.va = 0.1; else if (b.va < -0.1) b.va = -0.1;
    b.x += b.vx; b.y += b.vy; b.a += b.va;
  }
}

// ---------- 描画 ----------
function draw() {
  g.setTransform(DPR, 0, 0, DPR, 0, 0);
  g.fillStyle = '#fff'; g.fillRect(0, 0, W, H);
  g.strokeStyle = g.fillStyle = '#111';
  g.lineCap = g.lineJoin = 'round';
  // 中央の社名（線の太さはパーツと同じ px）
  g.translate(W / 2, H / 2); g.scale(TK, TK);
  g.lineWidth = SW * K / TK;
  g.beginPath();
  for (const s of titleGlyphs()) {
    g.moveTo(s[0], s[1]);
    for (let j = 2; j < s.length; j += 2) g.lineTo(s[j], s[j+1]);
  }
  g.stroke();
  // 強調の波：対象の人が変わったら、そこから新しい波を出す
  const target = grab ? grab.b.p.src.mi : hoverMi;
  const now = performance.now();
  if (target !== WAVE.mi) {
    const [ox, oy] = grab ? [grab.b.x, grab.b.y] : lastPtr;
    WAVE = {mi: target, x: ox, y: oy, t0: now};
  }
  const reach = (now - WAVE.t0) / 1000 * WAVE_SPEED;
  let anyEm = false;
  for (const b of bodies) {
    if (b.tm === undefined) { b.tm = -1; b.em = 0; b.dm = 0; }
    if (b.tm !== WAVE.mi && Math.hypot(b.x - WAVE.x, b.y - WAVE.y) <= reach) b.tm = WAVE.mi;
    const mine = b.tm >= 0 && b.p.src.mi === b.tm;
    b.em += ((mine ? 1 : 0) - b.em) * HL_EASE;
    b.dm += ((b.tm >= 0 && !mine ? 1 : 0) - b.dm) * HL_EASE;
    if (b.em > 0.005) anyEm = true;
  }
  const order = anyEm ? bodies.filter(b => b.em <= 0.005).concat(bodies.filter(b => b.em > 0.005)) : bodies;   // 強調するものを上に
  for (const b of order) {
    const p = b.p;
    g.globalAlpha = 1 - HL_DIM * b.dm;
    g.setTransform(DPR, 0, 0, DPR, 0, 0);
    g.translate(b.x, b.y); g.rotate(b.a); g.scale(K, K);
    const cx = (p.O[0] + p.O[2]) / 2, cy = (p.O[1] + p.O[3]) / 2;
    if (p.text) {
      g.font = TEXT_FONT; g.textAlign = 'center'; g.textBaseline = 'alphabetic';
      g.fillText(p.text, 54.5 - cx, 88 - cy);
      continue;
    }
    g.lineWidth = SW * (1 + (HL_WIDTH - 1) * b.em);
    g.beginPath();
    for (const s of p.strokes) {
      g.moveTo(s[0] - cx, s[1] - cy);
      for (let j = 2; j < s.length; j += 2) g.lineTo(s[j] - cx, s[j+1] - cy);
    }
    g.stroke();
  }
  g.globalAlpha = 1;
  g.setTransform(1, 0, 0, 1, 0, 0);
}

function loop() { step(); draw(); requestAnimationFrame(loop); }

function resize() {
  const r = cv.getBoundingClientRect();
  const nw = Math.max(1, r.width), nh = Math.max(1, r.height);
  if (W && H) for (const b of bodies) { b.x *= nw / W; b.y *= nh / H; }
  W = nw; H = nh; DPR = window.devicePixelRatio || 1;
  cv.width = Math.round(W * DPR); cv.height = Math.round(H * DPR);
  fitScale();
}

// ---------- 掴む・離す ----------
function pos(e) { const r = cv.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; }
// 点が部品の外枠（回転したもの）の中にあるか
function hit(b, x, y) {
  const dx = x - b.x, dy = y - b.y, c = Math.cos(-b.a), s = Math.sin(-b.a);
  const lx = (dx * c - dy * s) / K, ly = (dx * s + dy * c) / K, m = 4 / K;
  return Math.abs(lx) <= b.bw / 2 + m && Math.abs(ly) <= b.bh / 2 + m;
}
cv.addEventListener('pointerdown', e => {
  const [x, y] = pos(e);
  for (let i = bodies.length - 1; i >= 0; i--) {   // 上に描かれているものから
    const b = bodies[i];
    if (hit(b, x, y)) {
      bodies.splice(i, 1); bodies.push(b);           // 掴んだものを一番上に
      grab = {b, dx: b.x - x, dy: b.y - y, id: e.pointerId, sx: x, sy: y, moved: false};
      cv.setPointerCapture(e.pointerId);
      break;
    }
  }
});
function bodyAt(x, y) {
  for (let i = bodies.length - 1; i >= 0; i--) if (hit(bodies[i], x, y)) return bodies[i];
  return null;
}
cv.addEventListener('pointermove', e => {
  lastPtr = pos(e);
  if (!grab && e.pointerType === 'mouse') {
    const b = bodyAt(...lastPtr);
    hoverMi = b && b.p.src ? b.p.src.mi : -1;
  }
  if (!grab || e.pointerId !== grab.id) return;
  const [x, y] = pos(e);
  if (Math.hypot(x - grab.sx, y - grab.sy) > 5) grab.moved = true;
  if (!grab.moved) return;
  grab.b.x = Math.min(W, Math.max(0, x + grab.dx));
  grab.b.y = Math.min(H, Math.max(0, y + grab.dy));
});
// 動かさずに離したら「クリック」：そのパーツの元の字を名前に持つ人のページを開く
function openLink(url) {
  const a = document.createElement('a');
  a.href = url; a.target = '_blank'; a.rel = 'noopener';
  document.body.appendChild(a); a.click(); a.remove();
}
cv.addEventListener('pointerup', e => {
  if (!grab || e.pointerId !== grab.id) return;
  const g0 = grab; grab = null;
  if (!g0.moved) {
    const who = NAMES[g0.b.p.src.mi];
    if (who && who.url) openLink(who.url);
  }
});
cv.addEventListener('pointerleave', () => { hoverMi = -1; });
cv.addEventListener('pointercancel', e => { if (grab && e.pointerId === grab.id) grab = null; });

// ---------- UI ----------
function rebuild() {
  grab = null;
  layoutScatter(makeParts());
  const nk = NAMES.reduce((s, n) => s + [...n.name].filter(c => !/\s/.test(c)).length, 0);
  $('status').textContent = `${NAMES.length} names · ${nk} chars → ${bodies.length} parts`;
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
  try { localStorage.setItem(LS_KEY, t); } catch (e) {}
  NAMES = splitNames(t); rebuild();
};
// 1 行に 1 人：「名前 URL」。URL（http で始まる最後の語）は省略できる
const splitNames = t => t.split(/\r?\n/).map(s => s.trim()).filter(Boolean).map(line => {
  const m = line.match(/^(.*?)\s+(https?:\/\/\S+)$/);
  return m ? {name: m[1].trim(), url: m[2]} : {name: line, url: ''};
});
window.addEventListener('resize', resize);

(async function init() {
  // 名前：ブラウザに保存したもの → 同じフォルダの names.txt（任意） → 見本
  let text = null;
  try { text = localStorage.getItem(LS_KEY); } catch (e) {}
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
