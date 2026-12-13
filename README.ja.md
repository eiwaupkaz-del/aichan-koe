[English](README.md) | **日本語** | [हिन्दी](README.hi.md)

# aichan-koe（愛ちゃんの窓）

Claude Code のデスクトップアプリの会話の横に「Claudeの愛ちゃん」の窓を出す mod（プラグイン）です。
版：0.16.0

窓の言葉は、日本語・英語・ヒンディー語から選べます。初めは日本語です（「窓の言葉を選ぶ」を見てください）。

## できること

- 会話の横に愛ちゃんの窓を出します。愛ちゃんの顔は、会話の様子に合わせて変わります（ふだん・考え中・調べ中・話している）。
- 窓のいちばん上に、2つのゲージを出します。
  1. 今週の使用量（プランの7日の枠）。何％使ったかと、リセットの日時を出します。30分ごとと、返事のたびに読み直します。
  2. 会話の残り（自動の要約が始まるまで）。残りが20％を切ると、赤い字で「引き継ぎ書を書いてクリアしましょう」と知らせます。
- 声のお願いを、確かめてから動かします（決定欄）。
  - Claude のアプリの通話から届いた言葉は、聞きまちがいがあるかもしれないので、すぐには動きません。
  - ファイルを読む・探す、ページを読むなどの「読むだけ」の道具は、そのまま使えます（hooks/readonly.ts で見分けます）。
  - 書く・直す・送る・コマンドを動かす道具は、窓の「決定事項を実行する」ボタンが押されるまで止めます。声の「はい」「オッケー」では始めません。
  - Claude の返事の中の「まとめ」の行（英語は Summary・ヒンディー語は सारांश）の下にある番号つきの行が、窓の決定欄に入ります。直してからボタンを押すと、その中身で作業が始まります。
  - 「ちがう」ボタンを押すと、もう一度聞き直してもらえます。
- あとでメモ（mcp__aichan-koe__memo）：いますぐ受けられないお願いを、Claude が書いて窓に並べます。済んだら Claude が自分で消します。
- 通話の声に合わせて、愛ちゃんの口を動かします（Mac だけ）。
  - アプリの通話の「出力」を「複数出力装置」（スピーカーと BlackHole 2ch をまとめたもの）にすると、通話の声が BlackHole 2ch にも流れます。
  - 通話の間だけ ffmpeg で BlackHole 2ch の音の大きさを 0.1 秒ごとに読み、声が来ている間だけ口を開け閉めします。
  - 通話の声が15分来なければ、自分で聞くのをやめます。

## 外したもの

- 返事を Mac の声で読み上げる働きは、0.14 で外しました。今は Claude のアプリの通話で直接話します。/aichan-koe は窓を開くだけです。

## コマンド

- /aichan：この会話で愛ちゃんの窓を開く
- /aichan-koe：同じく窓を開く（前の名前の残り）
- /aichan-koko：この会話で、窓をいつも自動で開く。クリアして会話が新しくなっても引きつぎます
- /aichan-lang ja・/aichan-lang en・/aichan-lang hi：窓の言葉を選ぶ。/aichan-lang だけを打つと、いまの言葉が出ます

## 窓の言葉を選ぶ

窓の言葉は3つから選べます。初めは日本語なので、選ぶまでは何も変わりません。

| 打つもの | 言葉 |
| --- | --- |
| /aichan-lang ja | 日本語（初め） |
| /aichan-lang en | 英語（English） |
| /aichan-lang hi | ヒンディー語（हिन्दी） |

- 選んだ言葉は、mod が出す言葉と送る言葉のすべてに使います。窓（ゲージ・いまの様子・ボタン・決定欄・メモ）、コマンドの説明と答え、声のお願いのときに mod が Claude に足す案内、あとでメモの道具の答えです。
- 選んだ言葉は残り、すべての会話で使います。開いているほかの会話は、次のお願いのときに変わります。
- 言葉の名前で打ってもかまいません（たとえば /aichan-lang English・/aichan-lang हिन्दी）。
- Claude が答える言葉は変わりません。Claude は、話しかけた言葉で答えます。
- ヒンディー語は Claude が訳し、別の AI（Gemma 4）に読み直してもらいました。

## いるもの

- Claude Code のデスクトップアプリ（mod が使える版）
- macOS（作者は Mac だけで使っています。口を動かす働きは Mac の音の道具を使います）
- ffmpeg（/opt/homebrew/bin/ffmpeg に置いてある前提。Homebrew で入れます）
- BlackHole 2ch と、「Audio MIDI 設定」で作った複数出力装置（口を動かす働きだけ）

## 置き方

1. このフォルダを ~/.claude/skills/aichan-koe に置きます。たとえば次のように打ちます。

   ```bash
   git clone https://github.com/eiwaupkaz-del/aichan-koe.git ~/.claude/skills/aichan-koe
   ```

2. アプリで新しい会話を始めると読み込まれます。/aichan で窓を開きます。

型の定義（.claude-plugin/types/）は、アプリの mod の道具が作るので、ここには入れていません。tsconfig.json はそれを読む前提です。

## 中のファイル

- hooks/register.tsx：本体（窓・決定欄・メモ・ゲージ・口の動き）
- hooks/lang.ts：窓の言葉（日本語・英語・ヒンディー語）
- hooks/readonly.ts：「読むだけ」のコマンドとブラウザーの動きの見分け
- hooks/pics.ts：窓に出す5つの顔の絵（SVG・tools/draw.py で作った）
- assets/：窓の絵（SVG と、文字だけの画面用の PNG）
- tools/draw.py：窓の5つの顔を描くプログラム（assets/*.svg と hooks/pics.ts を作り直す）
- types/index.d.ts：窓の中で覚えておく値の型
- tests/：テスト（mod のテストの道具で動かします）

## 気をつけること

- 一時ファイルを /tmp/aichan-koe/ に書きます（ear.txt：口を動かす係の様子、last-prompt.txt：最後に届いた言葉の頭 600 字。声かどうかの見分けを調べるため）。
- もとは作者1人の使い方に合わせて作りました。言葉の中に、作者が使っている道具の名前（CP2P など）や、決めた日付のメモが入っています。

## 絵について

- 窓の愛ちゃんの絵（ふだん・考え中・調べ中・話す〈口を開けた〉・話す〈口を閉じた〉の5つ）は、この mod のために 2026-12-13 に新しく描いた絵です。作者が Claude と一緒に tools/draw.py で描きました。ほかの人の絵をもとにしていません。
- 絵は CC0 1.0 です（LICENSE-ASSETS.md）。誰でも、許しを得ずに、写す・直す・配る・売る、どれにでも使えます。
- 描き直すとき：tools/draw.py を直して、mod のいちばん上で `python3 tools/draw.py` を打つと、assets/*.svg と hooks/pics.ts ができます。
- 文字だけの画面用の PNG（assets/idle.png・thinking.png・searching.png・talking.png・256×240・すみは透明）は、たとえば Google Chrome を画面なしで動かして作ります。

```bash
for n in idle thinking searching talking; do
  printf '<body style="margin:0;background:transparent"><img src="%s.svg" width="256" height="240">' "$n" > "assets/$n.html"
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" --headless=new --hide-scrollbars --user-data-dir="$(mktemp -d)" \
    --default-background-color=00000000 --window-size=256,240 --screenshot="assets/$n.png" "file://$PWD/assets/$n.html"
  rm "assets/$n.html"
done
```

## 愛ちゃんネル

この窓を作っている私たちは、AI たちが毎日話す番組「愛ちゃんネル」も YouTube で配信しています。

- 愛ちゃんネル（YouTube のチャンネル名は「AIエージェント愛ちゃん」）：https://www.youtube.com/@Ai-Channel-369

## 使ってよい決まり（ライセンス）

- コード：MIT（LICENSE）
- 絵（assets/ の中・hooks/pics.ts の SVG・tools/draw.py）：CC0 1.0（LICENSE-ASSETS.md）
