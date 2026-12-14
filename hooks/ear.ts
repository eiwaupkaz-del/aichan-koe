// 愛ちゃんの耳（0.18.0・12/14 決定・目印 aichan-koe-ear-v1）
// ~/.claude/aichan-koe/aichan-ear.app は、音の出口の一覧・出口の切りかえと、Claude のアプリの声をじかに聞く（大きさだけを見る）小さなアプリ。
// ないとき（GitHub からこの mod だけを入れたときなど）は、今までどおり BlackHole 2ch を ffmpeg で聞き、出口を選ぶ欄は出さない。
import type { Out } from '../types'

export const EAR_APP = '.claude/aichan-koe/aichan-ear.app/Contents/MacOS/aichan-ear'

// aichan-ear list（と set のあと）の答えを読む。形がちがう行は捨てる
export function parseOuts(text: string): Out[] {
  let x: unknown
  try {
    x = JSON.parse(text)
  } catch {
    return []
  }
  if (!Array.isArray(x)) return []
  const out: Out[] = []
  for (const r of x as Array<Record<string, unknown> | null>) {
    if (typeof r !== 'object' || r === null) continue
    if (typeof r.uid !== 'string' || r.uid === '' || typeof r.name !== 'string' || r.name === '') continue
    if (out.some(o => o.uid === r.uid)) continue
    out.push({ uid: r.uid, name: r.name.slice(0, 60), kind: typeof r.kind === 'string' ? r.kind : 'other', now: r.now === true })
  }

  return out
}

// 選ぶ欄に出すのは、耳で聞ける出口（スピーカー・イヤホン・画面・AirPlay）だけ。
// BlackHole や Zoom などの中だけの出口と、複数出力装置の組は出さない。ただし、いま使っている出口はどれでも出す
export function pickable(list: readonly Out[]): Out[] {
  return list.filter(o => o.now || (o.kind !== 'virtual' && o.kind !== 'aggregate'))
}

// aichan-ear procs（音を使っているアプリの一覧）から、Claude のアプリが音を出しているか＝通話中かを読む（0.18.1・目印 aichan-koe-ear-v2）。
// 通話の間は、Claude が黙っていても「出している」のまま。形がちがうときは、通話していないとみなす
const CLAUDE_APP = 'com.anthropic.claudefordesktop'
export function isCalling(text: string): boolean {
  let x: unknown
  try {
    x = JSON.parse(text)
  } catch {
    return false
  }
  if (!Array.isArray(x)) return false

  return (x as Array<Record<string, unknown> | null>).some(
    r =>
      typeof r === 'object' &&
      r !== null &&
      r.out === true &&
      typeof r.bundle === 'string' &&
      (r.bundle === CLAUDE_APP || r.bundle.startsWith(`${CLAUDE_APP}.`)),
  )
}
