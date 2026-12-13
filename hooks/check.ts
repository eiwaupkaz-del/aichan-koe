// 確かめ専用の道具 mcp__aichan-koe__check（0.17.0・12/13 企画会議の決定：案1）
// 声のお願いの間も止めない、決まった形の、読むだけの確かめ。Claude は表の「名前」だけを渡す（中身は変えられない）。
// 表は mod の外の ~/.claude/aichan-koe/checks.json（家の機械の名前や番号を GitHub に出さないため）。毎回読み直す。
// ssh はシェルを通さずに動かす。パスワードは聞かない（BatchMode）・15秒で止める・答えは 2000 字まで。
// 本番のサーバーは表に入れても動かさない（名前と行き先に cp2p が入るもの・ssh -G cp2p と同じ行き先）。
import type { EngineInterface } from 'claude-code'

import type { Words } from './lang'

type Dollar = EngineInterface

export type CheckEntry = { host: string; run: string; key?: string; about?: string }
// quiet：match で始まる名前は、hours（"HH:MM-HH:MM"）の間は動かさず say を返す。utcOffset（"+09:00"）があれば、その時間で見る
export type Quiet = { match: string; hours: string[]; utcOffset?: string; say?: string }
export type CheckTable = { checks: Record<string, CheckEntry>; quiet?: Quiet }

export const TABLE = '.claude/aichan-koe/checks.json'
export const SHOWN_TABLE = `~/${TABLE}`
const SSH = '/usr/bin/ssh'
export const RUN_MS = 15 * 1000
const OUT_MAX = 2000
const NAME_RE = /^[a-z0-9][a-z0-9._-]{0,40}$/
// 行き先：ssh の印（- で始まる）・空白・; | & などは入れられない
const HOST_RE = /^[A-Za-z0-9][A-Za-z0-9._@-]{0,120}$/
const KEY_RE = /^(~\/|\/)[A-Za-z0-9._/-]{1,200}$/
const HOUR_RE = /^([01]\d|2[0-3]):([0-5]\d)-([01]\d|2[0-3]):([0-5]\d)$/
const OFFSET_RE = /^([+-])([01]\d):([0-5]\d)$/
// 本番のサーバー：コードで決める（表では変えられない）
const NEVER_RE = /cp2p/i
const NEVER_ALIAS = 'cp2p'

function str(x: unknown): x is string {
  return typeof x === 'string'
}

// 表を読む。形がちがうときは undefined
export function parseTable(text: string): CheckTable | undefined {
  let raw: unknown
  try {
    raw = JSON.parse(text)
  } catch {
    return undefined
  }
  if (typeof raw !== 'object' || raw === null) return undefined
  const r = raw as Record<string, unknown>
  if (typeof r.checks !== 'object' || r.checks === null || Array.isArray(r.checks)) return undefined
  const checks: Record<string, CheckEntry> = {}
  for (const [name, v] of Object.entries(r.checks as Record<string, unknown>)) {
    if (typeof v !== 'object' || v === null) continue
    const e = v as Record<string, unknown>
    checks[name] = {
      host: str(e.host) ? e.host : '',
      run: str(e.run) ? e.run : '',
      ...(str(e.key) ? { key: e.key } : {}),
      ...(str(e.about) ? { about: e.about } : {}),
    }
  }
  const table: CheckTable = { checks }
  const q = r.quiet as Record<string, unknown> | undefined
  if (typeof q === 'object' && q !== null && str(q.match) && Array.isArray(q.hours)) {
    table.quiet = {
      match: q.match,
      hours: q.hours.filter(str),
      ...(str(q.utcOffset) ? { utcOffset: q.utcOffset } : {}),
      ...(str(q.say) ? { say: q.say } : {}),
    }
  }

  return table
}

// 表の1行が決まりに合うか
export function goodEntry(name: string, e: CheckEntry): boolean {
  if (!NAME_RE.test(name)) return false
  if (!HOST_RE.test(e.host)) return false
  if (e.run.trim() === '' || e.run.length > 1000 || e.run.includes('\0')) return false
  if (e.key !== undefined && (!KEY_RE.test(e.key) || e.key.includes('..'))) return false

  return true
}

// 1日の中の分（utcOffset があればその時間・なければこの Mac の時間）
function minuteOfDay(nowMs: number, utcOffset: string | undefined): number {
  const m = utcOffset !== undefined ? OFFSET_RE.exec(utcOffset) : null
  if (m !== null) {
    const off = (m[1] === '-' ? -1 : 1) * (Number(m[2]) * 60 + Number(m[3]))
    const utc = Math.floor(nowMs / 60000)

    return (((utc + off) % 1440) + 1440) % 1440
  }
  const d = new Date(nowMs)

  return d.getHours() * 60 + d.getMinutes()
}

// いまは見ない時間か（始まりは入る・終わりは入らない・夜をまたぐ形もよい）
export function quietNow(q: Quiet | undefined, name: string, nowMs: number): boolean {
  if (q === undefined || q.match === '' || !name.startsWith(q.match)) return false
  const now = minuteOfDay(nowMs, q.utcOffset)
  for (const h of q.hours) {
    const m = HOUR_RE.exec(h)
    if (m === null) continue
    const from = Number(m[1]) * 60 + Number(m[2])
    const to = Number(m[3]) * 60 + Number(m[4])
    if (from <= to ? now >= from && now < to : now >= from || now < to) return true
  }

  return false
}

// ssh の引数（シェルを通さない・パスワードを聞かない・ほかのつなぎをしない）
export function sshArgv(e: CheckEntry, home: string): string[] {
  const key = e.key === undefined ? [] : ['-i', e.key.startsWith('~/') ? `${home}/${e.key.slice(2)}` : e.key, '-o', 'IdentitiesOnly=yes']

  return [
    SSH,
    '-n',
    '-T',
    '-a',
    '-x',
    '-o', 'BatchMode=yes',
    '-o', 'ConnectTimeout=5',
    '-o', 'LogLevel=ERROR',
    '-o', 'PermitLocalCommand=no',
    '-o', 'ClearAllForwardings=yes',
    ...key,
    '--',
    e.host,
    e.run,
  ]
}

// ssh の設定から、本当の行き先（hostname）を読む
async function whereTo($: Dollar, host: string): Promise<string> {
  try {
    const r = await $.process.run([SSH, '-G', '--', host], { timeoutMs: 5000 })
    const m = /^hostname\s+(\S+)/m.exec(r.stdout)

    return m?.[1] ?? ''
  } catch {
    return ''
  }
}

// 本番のサーバーか（名前・本当の行き先・ssh -G cp2p と同じ行き先）
export async function isNever($: Dollar, host: string): Promise<boolean> {
  if (NEVER_RE.test(host)) return true
  const to = await whereTo($, host)
  if (to === '' || NEVER_RE.test(to)) return true
  const prod = await whereTo($, NEVER_ALIAS)
  // cp2p という呼び名がない Mac では、ssh -G は cp2p そのものを返す（上で止まる）
  if (prod !== '' && prod !== NEVER_ALIAS && prod === to) return true

  return false
}

function clip(text: string): string {
  const t = text.replace(/\r/g, '').replace(/\n{3,}/g, '\n\n').trim()

  return t.length > OUT_MAX ? `${t.slice(0, OUT_MAX)}…` : t
}

// 道具の答え（文）。name なし・list なら一覧
export async function runCheck($: Dollar, t: Words, home: string, name: string | undefined, nowMs: number): Promise<string> {
  let text: string
  try {
    text = await $.fs.read(`${home}/${TABLE}`)
  } catch {
    return t.checkNoTable(SHOWN_TABLE)
  }
  const table = parseTable(text)
  if (table === undefined) return t.checkBadTable(SHOWN_TABLE)
  const names = Object.keys(table.checks).sort()
  const want = (name ?? '').trim()
  if (want === '' || want === 'list') {
    return t.checkList(names.map(n => `${n}${table.checks[n]?.about !== undefined ? `：${table.checks[n]?.about ?? ''}` : ''}`).join('\n'))
  }
  if (!Object.hasOwn(table.checks, want)) return t.checkUnknown(want)
  const e = table.checks[want]
  if (e === undefined || !goodEntry(want, e)) return t.checkBadEntry(want)
  if (quietNow(table.quiet, want, nowMs)) return table.quiet?.say ?? t.checkQuiet
  if (await isNever($, e.host)) return t.checkNever(want)
  const began = Date.now()
  try {
    const r = await $.process.run(sshArgv(e, home), { timeoutMs: RUN_MS })
    const out = clip(r.exitCode === 0 ? r.stdout || r.stderr : `${r.stdout}\n${r.stderr}`)

    return t.checkResult(want, r.exitCode, out)
  } catch (err) {
    const why = err instanceof Error ? err.message : String(err)
    // 時間切れ：15秒たって止められた（わけの文の形はしくみの版で変わるので、たった時間でも見る）
    if (Date.now() - began >= RUN_MS - 500 || /timed? ?out|timeout/i.test(why)) return t.checkTimeout(want)

    return t.checkFail(want, clip(why).slice(0, 200))
  }
}

// 道具の説明に足す、使える名前の一覧（表がないときは空）
export async function tableNames($: Dollar, home: string): Promise<string[]> {
  try {
    const table = parseTable(await $.fs.read(`${home}/${TABLE}`))

    return table === undefined ? [] : Object.keys(table.checks).sort()
  } catch {
    return []
  }
}
