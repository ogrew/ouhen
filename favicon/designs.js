// ouhen favicon 案。rigo / naiji / jigumi と同じ 32 単位の格子（16px で 2 単位 = 1px）。白地に #111 の矩形だけ。
// 案ごとに frames（コマの配列）を持つ。コマ = 矩形 {x,y,w,h} の配列。slot:true は「失った部品」の破線枠。
// ouhen の動きはマス単位（カクカク）なので、preview でもコマは補間せずに切り替える。
// fav は favicon に使うコマ。still があれば、favicon はコマの代わりにそれを使う（動きの途中では端で切れるため）。
// 採用：C3 — Pair（2026-12-15）。ほかの案は比較用に残す。
(function (root) {
const R = (x, y, w, h, slot = false) => ({ x, y, w, h, slot });
// 余白 2 単位の内側に切り抜く（外から入ってくる・外へ抜ける塊のため）
const clip = rs => rs.map(r => { const x0 = Math.max(2, r.x), y0 = Math.max(2, r.y), x1 = Math.min(30, r.x + r.w), y1 = Math.min(30, r.y + r.h);
  return x1 > x0 && y1 > y0 ? { ...r, x: x0, y: y0, w: x1 - x0, h: y1 - y0 } : null; }).filter(Boolean);

// A：上のレーンは右へ、下のレーンは左へ。1 マス = 4 単位ずつ進む
function lanes(t) {
  const top = [0, 8, 16].map(d => R(18 + 4 * t - d, 4, 6, 10)), bot = [0, 8, 16].map(d => R(10 - 4 * t + d, 18, 6, 10));
  return clip([...top, ...bot]);
}
// B：同じレーンで向かい合う。ぶつかった側は先頭を失い（破線）、残りが折り返す
const bounce = [
  clip([R(6, 10, 6, 12), R(-2, 10, 6, 12), R(22, 10, 6, 12), R(30, 10, 6, 12)]),
  clip([R(10, 10, 6, 12), R(2, 10, 6, 12), R(18, 10, 6, 12), R(26, 10, 6, 12)]),
  clip([R(10, 10, 6, 12, true), R(2, 10, 6, 12), R(18, 10, 6, 12), R(26, 10, 6, 12)]),
  clip([R(-2, 10, 6, 12), R(14, 10, 6, 12), R(22, 10, 6, 12)]),
  clip([R(10, 10, 6, 12), R(18, 10, 6, 12), R(26, 10, 6, 12)]),
];
// C 系：繞（└）の L 字を 1 マスずつずらして噛み合わせる。
// L 字はマス (cx,cy) の左上から一辺 L、腕の太さ a。座標は偶数だけ（16px で半端な画素が出ない）。
// 既定はマス 6・一辺 10・腕 4（最初の C と同じ比率）。部品どうしの溝は 2 単位（1px）。
// 3 個の鎖は 22 単位なので、偶数の座標に置くと 4..26（中心から左上へ 1 単位＝16px で半画素ずれる）。
function ell(cx, cy, { s = 6, L = 10, a = 4, o = 4, slot = false } = {}) {
  const x = o + s * cx, y = o + s * cy;
  return [R(x, y, a, L, slot), R(x + a, y + L - a, L - a, a, slot)];
}
const visible = rs => clip(rs).length > 0;
function stair(t, opt) { return clip([[-1, 3], [0, 2], [1, 1], [2, 0], [3, -1]].flatMap(([cx, cy]) => ell(cx - t, cy + t, opt))); }
const STILL3 = [[0, 2], [1, 1], [2, 0]];
// C1：先頭だけ太く、後ろの部品は 1 本の線（字の画のように）
function head(t) {
  const ps = [[-1, 3], [0, 2], [1, 1], [2, 0], [3, -1]].map(([cx, cy]) => [cx - t, cy + t]);
  const hi = ps.findIndex(([cx, cy]) => visible(ell(cx, cy)));
  return clip(ps.flatMap(([cx, cy], i) => i === hi ? ell(cx, cy) : i > hi ? ell(cx, cy, { a: 2 }) : []));
}
// C2：先頭を失う（破線）→ 残りの 2 個が折り返して ↗ へ
const lost = [
  [[1, 1], [2, 0], [3, -1]], [[0, 2], [1, 1], [2, 0]], 'slot', [[2, 0], [3, -1]], [[3, -1], [4, -2]],
].map(f => f === 'slot' ? clip([...ell(0, 2, { slot: true }), ...ell(1, 1), ...ell(2, 0)]) : clip(f.flatMap(([cx, cy]) => ell(cx, cy))));
// C3：2 個だけ、マスを大きく（マス 10・一辺 18・腕 8）。2..30 にちょうど収まる
const P = { s: 10, L: 18, a: 8, o: 2 };
const pair = t => clip([[-1, 2], [0, 1], [1, 0], [2, -1]].flatMap(([cx, cy]) => ell(cx - t, cy + t, P)));

// D：Ruler の目盛り（上と左、4 本ごとに長い目盛り）と、Trail の点を引いて進む 2 個の塊
function gauge(t) {
  const ticks = [];
  for (let i = 0; i < 6; i++) { const p = 6 + 4 * i, L = i % 4 === 0 ? 4 : 2; ticks.push(R(p, 2, 2, L), R(2, p, L, 2)); }
  const x = 4 * t, body = [R(10 + x, 19, 2, 2), R(14 + x, 19, 2, 2), R(18 + x, 13, 4, 14), R(24 + x, 13, 4, 14)];
  return [...ticks, ...clip(body).filter(r => r.x >= 8)];
}

const D = [
  {
    id: 'lanes', name: 'A — Lanes（行き来）',
    desc: '上のレーンは右へ、下のレーンは左へ。偏と旁が逆向きにすれ違う、ouhen の「往」と「返」をそのまま 2 本の流れにした。いちばん素直な案。',
    fav: 0, frames: [0, 1, 2, 3].map(lanes),
  },
  {
    id: 'bounce', name: 'B — Bounce（衝突と折り返し）',
    desc: '同じレーンで向かい合った塊がぶつかる瞬間。左の塊は先頭を失って（破線）折り返し、空いたところへ右の塊が進む。ouhen にしかない出来事を一コマで。',
    fav: 2, frames: bounce,
  },
  {
    id: 'stair', name: 'C — Stair（斜めの噛み合い）',
    desc: '繞（└）の L 字を 1 マスずつずらし、後ろの部品のかどが前の部品の空きマスに入る。斜めの塊の噛み合いという、ouhen の形の発明を図案にした。',
    still: clip(STILL3.flatMap(([cx, cy]) => ell(cx, cy))), frames: [0, 1, 2].map(t => stair(t)),
  },
  {
    id: 'stair-head', name: 'C1 — Head（先頭と画）',
    desc: 'C と同じ噛み合いで、先頭の部品だけ太く、後ろの部品は 1 本の線で描く。繞（└）が字の画として見え、どちらへ進むかも止まった絵で読める。',
    still: clip(STILL3.flatMap(([cx, cy], i) => ell(cx, cy, i ? { a: 2 } : {}))), frames: [0, 1, 2].map(t => head(t - 1)),
  },
  {
    id: 'stair-lost', name: 'C2 — Lost（先頭を失う）',
    desc: 'C の先頭が破線になった一コマ。ぶつかって先頭を失い、残りが折り返す直前。C の形に B の出来事を重ねた。',
    fav: 2, frames: lost,
  },
  {
    id: 'stair-pair', name: 'C3 — Pair（2 個の噛み合い）',
    desc: '部品を 2 個に減らし、マスを大きくした。片方のかどが、もう片方の空きマスに入る関係だけが残る。16px でいちばん太く、遠目に強い。',
    still: clip([[0, 1], [1, 0]].flatMap(([cx, cy]) => ell(cx, cy, P))), frames: [0, 1, 2].map(pair),
  },
  {
    id: 'gauge', name: 'D — Gauge（装置の目盛り）',
    desc: 'Ruler の目盛りの内側を、Trail の点を引いて 2 個の塊が進む。作品そのものより「観測している装置」の側を描く。OVERLAY の語彙だけでできている。',
    fav: 1, frames: [-1, 0, 1].map(gauge),
  },
];

const INK = '#111', PAPER = '#fff';
function svg(d, f, bg = true) {
  const rs = f === undefined ? (d.still || d.frames[d.fav]) : d.frames[f];
  let s = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32" shape-rendering="crispEdges">`;
  if (bg) s += `<rect width="32" height="32" fill="${PAPER}"/>`;
  for (const r of rs) s += r.slot
    ? `<rect x="${r.x + 0.5}" y="${r.y + 0.5}" width="${r.w - 1}" height="${r.h - 1}" fill="none" stroke="${INK}" stroke-width="1" stroke-dasharray="1 1"/>`
    : `<rect x="${r.x}" y="${r.y}" width="${r.w}" height="${r.h}" fill="${INK}"/>`;
  return s + '</svg>\n';
}
const api = { D, svg, INK, PAPER };
if (typeof module !== 'undefined') module.exports = api; else root.OUHEN_FAV = api;
})(this);
