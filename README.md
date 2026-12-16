# ouhen — 往返

往返（おうへん）：行って、返ること。

漢字の部品を、IDC（漢字構成記述文字）の形どおりの塊にして、グリッドの上をマス単位で行き来させる。
塊は交わり、ぶつかるたびに先頭を失って折り返し、削れきると消え、また外から生まれる。

kanji components, grouped by the shape of their ideographic description character, march across a grid one cell at a time.
when they collide they lose their front piece and turn back; worn down to nothing, they vanish and are born again from outside.

**https://ogrew.github.io/ouhen/**

## 流れるもの

| 種類 | 形 | 動き |
|---|---|---|
| 偏 ／ 旁（⿰） | 1×2 マスを横に N 個連ねる | 偏は左から右へ、旁は右から左へ |
| 冠 ／ 脚（⿱） | 2×1 マスを縦に N 個連ねる | 冠は上から下へ、脚は下から上へ |
| 繞（⿺）／ 勹・気構え（⿹）／ 垂（⿸） | 2×2 の L 字を 1 マスずつずらして噛み合わせる | 繞は左下へ、勹は右上へ、垂は左上へ |
| もんがまえ（⿵）／ うけばこ（⿶）／ はこがまえ（⿷） | 4×4 または 2×2 を 1 個 | ランダムウォーク（実験） |

- N は 3〜12 のランダム。速度は塊ごとにランダム。動きはマス単位
- 一定の確率で、縦横 2 倍の大きな塊が出る
- ぶつかると先頭の部品を 1 個失って折り返す。削れきると消える。構えは動けない状態が続くと消える

## 使い方

- **❚❚ Pause / ▶ Play**（Space）・**⚄ Reset**・**⏺ Rec**（R）
- **MODE**：collide（既定。ぶつかると先頭の部品を失って折り返し、削れきると消える。構えは動けない状態が 3 歩続いたら消える）／pass（ぶつからない。塊どうしは同じマスに重ねて描かれ、進む向きへ枠の外まで抜ける）
- **MATCH**：Match（偏→ と ←旁、冠↓ と ↑脚 が正面から出会い、その組み合わせが実在する字なら、ぶつかる代わりに字になる。2×2 のマスに完成した字が現れ、両方が先頭の部品を 1 個ずつ差し出す。pass では並んだ瞬間に字になってすれ違う）、Affinity（生まれる塊を、画面にいる相手の正面に、字になる部品で出す確率。部品の Pool は絞らない）。生まれた字は画面の下に並ぶ
- **GRID**：Grid（12〜56）、Per side（偏・旁・冠・脚の各数）、Diagonal（繞・勹・垂の各数）、Seed
- **CHAIN**：Length、Speed、Big（大きい塊の確率）
- **KAMAE**（実験）：Count、Size（4×4 / 2×2 / mix）、Life、Straight
- **GLYPH**：Style、Stroke、Pad、Fit、Ink、Paper
- **OVERLAY**：Grid、Boxes、HUD（A：統計 / B：衝突ログ）、Impact（× の色と、塊の最後の 1 個が消えるときの演出 Last を選べる。OFF にするとどちらも出ない）、Trail、Lane、Ruler、Labels
- **SOUND**：Sound、Volume。ぶつかって削れる音（上・左の列ほど高い。大きい塊と最後の 1 個は低い）と、字になる音（字ごとに決まった和音のアルペジオ）。録画にも入る（AAC / Opus）
- **REC**：Size（720〜2160 の正方形）、Max（自動で止める秒数、上限 120 秒）、Edges（fade：0.5 秒で紙の色から現れて消える／cut）

**録画**：⏺ Rec を押したところから ■ までを、画面で見ていたのと同じ動きのまま、30fps の動画（MP4 / H.264、非対応なら WebM / VP9）に書き出す。動きは 1/30 秒の固定のコマで進むので、⏺ の瞬間の状態からもう一度動かし直すと同じ映像になる。録画中に切り替えた見た目の設定（Overlay・Glyph など）も反映される。動きに関わる設定（Grid・Seed など）を変えると、そこで録画を止めて書き出す

## ファイル

| file | |
|---|---|
| `index.html` / `ouhen.js` | 本体（Canvas 2D） |
| `parts.json` | 部品データ（`src/build_parts.py` で生成） |
| `match.json` | Match の表：偏＋旁 3,621 組・冠＋脚 1,245 組 → 実在する字（`src/build_match.py` で生成） |
| `match-glyphs.json` | Match でできる 4,866 字そのものの画。字になったマスに完成した字を描くため（同じスクリプトで生成、起動のあとで読み込む） |
| `favicon.svg`, `favicon-32.png`, `apple-touch-icon.png` | アイコン。`favicon/` の案から `node favicon/gen.js` で書き出す（`favicon/preview.html` で案と動きを見比べられる） |
| `mono.woff2`, `mono-bold.woff2` | JetBrains Mono (OFL 1.1) |
| `mp4-muxer.js`, `webm-muxer.js` | [mp4-muxer](https://github.com/Vanilagy/mp4-muxer), [webm-muxer](https://github.com/Vanilagy/webm-muxer) (MIT) |
| `src/build_parts.py`, `src/build_jigumi_parts.py`, `src/build_match.py` | 部品データ・Match の表の生成スクリプト |
| `credits.html`, `credits.txt`, `THIRD_PARTY_NOTICES.md`, `licenses/` | 出典・ライセンスの案内と原文 |

ビルド工程はない。静的ファイルをそのまま置けば動く。

## bunkai（試作）

`bunkai/`：名前の漢字を、KanjiVG の部品の木（IDC の構成）どおりに部品へほどき、キャンバスに転がす試作。部品は回転した向きで置かれ、本体より一回り大きい柔らかい円どうしで押し合って画面全体へ一様に広がる（線どうしは重ならず、接触すると回る）。ドラッグで掴んで動かせる。

- Depth：1 段（仁 → 亻＋二）／最後まで（それ以上分けられない部品まで）。KanjiVG で名前のない部品も、位置が記録されていて 2 画以上あれば部品として分ける（羽 → 习＋习、門・竹 も左右に分かれる）
- 部品は元の字の中での形・大きさのまま描く。分けられない漢字は 1 部品。かな・ローマ字などは分解せず、KanjiVG の筆画で 1 文字ずつそのまま 1 パーツにする（漢字の部品と同じ線。Yoko Kosins のように日本語表記のない人はローマ字のまま）
- 名前の初期値は `bunkai/names.txt`（PARTY 公式サイトのメンバー一覧の日本語名と個人ページの URL、72 人。1 行に「名前 URL」）。Names で編集でき、編集した名前はブラウザに保存される
- 中央に社名「株式会社パーティー」を固定で置く（分解しない・動かない・回らない）。KanjiVG の筆画で、線の太さ（px）はパーツと同じ。部品はそのまわりの四角に入らない
- 部品を動かさずにクリックすると、その部品の元の字を名前に持つ人の個人ページ（prty.jp/members/…）を新しいタブで開く。ドラッグしたときは開かない
- 部品にマウスを乗せると、同じ人の名前から来た部品が少し太くなり、ほかの部品は薄くなる（掴んでいる間も同じ）。切り替わりはマウスの位置から波のように広がり、近い部品から順にじわっと変わる
- 画面全体が流れるプールのように、枠の中をゆっくり一周し続ける（端ほど速く最大約 8 px/秒、中央はほぼ止まる。部品は流れの渦に合わせてゆっくり回る）
- `bunkai/kanji.json`：KanjiVG 全字の部品の木と筆画（`python src/build_bunkai.py <KanjiVG の kanji/> bunkai/kanji.json` で生成）

## データと謝辞

- 字形・部品の木：[KanjiVG](https://kanjivg.tagaini.net/) © Ulrich Apel — [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/)
- フォント：[JetBrains Mono](https://www.jetbrains.com/lp/mono/) — SIL OFL 1.1

## ライセンス

自作コードは MIT License。外部ライブラリ・フォント・データには、それぞれの配布条件が適用されます。

[出典・第三者ライセンス](THIRD_PARTY_NOTICES.md)に、対象ファイル、著作権表示、加工内容、元データを記載しています。原文は `licenses/` に同梱しています。`parts.json`・`match.json`・`match-glyphs.json` は KanjiVG の派生物なので CC BY-SA 3.0 です。

⏺ Rec で書き出した動画には、全フレームの下部中央に `credits: ogrew.github.io/ouhen/credits.html` の1行を小さく自動表示します。

動画やスクリーンショットを公開するときの表示例は [credits.txt](credits.txt)、画面から読める案内は [出典・ライセンス](https://ogrew.github.io/ouhen/credits.html)を参照してください。

## 関連

- [rigo](https://ogrew.github.io/rigo/) — 漢字を部品にほどき、部品を別の字へ渡す装置
- [naiji](https://ogrew.github.io/naiji/) — IDS の骨格に字を入れ子にして、無い字を組み立てる装置
- [jigumi](https://ogrew.github.io/jigumi/) — 漢字の部品をブロックとして敷き詰める装置
