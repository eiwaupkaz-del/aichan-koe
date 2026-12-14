export type Mood = 'idle' | 'thinking' | 'working' | 'talking'
export type Step = { content: string; status: 'pending' | 'in_progress' | 'completed' }
export type View = { mood: Mood; doing: string; said: string; plan: Step[] }
// 入力：rec は録音の様子・draft は入力欄に入れる文・field は入力欄を作り直す番号・note は窓の小さな知らせ
// gate は声で届いたお願い（OK 待ち）の中身。空なら待っていない
export type Listen = { rec: 'off' | 'rec' | 'busy'; draft: string; field: number; note: string; gate: string }
// 会話の長さ：left は自動の要約（クリアの目安）まで残りの割合（0〜100）。分からないときは undefined
export type Room = { left?: number; tokens?: number; limit?: number }
// あとでメモ：Claude Code が書き、済んだら自分で消す
export type Memo = { id: number; text: string; at: string }
// 今週の使用量（プランの7日の枠）：percent は使った割合（0〜100）・resetsAt はリセットの日時（ISO）・at は読んだ時刻（HH:MM）
export type Week = { percent?: number; resetsAt?: string; at?: string }
// 通話の声を聞く係の様子（12/13）：state は off（聞いていない）・wait（聞いている）・talk（口を動かしている）・fail（聞けなかった）
// note は聞けなかったわけ・at は時刻（HH:MM）・heard はこの通話で声が来たか
// direct：Claude のアプリの声をじかに聞いている（0.18.0・愛ちゃんの耳）。false は BlackHole 2ch を聞いている
export type EarView = { state: 'off' | 'wait' | 'talk' | 'fail'; note: string; at: string; heard: boolean; direct: boolean }
// 音の出口（0.18.0）：now はいま使っている出口。OutView の err は、変えられなかったわけ
export type Out = { uid: string; name: string; kind: string; now: boolean }
export type OutView = { list: Out[]; err: string }
// 窓の言葉（0.16.0）：ja 日本語（初め）・en 英語・hi ヒンディー語。/aichan-lang で選ぶ
export type Lang = 'ja' | 'en' | 'hi'
// 圧縮の回数（0.17.0）：n はこの会話が圧縮（自動の要約・/compact）された回数
export type Squeeze = { n: number }
// 通話の残り時間（0.17.0）：start は通話の始まり・last は最後に声の言葉が届いた時刻（どちらもミリ秒・0 は通話なし）・limit は上限（分）・at は描いた時刻
export type CallView = { start: number; last: number; limit: number; at: number }

declare module 'claude-code' {
  interface PluginState {
    'aichan-koe': {
      view: Shaped<View>
      listen: Shaped<Listen>
      room: Shaped<Room>
      memo: Shaped<Memo[]>
      week: Shaped<Week>
      mouth: boolean
      ear: Shaped<EarView>
      outs: Shaped<OutView>
      lang: Shaped<Lang>
      squeeze: Shaped<Squeeze>
      call: Shaped<CallView>
    }
  }
}
