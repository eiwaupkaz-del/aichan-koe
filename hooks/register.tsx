// 会話の横に Claudeの愛ちゃんの窓を出す。通話の声に合わせて口を動かし、声のお願いは決定欄で確かめてから動く。
// 絵は tools/draw.py で描いた5つの顔（CC0 1.0・LICENSE-ASSETS.md）。
import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register, SessionRateLimit } from 'claude-code'

import type { CallView, EarView, Lang, Listen, Memo, Mood, OutView, Room, Squeeze, Step, View, Week } from '../types'
import { runCheck, tableNames } from './check'
import { EAR_APP, isCalling, parseOuts, pickable } from './ear'
import { NAME, WORDS, restate, toLang } from './lang'
import type { Words } from './lang'
import { SVG } from './pics'
import { READ_SKILLS, readOnlyBrowser, readOnlyCommand } from './readonly'

type Dollar = EngineInterface

const PANE = 'aichan'
const START: View = { mood: 'idle', doing: WORDS.ja.waiting, said: '', plan: [] }

// 窓の言葉（0.16.0・12/13 企画会議の決定）。初めは日本語。/aichan-lang で選び、$.store の 'lang' に残す。
// lang はこの会話の係が使う言葉、langView は窓を描き直すための値（言葉を変えたら窓もすぐ変わる）
let lang: Lang = 'ja'
const langView = atom({ plugin: 'aichan-koe', key: 'lang' } as const, 'ja' as Lang, { shape: 'lang-1' })
function W(): Words {
  return WORDS[lang]
}

// $.store の言葉を読み、ちがっていたら合わせる（ほかの会話で変えた言葉も、次のお願いから同じになる）
async function loadLang($: Dollar): Promise<boolean> {
  try {
    const want = toLang(await $.store.get('lang')) ?? 'ja'
    const shown = await read($, langView)
    if (want === lang && shown === want) return false
    lang = want
    await update($, langView, (): Lang => want)
    return true
  } catch {
    // 読めないときは今の言葉のまま
    return false
  }
}

async function syncLang($: Dollar): Promise<void> {
  if (await loadLang($)) await registerCommands($).catch(() => undefined)
}

// コマンドの説明も窓の言葉で出す（同じ名前で出し直すと、説明が入れかわる）
async function registerCommands($: Dollar): Promise<void> {
  const t = W()
  await $.command.register({ name: 'aichan', description: t.openDesc })
  await $.command.register({ name: 'aichan-koe', description: t.koeDesc })
  await $.command.register({ name: 'aichan-koko', description: t.kokoDesc })
  await $.command.register({ name: 'aichan-lang', description: t.langDesc, argumentHint: 'ja | en | hi' })
  await $.command.register({ name: 'aichan-call', description: t.callDesc, argumentHint: '180' })
}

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
// 確かめ専用の道具（0.17.0・12/13 企画会議の決定）：表の名前だけで、決まった形の読むだけの確かめを動かす（hooks/check.ts）
const CHECK_TOOL = 'mcp__aichan-koe__check'
// 圧縮の回数（0.17.0・12/13 企画会議の決定）：10回を超えたら窓に「そろそろクリアを」を出し、Claude に引き継ぎ書を頼む。
// 数えるのは本体の会話の圧縮（/compact・自動の要約）が本当にできたとき。会話の番号ごとに $.store の 'compacts' に残す（クリアで番号が変わると 0 から）
const squeeze = atom({ plugin: 'aichan-koe', key: 'squeeze' } as const, { n: 0 } as Squeeze, { shape: 'squeeze-1' })
const SQUEEZE_LIMIT = 10
const SQUEEZE_KEEP = 100
// 通話の残り時間（0.17.0・12/13 企画会議の決定：案A）。窓は通話の始まりと上限をじかには知れないので、
// 声の言葉が20分より長いすき間のあとに届いた時刻を始まりとし、上限は /aichan-call で決める（初めは180分）。
// Mac を立ち上げ直したら通話は切れているので、20分たっていなくても次の声から数え直す（0.17.1）。
// 通話はクリアのあとも続くので、会話ごとの値でなく $.store の 'call'（始まりと最後の声の時刻）に残す。残り10分で黄色、1分で赤
const CALL_GAP_MS = 20 * 60 * 1000
const CALL_LIMIT_MIN = 180
const CALL_TICK_MS = 30 * 1000
const callView = atom({ plugin: 'aichan-koe', key: 'call' } as const, { start: 0, last: 0, limit: CALL_LIMIT_MIN, at: 0 } as CallView, { shape: 'call-1' })
// 今週の使用量（12/12 夜 企画会議の決定：窓のいちばん上にゲージと％とリセットの日時・30分ごとに読む）。
// /usage の「今週」と同じ、プランの7日の枠（rateLimits の seven_day）
const week = atom({ plugin: 'aichan-koe', key: 'week' } as const, {} as Week, { shape: 'week-1' })
const WEEK_EVERY_MS = 30 * 60 * 1000
const DAY_MS = 24 * 60 * 60 * 1000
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
// 0.18.0（12/14 決定）：愛ちゃんの耳（hooks/ear.ts の aichan-ear.app）があれば、Claude のアプリの声だけをじかに聞く。
// 音の出口はさわらないので、イヤホンでもスピーカーでも口が動き、キーボードの音量も使える。大きさの行は ffmpeg と同じ形（RMS_level=）で届く。
// 愛ちゃんの耳がないときは、下の今までの形で聞く。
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
const earView = atom({ plugin: 'aichan-koe', key: 'ear' } as const, { state: 'off', note: '', at: '', heard: false, direct: false } as EarView, { shape: 'ear-2' })
// 音の出口の一覧（0.18.0）。始まったとき・お願いのたび・窓を出している間は30秒ごとに読む。変わったときだけ窓を描き直す
const outView = atom({ plugin: 'aichan-koe', key: 'outs' } as const, { list: [], err: '' } as OutView, { shape: 'outs-1' })
let paneSeen = false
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

// 愛ちゃんの耳の置き場。ないときは undefined（あとで置かれることがあるので、ないことは覚えない）
let earPath: string | undefined
async function earBin($: Dollar): Promise<string | undefined> {
  if (earPath !== undefined) return earPath
  try {
    const h = await homeDir($)
    if (!h.startsWith('/')) return undefined
    const p = `${h}/${EAR_APP}`
    await $.fs.stat(p)
    earPath = p
    return p
  } catch {
    return undefined
  }
}

// 音の出口の一覧を読む。変わっていないときは窓を描き直さない（選んでいる途中の欄を閉じないため）
async function readOuts($: Dollar): Promise<void> {
  try {
    const bin = await earBin($)
    if (bin === undefined) return
    const r = await $.process.run([bin, 'list'], { timeoutMs: 5000 })
    const list = parseOuts(r.stdout)
    if (list.length === 0) return
    const v = await read($, outView)
    if (JSON.stringify(v.list) !== JSON.stringify(list)) await update($, outView, (x): OutView => ({ ...x, list }))
  } catch {
    // 読めないときは今の一覧のまま
  }
}

// 選ぶ欄で選んだ出口に変える（Mac 全体の音の出口・サウンドで選ぶのと同じ）
async function pickOut($: Dollar, uid: string): Promise<void> {
  let why = ''
  try {
    const bin = await earBin($)
    if (bin === undefined) return
    const r = await $.process.run([bin, 'set', uid], { timeoutMs: 8000 })
    const list = parseOuts(r.stdout)
    if (r.exitCode === 0 && list.some(o => o.uid === uid && o.now)) {
      await update($, outView, (): OutView => ({ list, err: '' }))
      return
    }
    why = r.stderr.trim()
  } catch (err) {
    why = err instanceof Error ? err.message : String(err)
  }
  const note = (why || '?').replace(/\s+/g, ' ').slice(0, 120)
  try {
    await update($, outView, (x): OutView => ({ ...x, err: note }))
    await readOuts($)
  } catch {
    // 窓が閉じていたら何もしない
  }
}

// 通話中なら聞き始める（0.18.1・12/14）。文字でやりとりしている間も、通話の Claude は声で話すので、声の言葉が届くのを待たない。
// 窓を開いたとき・お願いのたび・窓を出している間は30秒ごとに見る。通話の間は、声が15分来なくても聞き続ける
async function watchCall($: Dollar): Promise<void> {
  try {
    const bin = await earBin($)
    if (bin === undefined) return
    const r = await $.process.run([bin, 'procs'], { timeoutMs: 5000 })
    if (r.exitCode !== 0 || !isCalling(r.stdout)) return
    callUntil = Math.max(callUntil, Date.now() + CALL_QUIET_MS)
    await listenCall($)
  } catch {
    // 見られないときは、今までどおり声の言葉が届いたときに聞き始める
  }
}

// 通話の声を聞き始める（声の通話の言葉が届いたとき・通話中と分かったとき）。通話が終わって15分たつと、自分で止まる
let earStarting = false
async function listenCall($: Dollar): Promise<void> {
  if (ear !== undefined || earStarting || Date.now() - earFailedAt < EAR_RETRY_MS) return
  earStarting = true
  const bin = await earBin($).finally(() => {
    earStarting = false
  })
  const direct = bin !== undefined
  const stream = $.process.spawn({
    argv:
      bin !== undefined
        ? [bin, 'listen']
        : [FFMPEG, '-nostdin', '-hide_banner', '-loglevel', 'info', '-f', 'avfoundation', '-i', EAR_IN, '-af', EAR_FILTER, '-f', 'null', '-'],
  })
  ear = stream
  quietFrames = 0
  void update($, earView, (): EarView => ({ state: 'wait', note: '', at: clock(), heard: false, direct }))
  void earLog($, W().earLogStart(direct ? 'aichan-ear' : EAR_IN))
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
              if (Date.now() - aliveAt > 60 * 1000) {
                aliveAt = Date.now()
                void keepCall($)
              }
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
          const note = (errText.trim() || why || W().earStopped).replace(/\s+/g, ' ').slice(0, 160)
          await update($, earView, (): EarView => ({ state: 'fail', note, at: clock(), heard: false, direct }))
          await earLog($, W().earLogFail(note))
        } else {
          await update($, earView, (x): EarView => ({ ...x, state: 'off', at: clock() }))
          await earLog($, W().earLogOff)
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
  'mcp__aichan-koe__check',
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

// 声のお願いの案内（RULE）・作業の途中の声の案内（MIDWAY）・止めるときの文は、窓の言葉で渡す（hooks/lang.ts）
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
  // 0.16.0：英語の「Summary」・ヒンディー語の「सारांश」も見る（窓の言葉を変えたとき）
  const at = lines.findIndex(x => /^(\*\*)?(まとめ|決まったこと|Summary|सारांश)(\*\*)?[：:]?$/i.test(x))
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
      out[out.length - 1] = `${out[out.length - 1]}${W().po}${plain(sub[1] ?? '')}${W().pc}`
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
      return s('description') || W().cmd
    case 'Read':
      return W().read(base(s('file_path')))
    case 'Edit':
    case 'Write':
    case 'NotebookEdit':
      return W().write(base(s('file_path') || s('notebook_path')))
    case 'Grep':
    case 'Glob':
      return W().find
    case 'WebSearch':
    case 'WebFetch':
      return W().web
    case 'Agent':
      return W().agent
    case 'AskUserQuestion':
      return W().ask
    case 'ToolSearch':
    case 'Skill':
      return W().tools
    case 'SendMessage':
      return W().send
  }
  if (name === 'mcp__ccd_turn__wrap_up') return W().wrap
  if (name === CHECK_TOOL) return W().checking(s('name') || 'list')
  if (name.startsWith('mcp__ccd_')) return undefined
  if (name.includes('Claude_Browser') || name.includes('claude-in-chrome')) return W().browser
  if (name.includes('cp2p')) return W().cp2p

  return W().work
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
    $.ui.toast(W().toastLeft(left))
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
function resetText(w: Week, t: Words): string {
  if (w.resetsAt === undefined) return ''
  const r = new Date(w.resetsAt)
  if (Number.isNaN(r.getTime())) return ''
  const day = Math.min(7, Math.max(1, Math.floor((Date.now() - (r.getTime() - 7 * DAY_MS)) / DAY_MS) + 1))

  return t.reset(r, day)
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
    await update($, listen, (x): Listen => ({ ...x, gate: '', draft: '', field: x.field + 1, note: W().noteRun }))
    void submitAs($, W().runText(t), W().runConsent)
    return
  }
  await update($, listen, (x): Listen => ({ ...x, draft: '', field: x.field + 1, note: W().noteSent }))
  // consent は、窓で押した・Enter を押したそのときに送るので、使う人の言葉として会話に入る
  void submitAs($, t, W().sentConsent)
}

function submitAs($: Dollar, text: string, consent: string): Promise<void> {
  return $.prompt.submit({ text, asUser: true, consent }).then(
    () => undefined,
    () => undefined,
  )
}

function wrong($: Dollar): void {
  void submitAs($, W().wrongText, W().wrongConsent)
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

// 家のフォルダ（確かめの表 ~/.claude/aichan-koe/checks.json の置き場）。printenv で読み、だめなら記録のファイルの場所から読む
let home: string | undefined
async function homeDir($: Dollar): Promise<string> {
  if (home !== undefined) return home
  try {
    const h = (await $.process.run(['/usr/bin/printenv', 'HOME'], { timeoutMs: 3000 })).stdout.trim()
    if (h.startsWith('/')) {
      home = h
      return h
    }
  } catch {
    // 下の読み方へ
  }
  try {
    const p = (await $.session.info()).transcriptPath
    const i = p.indexOf('/.claude/')
    if (i > 0) {
      home = p.slice(0, i)
      return home
    }
  } catch {
    // 読めない
  }

  return ''
}

// 圧縮の回数（会話の番号ごと）。新しい SQUEEZE_KEEP 件だけ残す
type Compacts = Record<string, { n: number; t: number }>
let squeezeNote: number | undefined

async function loadCompacts($: Dollar): Promise<Compacts> {
  const x = await $.store.get('compacts')

  return typeof x === 'object' && x !== null && !Array.isArray(x) ? (x as Compacts) : {}
}

async function saveCount($: Dollar, id: string, n: number): Promise<void> {
  const all = await loadCompacts($)
  all[id] = { n, t: Date.now() }
  const keep = Object.entries(all)
    .sort((a, b) => b[1].t - a[1].t)
    .slice(0, SQUEEZE_KEEP)
  await $.store.set('compacts', Object.fromEntries(keep))
}

// 記録のファイルの圧縮の印（compact_boundary の行）を数える。mod を入れる前の圧縮も数えるため、会話ごとに最初の1回だけ
const BOUNDARY = '"subtype":"compact_boundary"'
const CHUNK = 4 * 1024 * 1024
async function countInTranscript($: Dollar): Promise<number> {
  const path = (await $.session.info()).transcriptPath
  if (path === '') return 0
  const { size } = await $.fs.stat(path)
  let n = 0
  let carry = ''
  for (let off = 0; off < size; off += CHUNK) {
    const buf = carry + (await $.fs.read(path, { offset: off, length: CHUNK }))
    for (let i = buf.indexOf(BOUNDARY); i >= 0; i = buf.indexOf(BOUNDARY, i + BOUNDARY.length)) n++
    // 区切りにまたがった印も数える（のこす長さは印より1字短いので、同じ印を2回数えない）
    carry = buf.slice(-(BOUNDARY.length - 1))
  }

  return n
}

async function loadSqueeze($: Dollar): Promise<void> {
  try {
    const id = await myId($)
    if (id === undefined) return
    let n = (await loadCompacts($))[id]?.n
    if (n === undefined) {
      n = await countInTranscript($).catch(() => 0)
      await saveCount($, id, n)
    }
    const got = n
    await update($, squeeze, (): Squeeze => ({ n: got }))
  } catch {
    // 数えられないときは、今の数のまま
  }
}

async function addSqueeze($: Dollar): Promise<void> {
  const n = (await read($, squeeze)).n + 1
  await update($, squeeze, (): Squeeze => ({ n }))
  const id = await myId($)
  if (id !== undefined) await saveCount($, id, n).catch(() => undefined)
  if (n > SQUEEZE_LIMIT) {
    // 次のお願いのときに1回だけ、Claude に引き継ぎ書を頼む
    squeezeNote = n
    $.ui.toast(W().squeezeToast(n))
  }
}

// 通話の始まりと最後の声の時刻（$.store の 'call'）と、上限（$.store の 'callLimit'・分）
// 始まりより後に Mac が立ち上がっていたら、その通話はもう切れているので「通話なし」とする（0.17.1・目印 aichan-koe-reboot-call-v1）。
// 20分以内にかけ直しても、次の声から新しい通話として数える
async function readCall($: Dollar): Promise<{ start: number; last: number }> {
  const x = (await $.store.get('call')) as { start?: unknown; last?: unknown } | undefined
  if (typeof x !== 'object' || x === null || typeof x.start !== 'number' || typeof x.last !== 'number') return { start: 0, last: 0 }
  if (x.start > 0 && x.start < (await bootMs($))) return { start: 0, last: 0 }

  return { start: x.start, last: x.last }
}

// Mac が立ち上がった時刻（ミリ秒）。読めないときは 0（今までどおり、20分のすき間だけで見分ける）。
// 時計が合わせ直されると立ち上がりの時刻も動くので、覚えずに毎回読む
async function bootMs($: Dollar): Promise<number> {
  try {
    const r = await $.process.run(['/usr/sbin/sysctl', '-n', 'kern.boottime'], { timeoutMs: 3000 })
    const sec = /\bsec\s*=\s*(\d+)/.exec(r.stdout)?.[1]

    return sec === undefined ? 0 : Number(sec) * 1000
  } catch {
    return 0
  }
}

async function readLimit($: Dollar): Promise<number> {
  const x = await $.store.get('callLimit')

  return typeof x === 'number' && Number.isInteger(x) && x >= 1 && x <= 600 ? x : CALL_LIMIT_MIN
}

async function showCall($: Dollar): Promise<void> {
  try {
    const c = await readCall($)
    const limit = await readLimit($)
    const at = await $.clock.now()
    await update($, callView, (): CallView => ({ ...c, limit, at }))
  } catch {
    // 読めないときは今の表示のまま
  }
}

// 通話の言葉が届いた：20分より長いすき間のあと（またははじめて）なら、そこを始まりにする
async function heardCall($: Dollar): Promise<void> {
  try {
    const now = await $.clock.now()
    const c = await readCall($)
    const start = c.start === 0 || now - c.last > CALL_GAP_MS ? now : c.start
    await $.store.set('call', { start, last: now })
    await showCall($)
  } catch {
    // 数えられなくても、声のお願いは止めない
  }
}

// 通話の声（BlackHole 2ch）が聞こえている間は、通話が続いているとして、最後の時刻を1分ごとに進める（始まりは変えない・通話でないときは何もしない）
let aliveAt = 0
async function keepCall($: Dollar): Promise<void> {
  try {
    const now = await $.clock.now()
    const c = await readCall($)
    if (c.start === 0 || now - c.last > CALL_GAP_MS) return
    await $.store.set('call', { start: c.start, last: now })
  } catch {
    // 次の声でまた
  }
}

// 窓の「通話をはじめから」：かけ直したときに、いまから数え直す
async function restartCall($: Dollar): Promise<void> {
  try {
    const now = await $.clock.now()
    await $.store.set('call', { start: now, last: now })
    await showCall($)
  } catch {
    // 次の声でまた数える
  }
}

// 通話の間は30秒ごとに窓を描き直す（残りの分を減らすため・20分声が来なければ1回描き直して消す）。通話でないときは何もしない
async function tickCall($: Dollar): Promise<void> {
  try {
    const c = await read($, callView)
    const now = await $.clock.now()
    if (c.last > 0 && c.at - c.last < CALL_GAP_MS) await update($, callView, (x): CallView => ({ ...x, at: now }))
  } catch {
    // 次の30秒でまた
  }
}

function hhmm(ms: number): string {
  return new Date(ms).toTimeString().slice(0, 5)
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
    void $.ui.open({ id: PANE, title: W().title }).catch(() => undefined)
  } catch {
    // 引きつげないときは、今までどおり /aichan-koko で決め直す
  }
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    // 通話の途中でクリアしたとき・読み直したときも、通話の残りを出し続ける（道具の登録が失敗しても動くように先に始める）
    $.clock.every(CALL_TICK_MS, () => {
      void tickCall($)
      if (paneSeen) void readOuts($)
      if (paneSeen) void watchCall($)
    })
    void readOuts($)
    void showCall($)
    await loadLang($)
    await registerCommands($)
    const t = W()
    await $.tool.register({
      name: 'memo',
      description: t.memoDesc,
      inputSchema: {
        type: 'object',
        properties: {
          action: { type: 'string', enum: ['add', 'remove', 'list'] },
          text: { type: 'string', description: t.memoTextDesc },
          id: { type: 'number', description: t.memoIdDesc },
        },
        required: ['action'],
      },
      isDeferred: false,
    })
    // 確かめの道具の説明に、表にある名前を足す（表がなければ説明だけ）
    const names = await tableNames($, await homeDir($))
    await $.tool.register({
      name: 'check',
      description: names.length > 0 ? `${t.checkDesc} ${t.checkNames(names.join(', '))}` : t.checkDesc,
      inputSchema: {
        type: 'object',
        properties: {
          name: { type: 'string', description: t.checkNameDesc },
        },
      },
      isDeferred: false,
    })
    void loadSqueeze($)
    // 窓が自動で開くのは、/aichan-koko で決めた会話（企画会議）だけ（12/12 決定）。ほかは /aichan か、声のお願いが来たときに開く
    try {
      const home = await $.store.get('home')
      const me = await myId($)
      if (typeof home === 'string' && me !== undefined && home === me) void $.ui.open({ id: PANE, title: W().title }).catch(() => undefined)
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
      return { result: W().memoAdded(m) }
    }
    if (a.action === 'remove' && typeof a.id === 'number') {
      const id = a.id
      await update($, memo, (list): Memo[] => list.filter(m => m.id !== id))
      return { result: W().memoRemoved(id) }
    }
    const list = await read($, memo)

    return { result: list.length === 0 ? W().memoNone : list.map(m => W().memoItem(m)).join('\n') }
  })

  on('tool.run', { tool: CHECK_TOOL }, async ($, e) => {
    const a = e as unknown as { name?: unknown }
    const name = typeof a.name === 'string' ? a.name : undefined

    return { result: await runCheck($, W(), await homeDir($), name, Date.now()) }
  })

  // 圧縮の回数：本体の会話の圧縮が本当にできたときだけ +1（前もって作るだけの precompute と、止められた圧縮は数えない）。
  // next(e) のあとでまちがいを外へ出すと圧縮がもう一度動くので、このフックは投げない
  on('session.compact', async ($, e, next) => {
    const done = await next(e)
    if (e.agentId === undefined && e.trigger !== 'precompute' && done.skip === undefined) {
      try {
        await addSqueeze($)
      } catch {
        // 数えられなくても圧縮は止めない
      }
    }

    return done
  })

  on('session.measure', async ($, e, next) => {
    await measure($, e.context)
    await measureWeek($, e.rateLimits)

    return next(e)
  }).catch(($, e, next) => next(e))

  on('command.run', { command: 'aichan-koko' }, async $ => {
    const me = await myId($)
    if (me === undefined) return { text: W().kokoNoId }
    await $.store.set('home', me)
    await $.ui.open({ id: PANE, title: W().title })

    return { text: W().kokoSet(me.slice(0, 8)) }
  })

  // クリア（新しい空の会話にする）のときだけ引きつぐ。ほかの会話を開く（resume）・枝分かれ・巻き戻しでは引きつがない
  on('session.load', async ($, e, next) => {
    const before = await myId($)
    const done = await next(e)
    const fresh = e.id === undefined && (e.messages === undefined || e.messages.length === 0)
    if (fresh && before !== undefined && typeof done.id === 'string') await follow($, before, done.id)
    void loadSqueeze($)
    void showCall($)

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
    await $.ui.open({ id: PANE, title: W().title })
    void watchCall($)

    return { text: W().opened }
  })

  // 窓の言葉を選ぶ（0.16.0）。/aichan-lang ja・en・hi。言葉なしで打つと、いまの言葉と選び方を出す
  on('command.run', { command: 'aichan-lang' }, async ($, e) => {
    await syncLang($)
    const want = toLang(e.args)
    if (want === undefined) return { text: W().langNow(NAME[lang]) }
    await $.store.set('lang', want)
    lang = want
    await update($, langView, (): Lang => want)
    await registerCommands($).catch(() => undefined)
    void $.ui.open({ id: PANE, title: W().title }).catch(() => undefined)

    return { text: W().langSet }
  })

  // 通話の上限の長さ（分）を決める（0.17.0）。/aichan-call 180。数なしで、いまの長さを出す
  on('command.run', { command: 'aichan-call' }, async ($, e) => {
    await syncLang($)
    const raw = (e.args ?? '').trim()
    if (raw === '') return { text: W().callNow(await readLimit($)) }
    const n = Number(raw.replace(/分|minutes?|mins?|मिनट/gi, '').trim())
    if (!Number.isInteger(n) || n < 1 || n > 600) return { text: W().callBad }
    await $.store.set('callLimit', n)
    await showCall($)

    return { text: W().callSet(n) }
  })

  // 読み上げは 12/13 に外した（Claude と通話で直接話すため）。コマンドは窓を開くだけにする
  on('command.run', { command: 'aichan-koe' }, async $ => {
    await $.ui.open({ id: PANE, title: W().title })
    void watchCall($)

    return { text: W().koeOpened }
  })

  // 使う人が話しかけたら、読んでいる途中の声は止める
  on('prompt.submit', async ($, e0, next) => {
    const sq = squeezeNote
    squeezeNote = undefined
    const e = sq === undefined ? e0 : { ...e0, context: [...(e0.context ?? []), W().squeezeNote(sq)] }
    const kind = e.origin.kind
    const voice = PERSON.has(kind) && fromCall(e.text)
    await trace($, e, voice)
    // 窓のボタンが送った言葉は、ボタンの側で止めを決めた。知らせ・ほかの会話・予約は、止めを変えない
    if (!PERSON.has(kind)) return next(e)
    await syncLang($)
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
    void readOuts($)
    if (voice) {
      // 通話の残り時間を数える（0.17.0）
      await heardCall($)
      callUntil = Date.now() + CALL_QUIET_MS
      // 通話の声（BlackHole 2ch）に合わせて口を動かすため、通話の間だけ聞く
      void listenCall($).catch(() => undefined)
    } else if (paneSeen) void watchCall($)
    // 声の「はい」「オッケー」では始めない。始めるのは窓の「決定事項を実行する」だけ
    if (voice) {
      // 作業の途中に届いた声は、止めをかけない（決定事項を実行している作業を止めないため）。新しいお願いなら確かめる
      if (e.turnId !== undefined) return next({ ...e, context: [...(e.context ?? []), W().midway] })
      await note($, { gate: body.slice(0, 200) || W().voiceReq, note: '' })
      // 決定欄とボタンが見えるように、窓を開く
      void $.ui.open({ id: PANE, title: W().title }).catch(() => undefined)
      return next({ ...e, context: [...(e.context ?? []), W().rule] })
    }
    // 文字で打ったお願いは、使う人が見てから送ったので待たない
    if (l.gate !== '') await note($, { gate: '' })

    return next(e)
  }).catch(($, e, next) => next(e))

  on('turn.start', async ($, e, next) => {
    if (e.agentId === undefined) {
      await syncLang($)
      await update($, view, (v): View => ({ ...v, mood: 'thinking', doing: W().thinking }))
    }

    return next(e)
  }).catch(($, e, next) => next(e))

  on('tool.call', async ($, e, next) => {
    if (e.agentId !== undefined) return next(e)
    const name: string = e.tool
    const a = e as unknown as Record<string, unknown>
    if (!isFree(name) && !readOnlyCall(name, a) && (await read($, listen)).gate !== '') {
      const ssh = name === 'Bash' && typeof a.command === 'string' && /(^|[\s;|&(])ssh\s/.test(a.command)
      return { deny: ssh ? `${W().deny}${lang === 'ja' ? '' : ' '}${W().denySsh}` : W().deny }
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
      await update($, view, (v): View => ({ ...v, mood: 'idle', doing: W().waiting }))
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
          note: W().noteSummary,
        }))
      }
    } else {
      await update($, view, (v): View => ({
        ...v,
        mood: 'idle',
        doing: e.reason === 'aborted' ? W().stopped : W().failed,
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
    paneSeen = true
    const outs = await read($, outView)
    const picks = pickable(outs.list)
    const nowOut = picks.find(o => o.now)
    const Select = 'Select' in els ? els.Select : undefined
    // 通話の声が来ている間は、会話の様子にかかわらず話している顔で口を開け閉めする
    const face: Mood = e2.state === 'talk' ? 'talking' : v.mood
    const pic = await picture($, face, Svg !== undefined ? 'svg' : 'png', face === 'talking' && !open)
    const r = await read($, room)
    const sq = await read($, squeeze)
    const call = await read($, callView)
    // 描くときは時計を読まない（描いた時刻 at は、声・ボタン・30秒ごとの見直しで進める）
    const nowMs = call.at
    const callOn = call.last > 0 && nowMs - call.last < CALL_GAP_MS
    const callLeft = Math.ceil((call.limit * 60000 - (nowMs - call.start)) / 60000)
    const callShown = Math.max(0, Math.min(call.limit, callLeft))
    const callColor = callLeft <= 1 ? 'red' : callLeft <= 10 ? 'yellow' : undefined
    const w = await read($, week)
    const memos = await read($, memo)
    const Progress = 'Progress' in els ? els.Progress : undefined
    const steps = v.plan.slice(0, 9)
    // 窓の言葉（初めは日本語）。前に出した決まった様子の文も、いまの言葉で出す
    const L: Lang = toLang(await read($, langView)) ?? 'ja'
    const t = WORDS[L]
    const doing = restate(v.doing, L)

    return (
      <Box flexDirection="column" gap={1}>
        {callOn && Progress !== undefined && (
          <Progress
            label={t.callLabel}
            value={callShown}
            max={call.limit}
            valueText={t.callLeft(callShown, call.limit)}
            color={callColor}
          />
        )}
        {callOn && Progress === undefined && <Text color={callColor}>{t.callLine(callShown, call.limit)}</Text>}
        {callOn && <Text dimColor>{t.callSince(hhmm(call.start))}</Text>}
        {callOn && callLeft <= 1 && callLeft > 0 && (
          <Text bold color="red">
            {t.callSoon}
          </Text>
        )}
        {callOn && callLeft <= 0 && (
          <Text bold color="red">
            {t.callOver}
          </Text>
        )}
        {callOn && (
          <Box flexDirection="row" gap={1}>
            <Button key="call-restart" label={t.callRestart} onPress={() => void restartCall($)} />
          </Box>
        )}
        {w.percent !== undefined && Progress !== undefined && (
          <Progress
            label={t.weekLabel}
            value={Math.min(100, w.percent)}
            max={100}
            valueText={t.weekUsed(w.percent)}
            color={w.percent >= 90 ? 'red' : undefined}
          />
        )}
        {w.percent !== undefined && Progress === undefined && <Text>{t.weekLine(w.percent)}</Text>}
        {w.percent !== undefined && (
          <Text dimColor>
            {resetText(w, t)}
            {w.at !== undefined ? t.weekRead(w.at) : ''}
          </Text>
        )}
        {w.percent === undefined && <Text dimColor>{t.weekNone}</Text>}
        {r.left !== undefined && Progress !== undefined && (
          <Progress
            label={t.roomLabel}
            value={r.left}
            max={100}
            valueText={t.roomLeft(r.left)}
            color={r.left < WARN_LEFT ? 'red' : undefined}
          />
        )}
        {r.left !== undefined && Progress === undefined && <Text>{t.roomLine(r.left)}</Text>}
        {r.left === undefined && <Text dimColor>{t.roomNone}</Text>}
        {r.left !== undefined && r.left < WARN_LEFT && (
          <Text bold color="red">
            {t.roomWarn(WARN_LEFT)}
          </Text>
        )}
        <Text dimColor={sq.n <= SQUEEZE_LIMIT}>{t.squeezeLine(sq.n)}</Text>
        {sq.n > SQUEEZE_LIMIT && (
          <Text bold color="red">
            {t.squeezeWarn(sq.n)}
          </Text>
        )}
        {pic !== undefined && Svg !== undefined && <Svg source={pic} width={240} alt={t.alt} />}
        {pic !== undefined && Svg === undefined && Image !== undefined && (
          <Image source={{ png: pic }} columns={30} rows={14} alt={t.alt} />
        )}
        {e2.state === 'talk' && <Text color="green">{t.earTalk}</Text>}
        {e2.state === 'wait' && e2.heard && <Text dimColor>{t.earWait(e2.at)}</Text>}
        {e2.state === 'wait' && !e2.heard && (
          <Text dimColor>{t.earWaitNone(e2.at, e2.direct)}</Text>
        )}
        {e2.state === 'fail' && (
          <Text color="red">{t.earFail(e2.at, e2.note)}</Text>
        )}
        {Select !== undefined && picks.length > 0 && (
          <Select
            key="out"
            label={t.outLabel}
            options={picks.map(o => ({ value: o.uid, label: o.name }))}
            value={nowOut?.uid}
            onSelect={uid => void pickOut($, uid)}
          />
        )}
        {nowOut?.kind === 'aggregate' && <Text dimColor>{t.outNoVolume}</Text>}
        {outs.err !== '' && <Text color="red">{t.outFail(outs.err)}</Text>}
        {l.gate !== '' && (
          <Box flexDirection="column" borderStyle="round" paddingX={1}>
            <Text bold>{t.gateHead}</Text>
            <Text>{l.gate}</Text>
            <Text dimColor>{t.gateHelp}</Text>
            <Text dimColor>{t.gateRead}</Text>
            <Box flexDirection="row" gap={1}>
              <Button key="wrong" label={t.wrong} onPress={() => wrong($)} />
            </Box>
          </Box>
        )}
        <Text bold>{doing}</Text>
        {steps.length > 0 && (
          <Box flexDirection="column">
            {steps.map(s => (
              <Text dimColor={s.status === 'completed'} bold={s.status === 'in_progress'}>
                {s.status === 'completed' ? t.done : s.status === 'in_progress' ? t.now : t.todo}
                {s.content}
              </Text>
            ))}
          </Box>
        )}
        {memos.length > 0 && (
          <Box flexDirection="column" borderStyle="round" paddingX={1}>
            <Text bold>{t.memoHead}</Text>
            {memos.map(m => (
              <Text>
                {m.id}. {m.text}
                {t.po}
                {m.at}
                {t.pc}
              </Text>
            ))}
          </Box>
        )}
        <Text bold>{t.decisionHead}</Text>
        {Input !== undefined && (
          <Input
            key={`in-${l.field}`}
            placeholder={t.placeholder}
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
          <Button key="send" variant="primary" label={t.runLabel} onPress={() => send($, typed)} />
        </Box>
        {l.note !== '' && <Text dimColor>{l.note}</Text>}
      </Box>
    )
  })
}
