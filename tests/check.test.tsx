import { expect, test } from 'claude-code/testing'

import { goodEntry, parseTable, quietNow, sshArgv } from '../hooks/check'

// 0.17.0（12/13 企画会議の決定・案1）：確かめ専用の道具。表の名前だけで、決まった形の読むだけの確かめを動かす

const HOME = '/Users/test'
const TABLE_PATH = `${HOME}/.claude/aichan-koe/checks.json`
const TABLE = {
  checks: {
    'win-version': { host: 'win', run: 'cmd /c ver', about: 'Windows の版' },
    'live-8787': { host: 'me@192.0.2.10', key: '~/.ssh/live', run: "curl -s -o /dev/null -w '%{http_code}' http://127.0.0.1:8787/" },
    'prod-a': { host: 'cp2p', run: 'uptime' },
    'prod-b': { host: 'prod', run: 'uptime' },
    'bad-host': { host: '-oProxyCommand=sh', run: 'uptime' },
    'bad-key': { host: 'win', key: '~/../../etc/x', run: 'uptime' },
  },
}
const ALL_DAY = { match: 'live-', hours: ['00:00-12:00', '12:00-00:00'], say: '番組の時間なので Live は見ません' }
const said = (text: string) => ({ text, wait: false, origin: { kind: 'sdk' as const } })
const VOICE = 'Spoken on a voice call, by a caller: Windows の版を見て'
const check = (name?: string) => ({ tool: 'mcp__aichan-koe__check', ...(name !== undefined ? { name } : {}) }) as never
const text = (r: unknown): string => {
  const x = r as { result?: unknown; deny?: string }

  return typeof x.result === 'string' ? x.result : JSON.stringify(x)
}

type Run = { argv: readonly string[]; init?: { timeoutMs?: number } }
type Body = Extract<Parameters<typeof test>[1], (...a: never[]) => unknown>
function engine(on: Parameters<Body>[1], table: unknown, opts: { fail?: Error } = {}): Run[] {
  const runs: Run[] = []
  on('store.get', () => ({ value: undefined }))
  on('fs.write', () => ({ value: { version: 1 } }) as never)
  on('prompt.submit', (_, e) => ({ text: e.text }))
  on('fs.read', (_, e) => {
    if (e.path !== TABLE_PATH || table === undefined) throw new Error('ENOENT')

    return { value: typeof table === 'string' ? table : JSON.stringify(table) }
  })
  on('process.run', (_, e) => {
    runs.push({ argv: e.argv, ...(e.init !== undefined ? { init: e.init } : {}) })
    const argv = e.argv
    if (argv[0] === '/usr/bin/printenv') return { value: { exitCode: 0, stdout: `${HOME}\n`, stderr: '' } } as never
    if (argv[1] === '-G') {
      const host = argv[3] ?? ''
      const to = host === 'win' ? '198.51.100.7' : host === 'cp2p' || host === 'prod' ? '203.0.113.9' : host.split('@').pop()
      return { value: { exitCode: 0, stdout: `user x\nhostname ${to}\nport 22\n`, stderr: '' } } as never
    }
    if (opts.fail !== undefined) throw opts.fail

    return { value: { exitCode: 0, stdout: 'Microsoft Windows [Version 10.0.26300.10251]\r\n', stderr: '' } } as never
  })

  return runs
}

test('確かめ：表の名前で ssh をシェルなしで動かし、答えを文で返す', async ($, on) => {
  const runs = engine(on, TABLE)
  const r = text(await $.tool.call(check('win-version')))
  expect(r).toContain('win-version（終わりの番号 0）')
  expect(r).toContain('10.0.26300.10251')
  expect(r).not.toContain('\r')
  const ssh = runs.find(x => x.argv[0] === '/usr/bin/ssh' && x.argv[1] !== '-G')
  expect(ssh).toBeDefined()
  const argv = ssh?.argv ?? []
  // パスワードを聞かない・ほかのつなぎをしない・印の終わり（--）のあとに行き先と中身
  expect(argv).toContain('BatchMode=yes')
  expect(argv).toContain('ClearAllForwardings=yes')
  expect(argv.slice(-3)).toEqual(['--', 'win', 'cmd /c ver'])
  expect(ssh?.init?.timeoutMs).toBe(15000)
})

test('確かめ：名前なし・list で一覧。表にない名前や、つないだ形は動かさない', async ($, on) => {
  const runs = engine(on, TABLE)
  const list = text(await $.tool.call(check()))
  expect(list).toContain('使える確かめ')
  expect(list).toContain('win-version：Windows の版')
  expect(text(await $.tool.call(check('list')))).toContain('live-8787')
  expect(text(await $.tool.call(check('win-version; rm -rf ~')))).toContain('表にありません')
  expect(text(await $.tool.call(check('__proto__')))).toContain('表にありません')
  expect(runs.filter(x => x.argv[0] === '/usr/bin/ssh' && x.argv[1] !== '-G').length).toBe(0)
})

test('確かめ：本番のサーバー（cp2p・cp2p と同じ行き先）は表に入れても動かさない', async ($, on) => {
  const runs = engine(on, TABLE)
  expect(text(await $.tool.call(check('prod-a')))).toContain('本番のサーバー')
  expect(text(await $.tool.call(check('prod-b')))).toContain('本番のサーバー')
  expect(runs.filter(x => x.argv[0] === '/usr/bin/ssh' && x.argv[1] !== '-G').length).toBe(0)
})

test('確かめ：決まりに合わない行（ssh の印で始まる行き先・.. の鍵）は動かさない', async ($, on) => {
  const runs = engine(on, TABLE)
  expect(text(await $.tool.call(check('bad-host')))).toContain('決まりに合わない')
  expect(text(await $.tool.call(check('bad-key')))).toContain('決まりに合わない')
  expect(runs.filter(x => x.argv[0] === '/usr/bin/ssh').length).toBe(0)
})

test('確かめ：見ない時間（番組の時間）は live- を断り、ほかは通す', async ($, on) => {
  const runs = engine(on, { ...TABLE, quiet: ALL_DAY })
  expect(text(await $.tool.call(check('live-8787')))).toBe('番組の時間なので Live は見ません')
  expect(runs.filter(x => x.argv[0] === '/usr/bin/ssh').length).toBe(0)
  expect(text(await $.tool.call(check('win-version')))).toContain('終わりの番号 0')
})

test('確かめ：表がない・形がちがう・時間切れのときは、わけを文で返す', async ($, on) => {
  engine(on, undefined)
  expect(text(await $.tool.call(check('win-version')))).toContain('確かめの表がありません（~/.claude/aichan-koe/checks.json）')
})

test('確かめ：表の JSON がこわれているとき', async ($, on) => {
  engine(on, '{ checks: ')
  expect(text(await $.tool.call(check('win-version')))).toContain('確かめの表が読めません')
})

test('確かめ：ssh を動かせなかったときは、わけを短く返す', async ($, on) => {
  engine(on, TABLE, { fail: new Error('ssh を動かせない') })
  expect(text(await $.tool.call(check('win-version')))).toContain('「win-version」を動かせませんでした')
})

test('声のお願いの間：確かめの道具は止めず、ssh のコマンドは止めて道具を教える', async ($, on) => {
  engine(on, TABLE)
  await $.prompt.submit(said(VOICE))
  const ok = await $.tool.call(check('win-version'))
  expect((ok as { deny?: string }).deny).toBeUndefined()
  expect(text(ok)).toContain('終わりの番号 0')
  const ssh = await $.tool.call({ tool: 'Bash', command: 'ssh win "cmd /c ver"', description: 'x' } as never)
  expect((ssh as { deny?: string }).deny ?? '').toContain('mcp__aichan-koe__check')
  const other = await $.tool.call({ tool: 'Bash', command: 'touch /tmp/x', description: 'x' } as never)
  expect((other as { deny?: string }).deny ?? '').not.toContain('mcp__aichan-koe__check')
})

test('確かめの部品：時間の見分け（UTC+9 で見る・夜をまたぐ形）と鍵の置き場', () => {
  const q = { match: 'live-', hours: ['05:30-07:30', '13:30-15:20', '23:00-01:00'], utcOffset: '+09:00' }
  const jst = (h: number, m: number): number => Date.UTC(2026, 11, 13, h - 9, m)
  expect(quietNow(q, 'live-8787', jst(6, 0))).toBe(true)
  expect(quietNow(q, 'live-8787', jst(7, 30))).toBe(false)
  expect(quietNow(q, 'live-8787', jst(15, 19))).toBe(true)
  expect(quietNow(q, 'live-8787', jst(15, 20))).toBe(false)
  expect(quietNow(q, 'live-8787', jst(0, 30))).toBe(true)
  expect(quietNow(q, 'win-version', jst(6, 0))).toBe(false)
  const t = parseTable(JSON.stringify(TABLE))
  expect(t).toBeDefined()
  const live = t?.checks['live-8787']
  expect(live !== undefined && goodEntry('live-8787', live)).toBe(true)
  expect(sshArgv(live ?? { host: '', run: '' }, HOME)).toContain(`${HOME}/.ssh/live`)
  expect(goodEntry('Bad Name', { host: 'win', run: 'x' })).toBe(false)
  expect(goodEntry('ok', { host: 'win host', run: 'x' })).toBe(false)
  expect(goodEntry('ok', { host: 'win', run: '' })).toBe(false)
})
