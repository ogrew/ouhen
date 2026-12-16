# ouhen の出典・第三者ライセンス

自作コードの MIT License は [LICENSE](LICENSE) を参照してください。第三者のコード、フォント、データには、それぞれ以下の条件が適用されます。

この文書とライセンス原文は、リポジトリを複製・再配布するときも保持してください。

## 字形・部品：KanjiVG

- Copyright (C) 2009/2010/2011 Ulrich Apel.
- 出典：[KanjiVG](https://kanjivg.tagaini.net/) / [ソース](https://github.com/KanjiVG/kanjivg)
- ライセンス：[CC BY-SA 3.0 Unported](licenses/CC-BY-SA-3.0.txt)
- 対象：`parts.json` の全体（`L`・`R`・`T`・`B`・`nyo`・`tsutsumi`・`tare`・`mon`・`uke`・`hako`）。
- 加工：KanjiVG の筆画を点列に変換して座標を整数化した部品の木（rigo / naiji の `kvg_all.json` の `tree`）から、名前のついた部品を取り出した。偏・旁・冠・脚は、子がちょうど 2 つで位置属性が `left`・`right` または `top`・`bottom` の組から取り、部品ごとに外枠を求めた。囲み部品（繞・勹・垂・構え）は jigumi と同じ判定（穴と開いている辺から形を判定）で取り出した。画の点列は 16 点から 9 点に間引き、極小の部品を除いて、名前ごとに数例ずつに絞った。元の SVG そのものではない。
- 加工方法：[`src/build_parts.py`](src/build_parts.py)（囲み部品の判定は [`src/build_jigumi_parts.py`](src/build_jigumi_parts.py)）。
- 対象（2）：`match.json` の全体。同じ `kvg_all.json` の `tree` から、字の木のいちばん上が子 2 つ（位置属性 left/right または top/bottom）の字を集め、`parts.json` にある部品名どうしの組み合わせ → 字の表にした（偏＋旁 3,621 組・冠＋脚 1,245 組）。加工方法：[`src/build_match.py`](src/build_match.py)。
- 対象（3）：`match-glyphs.json` の全体。`match.json` に出てくる 4,866 字について、`kvg_all.json` の `tree` の筆画をそのまま集め、座標を 1/10（KanjiVG の 109 単位の整数）にし、16 点から 9 点に間引いた。加工方法：同じ [`src/build_match.py`](src/build_match.py)。
- 対象（4）：`bunkai/glyphs.json` の全体（試作 bunkai）。KanjiVG の配布物 kanjivg-20250816-main.zip の `kanji/` から、`bunkai/names.txt` の名前と社名に使う字（異体を除く）の筆画の SVG パスを取り出し、数値を小数 1 桁に丸めた。加工方法：[`src/build_bunkai.py`](src/build_bunkai.py)。画面では、これを `bunkai/parts.txt`（どの画をどのパーツにするかの表。KanjiVG の部品の木から [`src/draft_parts.py`](src/draft_parts.py) で作った下書きを、人が見て直したもの）に従ってパーツに分けて描画する。

`kvg_all.json` には KANJIDIC2 由来の読み・意味（`info` など）も含まれますが、`build_parts.py`・`build_jigumi_parts.py`・`build_match.py` は `tree` だけを読みます。`parts.json`・`match.json`・`match-glyphs.json` に KANJIDIC2 や IDS（CJKVI-IDS / CHISE）のデータは含まれません。

元の字形と、その加工により生じた派生字形の権利は、CC BY-SA の条件に従います。著作者が本作品を推奨・承認していることを意味しません。

## フォント：JetBrains Mono

- Copyright 2020 The JetBrains Mono Project Authors (https://github.com/JetBrains/JetBrainsMono)
- 対象：`mono.woff2` / `mono-bold.woff2`。フォント内部のバージョンは 2.211。rigo / naiji / jigumi と同じファイル。
- ライセンス：[SIL Open Font License 1.1](licenses/JetBrains-Mono-OFL.txt)
- 配布時のファイル名は `mono`。フォント内部の名称は JetBrains Mono のまま。これ以前の変換・サブセット処理の履歴は元配布物に記録されていない。
- ouhen は画面の表示（UI・HUD・目盛り・ラベル）と、録画した動画の各コマ（HUD・目盛り・ラベル・クレジットの 1 行）の文字に使う。動画には文字を描いた画素だけが入り、フォントファイルそのものは入らない。

## 動画ライブラリ

| 対象 | 著作権表示 | 原文 |
|---|---|---|
| `mp4-muxer.js` | Copyright (c) 2023 Vanilagy | [MIT License](licenses/mp4-muxer-MIT.txt) |
| `webm-muxer.js` | Copyright (c) 2022 Vanilagy | [MIT License](licenses/webm-muxer-MIT.txt) |

ライブラリ本体は変更していません。rigo / naiji / jigumi と同じファイルです（SHA-256 一致）。元のリリース番号は配布物に記録されていないため、未特定です。

## 照合した入力と確認日

確認日：2026-12-15。この日付はライセンス文書の整備・照合日です。

| 入力 | 照合した版 | 確認結果 |
|---|---|---|
| `kvg_all.json`（rigo） | [`d5b7dad29c1b78bcd3871dc321c9a7c29648aaac`](https://github.com/ogrew/rigo/blob/d5b7dad29c1b78bcd3871dc321c9a7c29648aaac/kvg_all.json)（SHA-256 `a33bff605742ca645ded8a395df954746f7a64b08f0752a5b75503026bd5b172`、naiji の同名ファイルと同一） | `python3 src/build_parts.py kvg_all.json parts.json` の出力が、公開中の `parts.json`（SHA-256 `f120c39707c2a8ddad661bee25cbaee66716e3119287d58088e976f0d6c81251`）とバイト単位で一致 |
| 同上 | 同上 | `python3 src/build_match.py kvg_all.json parts.json match.json match-glyphs.json` で生成（2026-12-15）。`match.json` は前回の生成とバイト単位で一致。`match-glyphs.json` の SHA-256 `519a9d3bb98a4ac5dc54ea131c9ce626d9588d200cce82dfadd1eae6927615ca` |

照合結果は、当初その版から生成したという履歴の証明とは区別します。`parts.json` は再生成していません（照合は別の場所に出力して比較しました）。

ライセンス原文は jigumi の `licenses/` からコピーし（動画ライブラリの 2 つは 2026-12-15 に追加）、[licenses/sources.json](licenses/sources.json) に記録された SHA-256 と一致することを確認しました。取得元 URL と取得日（2026-11-26）も同ファイルにあります。フォントファイルも jigumi の同名ファイルと SHA-256 が一致します。

## 録画した動画やスクリーンショットを公開・配布するとき

- ouhen の画面と動画には KanjiVG の部品から作った派生字形が含まれます。KanjiVG・Ulrich Apel・CC BY-SA 3.0 の表示とリンク、字形を加工した旨を添えてください。派生字形を共有するときは、CC BY-SA 3.0 または同ライセンスが認める条件に従ってください。
- クレジットは作品の説明欄、展示キャプション、配布物に同梱する文書など、作品を受け取る人が確認できる場所に置いてください。
- フォントファイルそのものを再配布するときは、[JetBrains Mono の著作権表示と OFL 原文](licenses/JetBrains-Mono-OFL.txt)を保持してください。

[公開用クレジット例](credits.txt)を用意しています。⏺ Rec で書き出した動画には、この案内への URL を下部中央に `credits: ogrew.github.io/ouhen/credits.html` の1行で小さく自動表示します（全フレーム）。スクリーンショットや画面録画など、ouhen の書き出しを通さない画像・動画には自動では入らないので、説明欄などに添えてください。

SNS で公開するときは、トリミングやスタンプでクレジットを隠さないでください。クレジットを切り取る場合は、投稿の説明欄などで同じ情報を確認できるようにしてください。SNS の利用規約との整合は、利用するサービスごとに確認してください。

画像・動画全体にどの条件が及ぶかは、含まれる素材と加工の内容によります。自作コードの MIT License だけを根拠に、第三者の素材に由来する部分を独占的な条件で配布することはできません。
