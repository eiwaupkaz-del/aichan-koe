// 会話の横に Claudeの愛ちゃんの窓を出す。通話の声に合わせて口を動かし、声のお願いは決定欄で確かめてから動く。
// 絵は tools/draw.py で描いた5つの顔（CC0 1.0・LICENSE-ASSETS.md）。
import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register, SessionRateLimit } from 'claude-code'

import type { EarView, Listen, Memo, Mood, Room, Step, View, Week } from '../types'
import { SVG } from './pics'
import { READ_SKILLS, readOnlyBrowser, readOnlyCommand } from './readonly'

type Dollar = EngineInterface

const PANE = 'aichan'
const TITLE = '愛ちゃん'
const WAITING = 'お話を待っています'
const START: View = { mood: 'idle', doing: WAITING, said: '', plan: [] }

// 形を変えたら 'view-2' などに上げる（前の版がしまった値を読まないため）
const view = atom({ plugin: 'aichan-koe', key: 'view' } as const, START, { shape: 'view-1' })
// 読み上げは会話ごと。最初はオフ（いくつもの会話が同時に読むと声が重なるため）。窓の「声：オン」で入れる

const PIC: Record<Mood, string> = {
  idle: 'idle',
  thinking: 'thinking',
  working: 'searching',
  talking: 'talking',
}
const pics: Record<string, string> = {}

// 入力：文字は窓の入力欄から、声は MacBook のマイクで録って whisper で文字にし、入力欄に入れる。
// 送るときは、使う人が自分で打ったのと同じ形（asUser）で会話に送る。
const QUIET: Listen = { rec: 'off', draft: '', field: 0, note: '', gate: '' }
const listen = atom({ plugin: 'aichan-koe', key: 'listen' } as const, QUIET, { shape: 'listen-2' })
// 会話の長さ（12/12 企画会議の話し合いで決定：残りが20%を切ったら知らせる）
const room = atom({ plugin: 'aichan-koe', key: 'room' } as const, {} as Room, { shape: 'room-1' })
const WARN_LEFT = 20
// あとでメモ（12/12 決定：書くのは Claude Code・済んだら自分で消す）
const memo = atom({ plugin: 'aichan-koe', key: 'memo' } as const, [] as Memo[], { shape: 'memo-1' })
const MEMO_TOOL = 'mcp__aichan-koe__memo'
// 今週の使用量（12/12 夜 企画会議の決定：窓のいちばん上にゲージと％とリセットの日時・30分ごとに読む）。
// /usage の「今週」と同じ、プランの7日の枠（rateLimits の seven_day）
const week = atom({ plugin: 'aichan-koe', key: 'week' } as const, {} as Week, { shape: 'week-1' })
const WEEK_EVERY_MS = 30 * 60 * 1000
const DAY_MS = 24 * 60 * 60 * 1000
const WEEKDAY = ['日', '月', '火', '水', '木', '金', '土']
// 読み上げの間、口を開けた絵（talking）と閉じた絵（talking2）を交互に出す（12/12 決定）
const mouth = atom({ plugin: 'aichan-koe', key: 'mouth' } as const, true)
const FLAP_MS = 220

function flap($: Dollar, ctl: AbortController): void {
  $.clock.after(FLAP_MS, () => {
    // 止めるのは通話の声がとぎれたとき（mouthOff）だけ。ほかの係には止められない（12/13 決定）
    if (ctl.signal.aborted) {
      void update($, mouth, () => true)
      return
    }
    void update($, mouth, m => !m).then(
      () => flap($, ctl),
      () => undefined,
    )
  })
}
// 通話の声に合わせて口を動かす（12/13 企画会議の決定）。
// Claude のアプリの通話の出力を「複数出力装置 2ch」（MacBook のスピーカーと BlackHole 2ch）にすると、通話の声が BlackHole 2ch にも流れる。
// 通話の間だけ ffmpeg で BlackHole 2ch の音の大きさを 0.1 秒ごとに読み、音が来ている間だけ口をパクパクさせる。
// Mac 全体の出口は変えない（BlackHole に来るのは、出力にそれを選んだアプリの音だけ）。音が来ないときは何もしない。
const EAR_IN = ':BlackHole 2ch'
const EAR_FILTER =
  'aresample=16000,aformat=channel_layouts=mono,asetnsamples=n=1600:p=0,' +
  'astats=metadata=1:reset=1,ametadata=mode=print:key=lavfi.astats.Overall.RMS_level'
// これより大きい音（dB）が来ていたら話している。試しの声は -30〜-40、音のないときは -inf か -70 より小さい
const LOUD_DB = -50
// 0.1 秒の区切りが4つ続けて静かなら、口を閉じる
const QUIET_FRAMES = 4
// 聞けなかった（BlackHole がない・止まった）ときは、5分は聞き直さない
const EAR_RETRY_MS = 5 * 60 * 1000
let ear: ReturnType<Dollar['process']['spawn']> | undefined
// 聞く係の様子（窓の絵のすぐ下に出す・12/13 決定：窓の下はスクロールできず見えなかった）
// off：聞いていない wait：聞いている talk：口を動かしている fail：聞けなかった。heard：この通話で声が来たか
const earView = atom({ plugin: 'aichan-koe', key: 'ear' } as const, { state: 'off', note: '', at: '', heard: false } as EarView, { shape: 'ear-1' })
const EAR_LOG = '/tmp/aichan-koe/ear.txt'
let earFailedAt = 0
let quietFrames = 0
let callMouth: { ctl: AbortController } | undefined

// ffmpeg の出力から音の大きさ（dB）を取り出す。-inf は音がないこと
function levels(text: string): number[] {
  const out: number[] = []
  for (const m of text.matchAll(/RMS_level=(-?inf|-?\d+(?:\.\d+)?)/g)) {
    const v = m[1] ?? ''
    out.push(v.endsWith('inf') ? Number.NEGATIVE_INFINITY : Number(v))
  }

  return out
}

// 顔（話している顔）は、窓を描くときに earView から決める。会話の様子（考え中・ふだん）の顔に上書きされないため（12/13 決定）
async function mouthOn($: Dollar): Promise<void> {
  if (callMouth !== undefined && !callMouth.ctl.signal.aborted) return
  const ctl = new AbortController()
  callMouth = { ctl }
  await update($, earView, (x): EarView => ({ ...x, state: 'talk', heard: true }))
  flap($, ctl)
}

async function mouthOff($: Dollar): Promise<void> {
  const c = callMouth
  if (c === undefined) return
  callMouth = undefined
  c.ctl.abort()
  await update($, mouth, () => true)
  await update($, earView, (x): EarView => (x.state === 'talk' ? { ...x, state: 'wait' } : x))
}

function clock(): string {
  return new Date(Date.now()).toTimeString().slice(0, 5)
}

// 聞く係のことを一時ファイルに残す（毎回上書き・わけを調べるため）
async function earLog($: Dollar, text: string): Promise<void> {
  try {
    await $.fs.write(EAR_LOG, `${new Date(Date.now()).toLocaleString('ja-JP')} ${text}\n`)
  } catch {
    // 残せなくても止めない
  }
}

// 通話の声を聞き始める（声の通話の言葉が届いたとき）。通話が終わって15分たつと、自分で止まる
function listenCall($: Dollar): void {
  if (ear !== undefined || Date.now() - earFailedAt < EAR_RETRY_MS) return
  const stream = $.process.spawn({
    argv: [FFMPEG, '-nostdin', '-hide_banner', '-loglevel', 'info', '-f', 'avfoundation', '-i', EAR_IN, '-af', EAR_FILTER, '-f', 'null', '-'],
  })
  ear = stream
  quietFrames = 0
  void update($, earView, (): EarView => ({ state: 'wait', note: '', at: clock(), heard: false }))
  void earLog($, `聞き始めました（${EAR_IN}）`)
  void (async () => {
    let heard = false
    let errText = ''
    let why = ''
    try {
      for await (const piece of stream) {
        const p = piece as { stream?: string; text?: string }
        if (typeof p.text !== 'string') continue
        // 音の大きさは stderr に出す（stdout は ffmpeg の中でため込まれ、最後にまとめてしか届かなかった・12/13 0:57 に確かめた）
        const dbs = levels(p.text)
        if (dbs.length === 0) {
          if (p.stream === 'stderr') errText = `${errText}${p.text}`.slice(-300)
          continue
        }
        heard = true
        for (const db of dbs) {
          // 口の動きでまちがいが起きても、聞くのは続ける
          try {
            if (db > LOUD_DB) {
              quietFrames = 0
              // 声が聞こえている間は、通話中として数え続ける
              callUntil = Math.max(callUntil, Date.now() + CALL_QUIET_MS)
              await mouthOn($)
            } else {
              quietFrames++
              if (quietFrames >= QUIET_FRAMES) await mouthOff($)
            }
          } catch {
            // 次の区切りでまた試す
          }
        }
        if (Date.now() > callUntil) break
      }
    } catch (err) {
      // 聞けなかった（BlackHole がない・マイクの許可がない など）
      why = err instanceof Error ? err.message : String(err)
    } finally {
      if (ear === stream) ear = undefined
      if (!heard) earFailedAt = Date.now()
      // 会話が閉じたあとなどで窓を変えられなくても、まちがいを外へ出さない
      try {
        await mouthOff($)
        if (!heard) {
          const note = (errText.trim() || why || '音を聞く係（ffmpeg）がすぐ止まりました').replace(/\s+/g, ' ').slice(0, 160)
          await update($, earView, (): EarView => ({ state: 'fail', note, at: clock(), heard: false }))
          await earLog($, `聞けませんでした：${note}`)
        } else {
          await update($, earView, (x): EarView => ({ ...x, state: 'off', at: clock() }))
          await earLog($, '通話の声が15分来なかったので、聞くのをやめました')
        }
      } catch {
        // 次の声のお願いでまた聞く
      }
    }
  })()
}

const DIR = '/tmp/aichan-koe'
const FFMPEG = '/opt/homebrew/bin/ffmpeg'
let typed = ''

// 声で届いたお願いは、聞きまちがいがあるので、言い直してまとめを決定欄に入れ、使う人が「決定事項を実行する」を押してから動く（12/12 企画会議の話し合いで決定）。
// 声の「はい」「オッケー」では始めない（聞きまちがいを防ぐため）。
// 声の通話からの言葉には「voice call」の印がつく。窓の 🎤 で入れた文も声として扱う。
// 声の通話の言葉は、印（system-reminder）を外した頭が「Spoken on a voice call」になる。言葉に「音声通話」とあるだけでは声としない
function fromCall(text: string): boolean {
  if (/^Spoken on a voice call/i.test(text.replace(/<system-reminder>[\s\S]*?<\/system-reminder>/g, ' ').trim())) return true
  // 頭の印がなくても、通話から来たという知らせがついていれば声（12/12 夜、印のない声が届いた）
  const notes = text.match(/<system-reminder>[\s\S]*?<\/system-reminder>/g) ?? []

  return notes.some(n => /came from a voice call/i.test(n))
}
// ボタンを待つ間も使ってよい道具（読む・調べる・聞く・手順の表）。ほかの道具（書く・動かす・送る）は止める。
// 12/12 夜 企画会議の決定：読むだけのお願いは確認なし。ファイルを読む・探す、CP2P の DM やルームを読む、係の様子を見る、Web のページを読むのは通す。
// コマンド（Bash）と、迷うもの（Skill・Agent・ブラウザーの移動やクリックなど）は止める側
const FREE = new Set([
  'Read',
  'Grep',
  'Glob',
  'ToolSearch',
  'WebSearch',
  'WebFetch',
  'AskUserQuestion',
  'ListMcpResourcesTool',
  'ReadMcpResourceTool',
  'ReadMcpResourceDirTool',
  'McpTaskCheck',
  'ListAgents',
  'ListPlugins',
  'ListSkills',
  'SearchPlugins',
  'SearchSkills',
  'mcp__ccd_turn__update_plan',
  'mcp__ccd_turn__wrap_up',
  'mcp__aichan-koe__memo',
])
// MCP の道具は、つなぎ先の番号（mcp__番号__）がちがっても、名前の終わりで見分ける（読むだけのものだけ）
const READ_ONLY = new Set([
  // CP2P
  'cp2p_read_dm',
  'cp2p_read_room',
  'cp2p_server_status',
  'cp2p_task_status',
  'cp2p_router_status',
  'cp2p_ping',
  // ブラウザー（読むだけ。移動・クリック・入力・画面の写しは止める側）
  'get_page_text',
  'get_page_content',
  'read_page',
  'find',
  'tabs_context',
  'tabs_context_mcp',
  'list_tabs',
  'get_current_tab',
  'list_connected_browsers',
  'read_console_messages',
  'read_network_requests',
  'preview_list',
  'preview_logs',
  // この app の様子（会話・窓・設定・ターミナルを読むだけ）
  'get_layout',
  'get_window_layout',
  'list_sessions',
  'get_session',
  'list_events',
  'search_session_transcripts',
  'get_usage',
  'list_start_targets',
  'get_status',
  'session_connectors_status',
  'get_settings',
  'get_storage_usage',
  'read_widget_context',
  'read_terminal',
  'list_terminal_tabs',
  'list_scheduled_tasks',
  'list_task_runs',
  // アーティファクト・ドキュメント・予定表（読むだけ）
  'get_artifact',
  'read_artifact',
  'list_artifacts',
  'list_files',
  'read_file',
  'read_comments',
  'read_all_comments',
  'read_shared_artifact',
  'guide',
  'read',
  'list_calendars',
  'get_event',
  'search_events',
  'list_connectors',
  'search_mcp_registry',
  'list_pdfs',
])

// 0.15.0（12/13 企画会議の決定）：読むだけのコマンド（一覧を読む・探す・ps など）と、ブラウザーでページを開いて読むのは、声のお願いでも止めない
function readOnlyCall(name: string, a: Record<string, unknown>): boolean {
  if (name === 'Bash') return typeof a.command === 'string' && readOnlyCommand(a.command)
  if (name === 'Skill') return typeof a.skill === 'string' && READ_SKILLS.has(a.skill)
  if (/^mcp__(claude-in-chrome|Claude_Browser)__/.test(name)) return readOnlyBrowser(name.split('__').pop() ?? '', a)

  return false
}

function isFree(name: string): boolean {
  if (FREE.has(name)) return true
  if (!name.startsWith('mcp__')) return false

  return READ_ONLY.has(name.split('__').pop() ?? '')
}
const RULE = [
  '【愛ちゃんの窓（aichan-koe）より】このお願いは声で届きました。聞きまちがいがあるかもしれません。',
  '読むだけのお願い（ファイルを読む・探す、CP2P の DM やルームを読む、係の様子を見る、Web のページを読む）は、確認なしでそのまま進めてください（読む道具は止めていません。決定欄にも入れません）。',
  'ファイルを書く・直す、コマンドを動かす、送る・投稿する、設定を変える、ほかの会話に指示を出すお願い（迷うものもこちら）は、始める前に、返事の1行目のすぐあとの段落で、分かったことを短く言い直して「これでよいですか？」と聞いてください。',
  'そして返事の中に「まとめ」とだけ書いた行を置き、その下に、ここまでの話で決めることを「1. …」「2. …」と番号つきで、毎回全部書いてください（前のまとめに足したり直したりした全部・1つの番号は1行で）。',
  'このまとめは愛ちゃんの窓の「決定欄」に入ります。作業を始めるのは、使う人が窓の「決定事項を実行する」ボタンを押したときだけです（声の「はい」「オッケー」では始めません）。',
  'それまで、書く・動かす・送る道具は止められています。質問やおしゃべりには、そのまま答えてかまいません。',
  '通話の記録に、まだこちらへ届いていないお願い（通話の Claude が「あとでもう一度」と預かったものなど）があれば、あとでメモの道具（mcp__aichan-koe__memo）に書いてください（この道具は待つ間も使えます）。',
].join('')

const MIDWAY =
  '【愛ちゃんの窓（aichan-koe）より】作業の途中に、声の言葉が届きました。聞きまちがいがあるかもしれません。今の作業は続けてかまいませんが、この言葉に新しいお願いがあり、いますぐ受けられないときは、あとでメモの道具（mcp__aichan-koe__memo）に書いて、今の作業が終わってから言い直し、「まとめ」の番号つきの行で決定欄に入れて、使う人が「決定事項を実行する」を押すのを待ってください。'
// 話のまとめを決定欄に入れたか
let summaryInField = false
// 声の通話から言葉が届いたら、しばらく愛ちゃんは読まない（通話のマイクに入るため）
let callUntil = 0
const CALL_QUIET_MS = 15 * 60 * 1000
// 使う人の言葉として数える出どころ（知らせ・ほかの会話・予約は数えない）
const PERSON = new Set(['composer', 'sdk', 'bridge'])

// 返事の1行目のあとの段落（言い直し）を、入力欄に入れる文にする
function listed(answer: string): string {
  const lines = answer.split('\n').map(x => x.trim())
  const at = lines.findIndex(x => /^(\*\*)?(まとめ|決まったこと)(\*\*)?[：:]?$/.test(x))
  if (at < 0) return ''
  const out: string[] = []
  const raw = answer.split('\n')
  for (const [n, x] of lines.slice(at + 1).entries()) {
    if (x === '' && out.length === 0) continue
    const m = /^(\d+)[.．、)]\s*(.+)$/.exec(x)
    // 番号の下に字下げした「-」の行は、前の番号の続きとして足す（12/12 夜、3番から先が決定欄に入らなかった）
    const indented = /^\s+/.test(raw[at + 1 + n] ?? '')
    const sub = /^[-・*]\s*(.+)$/.exec(x)
    if (m === null && sub !== null && indented && out.length > 0) {
      out[out.length - 1] = `${out[out.length - 1]}（${plain(sub[1] ?? '')}）`
      continue
    }
    if (m === null) break
    out.push(`${m[1]}. ${plain(m[2] ?? '').replace(/\n+/g, '')}`)
  }

  return out.join('\n').slice(0, 2000)
}

// 窓や記録に出すときは、system-reminder などの印を外す
function bare(text: string): string {
  return text
    .replace(/<system-reminder>[\s\S]*?<\/system-reminder>/g, ' ')
    .trim()
    .replace(/^Spoken on a voice call[^:：]*[:：]\s*/i, '')
    .trim()
}

function base(p: string): string {
  return p.split('/').pop() ?? p
}

// Markdown の記号・リンク先・コードを外して、読み上げ用のふつうの文にする
function plain(md: string): string {
  return md
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/https?:\/\/\S+/g, ' ')
    .replace(/[`*_#>|]/g, '')
    .replace(/^\s*[-・]\s*/gm, '')
    .replace(/[ \t]+/g, ' ')
    .trim()
}

function doingOf(name: string, a: Record<string, unknown>): string | undefined {
  const s = (k: string): string => (typeof a[k] === 'string' ? (a[k] as string) : '')
  switch (name) {
    case 'Bash':
      return s('description') || 'コマンドを動かしています'
    case 'Read':
      return `ファイルを読んでいます：${base(s('file_path'))}`
    case 'Edit':
    case 'Write':
    case 'NotebookEdit':
      return `ファイルを書いています：${base(s('file_path') || s('notebook_path'))}`
    case 'Grep':
    case 'Glob':
      return 'ファイルを探しています'
    case 'WebSearch':
    case 'WebFetch':
      return 'ネットで調べています'
    case 'Agent':
      return '手伝いの係に頼んでいます'
    case 'AskUserQuestion':
      return '使う人に質問しています'
    case 'ToolSearch':
    case 'Skill':
      return '道具を用意しています'
    case 'SendMessage':
      return 'ほかの会話に知らせています'
  }
  if (name === 'mcp__ccd_turn__wrap_up') return 'まとめています'
  if (name.startsWith('mcp__ccd_')) return undefined
  if (name.includes('Claude_Browser') || name.includes('claude-in-chrome')) return 'ブラウザーで見ています'
  if (name.includes('cp2p')) return 'CP2P を見ています'

  return '作業しています'
}

function nextPlan(plan: Step[], a: Record<string, unknown>): Step[] {
  if (Array.isArray(a.items)) {
    return (a.items as Array<Record<string, unknown>>).map(x => ({
      content: String(x.content ?? ''),
      status: x.status === 'completed' || x.status === 'in_progress' ? x.status : 'pending',
    }))
  }
  const p: Step[] = plan.map(x => ({ ...x }))
  const mark = (n: number, status: Step['status']): void => {
    const one = p[n]
    if (one !== undefined) one.status = status
  }
  if (a.advance === true) {
    mark(p.findIndex(x => x.status === 'in_progress'), 'completed')
    mark(p.findIndex(x => x.status === 'pending'), 'in_progress')
  }
  if (Array.isArray(a.done)) {
    for (const n of a.done) if (typeof n === 'number') mark(n - 1, 'completed')
  }
  if (typeof a.start === 'number') mark(a.start - 1, 'in_progress')

  return p
}

// 絵は2通り：デスクトップなどは Svg（hooks/pics.ts・tools/draw.py で作った）、
// 文字だけの画面は Image（assets/*.png）。デスクトップは Image を描けず、Svg は png を中に入れられないため。
async function picture($: Dollar, mood: Mood, kind: 'svg' | 'png', closed = false): Promise<string | undefined> {
  if (kind === 'svg') return (mood === 'talking' && closed ? SVG['talking2'] : undefined) ?? SVG[PIC[mood]]
  const name = `${PIC[mood]}.${kind}`
  if (pics[name] === undefined) {
    try {
      const path = `${$.plugin.root}/assets/${name}`
      const got = (await $.fs.read(path, { as: 'bytes' })).base64
      if (got === '') return undefined
      pics[name] = got
    } catch {
      return undefined
    }
  }

  return pics[name]
}

// 自動の要約が始まる数（クリアの目安）。モデルが変わって窓の大きさが変わったら読み直す
let limitOf = { window: 0, limit: 0 }
let warned = false

async function measure($: Dollar, ctx: { tokens?: number; window: number }): Promise<void> {
  if (limitOf.window !== ctx.window) {
    let limit = ctx.window
    try {
      const u = await $.session.usage({ breakdown: 'summary' })
      const b = u.context.breakdown
      if (b !== undefined && typeof b.autoCompactThreshold === 'number' && b.autoCompactThreshold > 0) limit = b.autoCompactThreshold
    } catch {
      // 内訳が読めないときは、モデルの窓の大きさで数える
    }
    limitOf = { window: ctx.window, limit }
  }
  const limit = limitOf.limit
  if (ctx.tokens === undefined || limit <= 0) {
    await update($, room, (): Room => ({ limit }))
    return
  }
  const left = Math.max(0, Math.min(100, Math.round(100 - (ctx.tokens / limit) * 100)))
  await update($, room, (): Room => ({ left, tokens: ctx.tokens, limit }))
  if (left < WARN_LEFT && !warned) {
    warned = true
    $.ui.toast(`会話の残りが ${left}% です。引き継ぎ書を書いてクリアしましょう`)
  }
  if (left >= WARN_LEFT) warned = false
}

async function measureWeek($: Dollar, limits: readonly SessionRateLimit[] | undefined): Promise<void> {
  const w = (limits ?? []).find(x => x.kind === 'seven_day')
  if (w === undefined) return
  const at = new Date(Date.now()).toTimeString().slice(0, 5)
  await update($, week, (): Week => ({ percent: w.percentUsed, resetsAt: w.resetsAt, at }))
}

function readWeek($: Dollar): void {
  void $.session.usage().then(
    u => measureWeek($, u.rateLimits),
    () => undefined,
  )
}

// リセットの日時を「12/19（土）5:00」に、7日の枠の何日目かも出す
function resetText(w: Week): string {
  if (w.resetsAt === undefined) return ''
  const r = new Date(w.resetsAt)
  if (Number.isNaN(r.getTime())) return ''
  const hm = `${r.getHours()}:${String(r.getMinutes()).padStart(2, '0')}`
  const day = Math.min(7, Math.max(1, Math.floor((Date.now() - (r.getTime() - 7 * DAY_MS)) / DAY_MS) + 1))

  return `${r.getMonth() + 1}/${r.getDate()}（${WEEKDAY[r.getDay()] ?? ''}）${hm} にリセット・7日のうち${day}日目`
}

async function memoAdd($: Dollar, text: string): Promise<Memo> {
  const at = new Date(Date.now()).toTimeString().slice(0, 5)
  let made: Memo = { id: 0, text, at }
  await update($, memo, (list): Memo[] => {
    made = { id: list.reduce((n, m) => Math.max(n, m.id), 0) + 1, text: text.slice(0, 400), at }
    return [...list, made].slice(-30)
  })

  return made
}

async function note($: Dollar, change: Partial<Listen>): Promise<void> {
  await update($, listen, (l): Listen => ({ ...l, ...change }))
}

async function send($: Dollar, text: string): Promise<void> {
  const t = text.trim()
  if (t === '') return
  typed = ''
  summaryInField = false
  const l = await read($, listen)
  // 確かめ待ちのときに押したら、決定欄の中身で作業を始める（作業を始めるのは、このボタンだけ）
  if (l.gate !== '') {
    await update($, listen, (x): Listen => ({ ...x, gate: '', draft: '', field: x.field + 1, note: '決定事項を実行します' }))
    void submitAs($, `決定事項を実行してください：\n${t}`, '愛ちゃんの窓の「決定事項を実行する」を押した')
    return
  }
  await update($, listen, (x): Listen => ({ ...x, draft: '', field: x.field + 1, note: '送りました' }))
  // consent は、窓で押した・Enter を押したそのときに送るので、使う人の言葉として会話に入る
  void submitAs($, t, '愛ちゃんの窓の決定欄から送った')
}

function submitAs($: Dollar, text: string, consent: string): Promise<void> {
  return $.prompt.submit({ text, asUser: true, consent }).then(
    () => undefined,
    () => undefined,
  )
}

function wrong($: Dollar): void {
  void submitAs($, 'ちがいます。もう一度、何をしたいかを短く聞いてください。', '愛ちゃんの窓の「ちがう」を押した')
}

// 見分けた結果を一時ファイルに残す（声の印がどう届くかを確かめるため・毎回上書き）
async function trace($: Dollar, e: { text: string; origin: { kind: string } }, voice: boolean): Promise<void> {
  try {
    await $.fs.write(
      `${DIR}/last-prompt.txt`,
      `kind=${e.origin.kind} voice=${voice} len=${e.text.length}\n${e.text.slice(0, 600)}\n`,
    )
  } catch {
    // 残せなくても止めない
  }
}

// 会話の番号（記録のファイルの名前）。$.session.info() には番号が入っていないので、$.session.id() で読む（12/12 0.10.1 の直し）。
// 読めないときは、記録のファイルの名前から読む
async function myId($: Dollar): Promise<string | undefined> {
  try {
    const id = await $.session.id()
    if (typeof id === 'string' && id !== '') return id
  } catch {
    // 下の読み方へ
  }
  try {
    const name = (await $.session.info()).transcriptPath.split('/').pop()?.replace(/\.jsonl$/, '')
    if (name !== undefined && name !== '') return name
  } catch {
    // 読めない
  }

  return undefined
}

// 企画会議の会話をクリアすると、会話の番号が変わる。覚えた番号（home）を新しい番号に引きつぎ、窓を開く（12/12 夜 企画会議の決定）
const MOVE_MS = 30 * 60 * 1000
let moving: { from: string; at: number } | undefined

async function follow($: Dollar, from: string, to: string): Promise<void> {
  try {
    const home = await $.store.get('home')
    if (typeof home !== 'string' || home !== from || to === '' || to === from) return
    await $.store.set('home', to)
    moving = undefined
    void $.ui.open({ id: PANE, title: TITLE }).catch(() => undefined)
  } catch {
    // 引きつげないときは、今までどおり /aichan-koko で決め直す
  }
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    await $.command.register({ name: 'aichan', description: '愛ちゃんの窓を開く' })
    await $.command.register({ name: 'aichan-koe', description: '愛ちゃんの窓を開く（読み上げは 12/13 に外した）' })
    await $.tool.register({
      name: 'memo',
      description:
        '愛ちゃんの窓の「あとでメモ」。いますぐ受けられないお願いや、通話の記録に残っていてまだこちらへ届いていないお願いを書く（action: add, text）。' +
        '済んだもの・いらなくなったものは自分で消す（action: remove, id）。action: list で今のメモを読む。確かめ待ちの間も使える。',
      inputSchema: {
        type: 'object',
        properties: {
          action: { type: 'string', enum: ['add', 'remove', 'list'] },
          text: { type: 'string', description: 'add のときのメモの文（短く・日本語）' },
          id: { type: 'number', description: 'remove のときに消すメモの番号' },
        },
        required: ['action'],
      },
      isDeferred: false,
    })
    await $.command.register({ name: 'aichan-koko', description: 'この会話で、愛ちゃんの窓をいつも自動で開く（企画会議用）' })
    // 窓が自動で開くのは、/aichan-koko で決めた会話（企画会議）だけ（12/12 決定）。ほかは /aichan か、声のお願いが来たときに開く
    try {
      const home = await $.store.get('home')
      const me = await myId($)
      if (typeof home === 'string' && me !== undefined && home === me) void $.ui.open({ id: PANE, title: TITLE }).catch(() => undefined)
    } catch {
      // 読めないときは開かない
    }
    void $.session.usage().then(
      u => Promise.all([measure($, u.context), measureWeek($, u.rateLimits)]),
      () => undefined,
    )
    // 今週の使用量は30分ごとに読み直す（返事のたびの session.measure でも新しくなる）
    $.clock.every(WEEK_EVERY_MS, () => readWeek($))

    return next(e)
  })

  on('tool.run', { tool: MEMO_TOOL }, async ($, e) => {
    const a = e as unknown as { action?: string; text?: string; id?: number }
    // 答えは文で返す（MCP の道具の答えは文か一覧でないと「形がちがう」で止まる・12/12 夜の直し）
    if (a.action === 'add' && typeof a.text === 'string' && a.text.trim() !== '') {
      const m = await memoAdd($, a.text.trim())
      return { result: `メモ ${m.id} を書きました（${m.at}）：${m.text}` }
    }
    if (a.action === 'remove' && typeof a.id === 'number') {
      const id = a.id
      await update($, memo, (list): Memo[] => list.filter(m => m.id !== id))
      return { result: `メモ ${id} を消しました` }
    }
    const list = await read($, memo)

    return { result: list.length === 0 ? 'メモはありません' : list.map(m => `${m.id}. ${m.text}（${m.at}）`).join('\n') }
  })

  on('session.measure', async ($, e, next) => {
    await measure($, e.context)
    await measureWeek($, e.rateLimits)

    return next(e)
  }).catch(($, e, next) => next(e))

  on('command.run', { command: 'aichan-koko' }, async $ => {
    const me = await myId($)
    if (me === undefined) return { text: 'この会話の番号が読めませんでした。/aichan で開いてください。' }
    await $.store.set('home', me)
    await $.ui.open({ id: PANE, title: TITLE })

    return {
      text: `この会話（番号 ${me.slice(0, 8)}）で、愛ちゃんの窓をいつも自動で開くようにしました（ほかの会話は /aichan で開きます）。`,
    }
  })

  // クリア（新しい空の会話にする）のときだけ引きつぐ。ほかの会話を開く（resume）・枝分かれ・巻き戻しでは引きつがない
  on('session.load', async ($, e, next) => {
    const before = await myId($)
    const done = await next(e)
    const fresh = e.id === undefined && (e.messages === undefined || e.messages.length === 0)
    if (fresh && before !== undefined && typeof done.id === 'string') await follow($, before, done.id)

    return done
  }).catch(($, e, next) => next(e))

  // 控えの道：クリアで覚えた会話が終わったら、そのあとの最初のお願いのときに新しい番号を引きつぐ
  on('session.end', async ($, e, next) => {
    if (e.reason === 'clear') {
      try {
        const home = await $.store.get('home')
        if (typeof home === 'string' && home === e.sessionId) moving = { from: home, at: Date.now() }
      } catch {
        // 読めないときは引きつがない
      }
    }

    return next(e)
  }).catch(($, e, next) => next(e))

  on('command.run', { command: 'aichan' }, async $ => {
    await $.ui.open({ id: PANE, title: TITLE })

    return { text: '愛ちゃんの窓を開きました。' }
  })

  // 読み上げは 12/13 に外した（Claude と通話で直接話すため）。コマンドは窓を開くだけにする
  on('command.run', { command: 'aichan-koe' }, async $ => {
    await $.ui.open({ id: PANE, title: TITLE })

    return { text: '読み上げは外しました（Claude との通話で話してください）。愛ちゃんの窓を開きました。' }
  })

  // 使う人が話しかけたら、読んでいる途中の声は止める
  on('prompt.submit', async ($, e, next) => {
    const kind = e.origin.kind
    const voice = PERSON.has(kind) && fromCall(e.text)
    await trace($, e, voice)
    // 窓のボタンが送った言葉は、ボタンの側で止めを決めた。知らせ・ほかの会話・予約は、止めを変えない
    if (!PERSON.has(kind)) return next(e)
    if (moving !== undefined) {
      const from = moving.from
      if (Date.now() - moving.at > MOVE_MS) moving = undefined
      else {
        const me = await myId($)
        if (me !== undefined && me !== from) await follow($, from, me)
      }
    }
    const body = bare(e.text)
    const l = await read($, listen)
    if (voice) {
      callUntil = Date.now() + CALL_QUIET_MS
      // 通話の声（BlackHole 2ch）に合わせて口を動かすため、通話の間だけ聞く
      listenCall($)
    }
    // 声の「はい」「オッケー」では始めない。始めるのは窓の「決定事項を実行する」だけ
    if (voice) {
      // 作業の途中に届いた声は、止めをかけない（決定事項を実行している作業を止めないため）。新しいお願いなら確かめる
      if (e.turnId !== undefined) return next({ ...e, context: [...(e.context ?? []), MIDWAY] })
      await note($, { gate: body.slice(0, 200) || '（声のお願い）', note: '' })
      // 決定欄とボタンが見えるように、窓を開く
      void $.ui.open({ id: PANE, title: TITLE }).catch(() => undefined)
      return next({ ...e, context: [...(e.context ?? []), RULE] })
    }
    // 文字で打ったお願いは、使う人が見てから送ったので待たない
    if (l.gate !== '') await note($, { gate: '' })

    return next(e)
  }).catch(($, e, next) => next(e))

  on('turn.start', async ($, e, next) => {
    if (e.agentId === undefined) {
      await update($, view, (v): View => ({ ...v, mood: 'thinking', doing: '考えています' }))
    }

    return next(e)
  }).catch(($, e, next) => next(e))

  on('tool.call', async ($, e, next) => {
    if (e.agentId !== undefined) return next(e)
    const name: string = e.tool
    const a = e as unknown as Record<string, unknown>
    if (!isFree(name) && !readOnlyCall(name, a) && (await read($, listen)).gate !== '') {
      return {
        deny:
          'aichan-koe: 声で届いたお願いは、まだ実行の合図がありません。分かったことを短く言い直して「これでよいですか？」と聞き、' +
          '「まとめ」の番号つきの行で決定欄に入れて、使う人が愛ちゃんの窓の「決定事項を実行する」を押すのを待ってください。',
      }
    }
    if (name === 'mcp__ccd_turn__update_plan') {
      await update($, view, (v): View => ({ ...v, plan: nextPlan(v.plan, a) }))
    } else if (name === 'mcp__ccd_turn__wrap_up') {
      await update($, view, (v): View => ({
        ...v,
        plan: v.plan.map(x => ({ ...x, status: 'completed' as const })),
      }))
    }
    const doing = doingOf(name, a)
    if (doing !== undefined) {
      await update($, view, (v): View => ({ ...v, mood: v.mood === 'talking' ? 'talking' : 'working', doing }))
    }

    return next(e)
  }).catch(($, e, next) => next(e))

  on('turn.complete', async ($, e, next) => {
    const done = await next(e)
    if (e.agentId !== undefined) return done
    if (e.reason === 'answer') {
      await update($, view, (v): View => ({ ...v, mood: 'idle', doing: WAITING }))
      const l = await read($, listen)
      // まとめのない返事（読むだけのお願いの答えなど）は、決定欄をそのままにする
      const sum = l.gate !== '' ? listed(e.answer) : ''
      if (sum !== '') {
        typed = sum
        summaryInField = true
        await update($, listen, (x): Listen => ({
          ...x,
          draft: sum,
          field: x.field + 1,
          note: '話のまとめを決定欄に入れました。決まったら「決定事項を実行する」を押してください',
        }))
      }
    } else {
      await update($, view, (v): View => ({
        ...v,
        mood: 'idle',
        doing: e.reason === 'aborted' ? '止めました' : 'うまくいきませんでした',
      }))
    }

    return done
  }).catch(($, e, next) => next(e))

  on('ui.render', { component: 'Pane', requestId: PANE }, async ($, e) => {
    const els = $.ui.resolve(e)
    const { Box, Text, Button } = els
    const Svg = 'Svg' in els ? els.Svg : undefined
    const Image = 'Image' in els ? els.Image : undefined
    const v = await read($, view)
    const l = await read($, listen)
    const Input = 'Input' in els ? els.Input : undefined
    const open = await read($, mouth)
    const e2 = await read($, earView)
    // 通話の声が来ている間は、会話の様子にかかわらず話している顔で口を開け閉めする
    const face: Mood = e2.state === 'talk' ? 'talking' : v.mood
    const pic = await picture($, face, Svg !== undefined ? 'svg' : 'png', face === 'talking' && !open)
    const r = await read($, room)
    const w = await read($, week)
    const memos = await read($, memo)
    const Progress = 'Progress' in els ? els.Progress : undefined
    const steps = v.plan.slice(0, 9)

    return (
      <Box flexDirection="column" gap={1}>
        {w.percent !== undefined && Progress !== undefined && (
          <Progress
            label="今週の使用量（プランの7日の枠）"
            value={Math.min(100, w.percent)}
            max={100}
            valueText={`${w.percent}% 使用済み`}
            color={w.percent >= 90 ? 'red' : undefined}
          />
        )}
        {w.percent !== undefined && Progress === undefined && <Text>今週の使用量（プランの7日の枠）：{w.percent}% 使用済み</Text>}
        {w.percent !== undefined && (
          <Text dimColor>
            {resetText(w)}
            {w.at !== undefined ? `（${w.at} に読んだ・30分ごと）` : ''}
          </Text>
        )}
        {w.percent === undefined && <Text dimColor>今週の使用量：まだ読めていません（返事のあとと30分ごとに読みます）</Text>}
        {r.left !== undefined && Progress !== undefined && (
          <Progress
            label="会話の残り（クリアの目安まで）"
            value={r.left}
            max={100}
            valueText={`あと ${r.left}%`}
            color={r.left < WARN_LEFT ? 'red' : undefined}
          />
        )}
        {r.left !== undefined && Progress === undefined && <Text>会話の残り（クリアの目安まで）：あと {r.left}%</Text>}
        {r.left === undefined && <Text dimColor>会話の残り：次の返事のあとに出ます</Text>}
        {r.left !== undefined && r.left < WARN_LEFT && (
          <Text bold color="red">
            残りが{WARN_LEFT}%を切りました。引き継ぎ書を書いてクリアしましょう
          </Text>
        )}
        {pic !== undefined && Svg !== undefined && <Svg source={pic} width={240} alt="Claudeの愛ちゃん" />}
        {pic !== undefined && Svg === undefined && Image !== undefined && (
          <Image source={{ png: pic }} columns={30} rows={14} alt="Claudeの愛ちゃん" />
        )}
        {e2.state === 'talk' && <Text color="green">通話の声に合わせて口を動かしています</Text>}
        {e2.state === 'wait' && e2.heard && <Text dimColor>通話の声を聞いています（{e2.at} から）</Text>}
        {e2.state === 'wait' && !e2.heard && (
          <Text dimColor>
            通話の声を聞いています（{e2.at} から）。まだ声が来ていません。Claude のアプリの通話の「出力」を「複数出力装置 2ch」にすると、口が動きます
          </Text>
        )}
        {e2.state === 'fail' && (
          <Text color="red">
            通話の声を聞けませんでした（{e2.at}）：{e2.note}。5分たって次の声のお願いが届けば、聞き直します
          </Text>
        )}
        {l.gate !== '' && (
          <Box flexDirection="column" borderStyle="round" paddingX={1}>
            <Text bold>声のお願いの確かめ待ち</Text>
            <Text>{l.gate}</Text>
            <Text dimColor>
              話のまとめ（決めること）が、下の決定欄に番号つきで入ります。2人で決まったら、決定欄を直してから「決定事項を実行する」を押してください。そこから作業が始まります（声の「はい」「オッケー」では始まりません）
            </Text>
            <Text dimColor>読むだけのお願い（ファイル・DM・ルーム・係の様子・Web のページを読む）は、ボタンなしで進みます</Text>
            <Box flexDirection="row" gap={1}>
              <Button key="wrong" label="ちがう" onPress={() => wrong($)} />
            </Box>
          </Box>
        )}
        <Text bold>{v.doing}</Text>
        {steps.length > 0 && (
          <Box flexDirection="column">
            {steps.map(s => (
              <Text dimColor={s.status === 'completed'} bold={s.status === 'in_progress'}>
                {s.status === 'completed' ? '✓ ' : s.status === 'in_progress' ? '▶ ' : '・'}
                {s.content}
              </Text>
            ))}
          </Box>
        )}
        {memos.length > 0 && (
          <Box flexDirection="column" borderStyle="round" paddingX={1}>
            <Text bold>あとでメモ（Claude Code が書いています）</Text>
            {memos.map(m => (
              <Text>
                {m.id}. {m.text}（{m.at}）
              </Text>
            ))}
          </Box>
        )}
        <Text bold>決定欄</Text>
        {Input !== undefined && (
          <Input
            key={`in-${l.field}`}
            placeholder="ここに書いて「決定事項を実行する」で送ります"
            value={l.draft}
            rows={6}
            submitLabel="Enter"
            onInput={value => {
              typed = value
            }}
            onSubmit={value => send($, value)}
          />
        )}
        <Box flexDirection="row" gap={1}>
          <Button key="send" variant="primary" label="決定事項を実行する" onPress={() => send($, typed)} />
        </Box>
        {l.note !== '' && <Text dimColor>{l.note}</Text>}
      </Box>
    )
  })
}
