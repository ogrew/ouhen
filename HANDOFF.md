# ouhen 引き継ぎドキュメント

最終更新：2026-12-14
対象：このリポジトリを引き継いで公開・改修する人（Claude Code を含む）

---

## 1. 何をするツールか

漢字の部品を、IDC（Ideographic Description Character）の形どおりの「塊」にして、グリッド上をマス単位で動かし続けるライブ作品。
rigo（部品をほどいて渡す）→ naiji（IDS で無い字を組む）→ jigumi（部品を敷き詰める）に続く四作目。
名前は ouhen（往返：行って返ること）。開発中の仮の名前は「untitled (IDC flow)」で、ファイル名は flow.js だった。

UI は他の 3 作とそろえている（上部バー＋カテゴリ行の Settings、モノクロ、英語のパラメータ名、Mono フォント）。
現状はブラウザで動き続ける作品のみ。静止画・動画の書き出しはまだない。

---

## 2. ファイル構成

```
index.html                 HTML / CSS / 設定 UI
ouhen.js                   すべてのロジック（データ読み込み・塊・衝突・描画・OVERLAY・UI）
parts.json                 部品データ（src/build_parts.py で生成）
mono*.woff2                JetBrains Mono
src/build_parts.py         parts.json の生成（偏・旁・冠・脚を集め、囲み部品は下のスクリプトの判定を使う）
src/build_jigumi_parts.py  jigumi と同じ囲み部品の判定（build_parts.py から呼ばれる）
credits.html               出典・ライセンスの案内（index.html のフッターからリンク）
credits.txt                スクリーンショット・録画を公開するときのクレジット例
THIRD_PARTY_NOTICES.md     出典・第三者ライセンスの詳細（対象ファイル・加工内容・照合した版）
licenses/                  ライセンス原文（CC BY-SA 3.0・OFL 1.1）と取得元（sources.json）
favicon.svg, favicon-32.png, apple-touch-icon.png   アイコン（C3 — Pair：噛み合う 2 個の繞）
favicon/                   アイコンの案（designs.js）と書き出し（node favicon/gen.js）、比較ページ（preview.html）
```

書き出しを追加するときは、他の 3 作と同じく `export-credits.js` で出力の下部中央に `credits: ogrew.github.io/ouhen/credits.html` を入れ、credits.html・THIRD_PARTY_NOTICES.md・README の「出力」に関する記述も合わせて直すこと。

---

## 3. データ：parts.json

キーはカテゴリ。値は部品の配列 `{e, h, O, s}`（囲みは `H`（穴）と `c`（形）も持つ）。座標は KanjiVG の 109 を 10 倍した 0..1090。

| キー | 中身 | 数 | 取り方 |
|---|---|---|---|
| L / R | 偏 / 旁 | 575 / 1767 | 子がちょうど 2 つで位置属性が `left`・`right` の組 |
| T / B | 冠 / 脚 | 605 / 885 | 同じく `top`・`bottom` の組 |
| nyo / tsutsumi / tare | 繞 / 勹・気構え / 垂 | 44 / 20 / 24 | jigumi の囲み部品のうち形 L / 7 / G |
| mon / uke / hako | もんがまえ / うけばこ / はこがまえ | 21 / 4 / 8 | 同じく形 N / U / C |

- 同じ名前の兄弟（part1 / part2）はまとめる。極小の部品（外枠 80×80 未満）は除く。名前ごとに 2 例まで
- 囲み部品の判定（位置属性 tare / kamae / nyo のみ、閉じている辺は線の有無で判定）は jigumi と同じ。経緯は jigumi の HANDOFF を参照
- 繞 には 九・克・免・尤 など、KanjiVG が「にょう」の位置と記録している部品も含まれる

---

## 4. 仕組み（ouhen.js）

### 4.1 種類（`TYPES`）
各種類は `{pool, v(向き), w, h(1 個の大きさ、マス), hole(穴、囲みのみ), diag, walk}`。

- 直進：L（偏、→）R（旁、←）T（冠、↓）B（脚、↑）。1 個は 1×2 または 2×1
- 斜め：nyo（└、↙）tsutsumi（㇆、↗）tare（Γ、↖）。1 個は 2×2 の L 字
- 構え（実験）：mon / uke / hako。4×4（`s=1`）または 2×2（`s=0.5`）。ランダムウォーク

### 4.2 塊（chain）
`{type, part, n, s(倍率), v, hx, hy(先頭の左上), speed, next, entered, dead, stuck, cells, trail}`
- 部品 k の左上 ＝ 先頭 − k × v × s。斜めは 1 マス×s ずつずれ、後ろの部品のかどが前の部品の空きマスに入って噛み合う
- 大きい塊（Big の確率、既定 0.25）は `s=2`：大きさもずらし幅も 2 倍、1 歩は 1 マスのまま
- 出現：キャンバス内のランダムなマスを先頭が通るよう選び、進む向きの逆へ外まで戻した位置から始める
- 構え：ランダムな辺の外からまっすぐ入る → Life 歩ランダムウォーク（Straight の確率で直進を続ける、外には出ない）→ 一番近い辺へまっすぐ抜ける
- 終了：一度でもキャンバスに入った後、全部が外に出たら消えて、同じ種類で生まれ直す
- 動きは塊ごとの速度で、時間が来たら 1 マス。マス単位（カクカク）は必須要件

### 4.3 衝突（`step`、`OWN`）
- `OWN`：キャンバス内の各マスを占有している塊の番号（-1 は空き）。キャンバスの外は判定しない
- 直進・斜め：次の 1 歩がほかの塊にぶつかるなら、先頭の部品を 1 個失い、最後尾を新しい先頭にして向きを反転する。n が 0 になったら消える
- 入口でふさがれた（まだ入っていない）塊は、入らずに消えて生まれ直す
- 構え：空いている向きの中からだけ歩く。動けない状態が 3 歩（`VANISH`）続いたら消える。以前は Settings の Vanish after（既定 8）だったが、3 に固定して UI から外した
- これで全体が固まって止まることはない（以前あった「幽霊（通り抜け）」方式は廃止した）

### 4.4 描画
- Canvas 2D。マスが動いたときと、Impact の × や Last の演出が続いている間と、HUD の時計の更新時だけ描き直す
- 直進の部品：外枠をマス枠（Pad 分内側）へ写す。Fit=stretch は縦横独立、keep は縦横比を保って中央
- 斜めの L 字：jigumi と同じ区分線形の写像。腕の帯は部品全体の自然な倍率までに抑えて、腕のマスの中央に置く
- 構え：部品全体を枠にそのまま写す（門 のように腕が厚い部品を 1 マスの腕に押し込むと潰れたため）
- 線幅は一定。大きい塊だけ 1.4 倍

### 4.5 OVERLAY（仮実装）
`ovLane` `ovTrail` `ovLabels` `ovImpact`（＋`ovLast`）`ovHud` `ovRuler` の独立した関数。**消すときは、関数・index.html のチェックボックス・draw() の呼び出し 1 行の 3 か所**。記録用のフック（`recMove` `recImpact` `recLast` `recEnd`）は、空にすれば残しておける。
- HUD：A（右上、統計と経過時間）／B（左下、直近 4 件の衝突ログ）。A・B は HUD が ON のときだけ
- Impact：衝突したマスに × を 0.7 秒。色は自由に選べる（消えるときは紙の色へ近づく）。Impact が OFF のときは、横の色と Last の UI も隠れる
- Last（Impact の一部）：衝突で塊の最後の 1 個を失って消える瞬間（`step` の `recLast`）に、その部品の位置で演出する。色は Impact の色。ghost と epitaph の 2 案を、Impact 横の Last で選べる（`LAST_FX`。off で Last だけを止められる）。構えが動けずに消えるときは対象外
  - ghost：最後の部品が Impact の色でその場に残り、4 段階で薄れる（1.6 秒）
  - epitaph：消えた部品のマスを破線で囲み、部品名・コードポイント・×0 を残す（4 秒、Labels と同じ書式）
  - 2026-12-15 に shatter（画が飛び散る）・ripple（四角い波紋）を試して外した
- Boxes：部品が占めるマスを灰色の破線で囲む。Grid と同じ灰色だが、線を約 2 倍に太くして見分ける（色まで変えるとうるさいため）
- Trail：直近 14 歩の位置を、点（dot）または点線（line）で
- Ruler：ON のときは周りに余白を取り、四辺に目盛り（4 マスごとに数字）

---

## 5. 既知の課題・未着手のアイデア

- 衝突が多い（既定設定で毎秒 20 件前後）。直交する流れどうしも交差でぶつかるため。「ぶつかるのは同じ軸だけ」などに絞る余地あり
- うけばこ の部品が 凵 しかない
- 書き出し（SVG / PNG / 動画）がない。他の 3 作と同じ WebCodecs の仕組みで追加できる
- Match：偏と旁（冠と脚）がちょうど 2×2 にそろった瞬間を検出して、実在する字かどうかを出す案（naiji の ids.json を使う）
- Debris：失った部品を灰色の残骸として残す案（rigo と同じ発想）

---

## 6. 開発メモ

- 公開：https://ogrew.github.io/ouhen/（GitHub Pages、`main` の `/`。push すると数十秒で反映される）
- ローカル確認：`python3 -m http.server` で配信して開く（`file://` だと fetch が失敗する）
- 動作確認は Playwright（ヘッドレス Chromium）で行ってきた。塊どうしの重なりが 0 であること、動きが止まらないことを、`cellsAt` で全マスを数えて確認する
