import { expect, mock, test } from 'claude-code/testing'

import { EAR_APP, isCalling } from '../hooks/ear'

// 0.18.1（12/14 使う人「口パクしません」）：文字でやりとりしている間も、通話中なら声を聞いて口を動かす。
// 0.18.0 は声の言葉が届いたときだけ聞き始め、15分で止まったので、そのあと文字だけにすると口が動かなかった

const HOME = '/Users/x'
const BIN = `${HOME}/${EAR_APP}`
const PANE = {
  plugin: 'aichan-koe',
  component: 'Pane',
  requestId: 'aichan',
  surface: 'desktop',
  props: {
    title: '愛ちゃん',
    isFocused: false,
    bodyColumns: 40,
    placement: 'dock',
    scroll: { offset: 0, bodyRows: 40 },
    view: {},
  },
} as const
const CALLING = JSON.stringify([
  { bundle: 'com.google.Chrome.helper', obj: 1, out: true, pid: 1 },
  { bundle: 'com.anthropic.claudefordesktop.helper', obj: 2, out: true, pid: 2 },
])
const IDLE = JSON.stringify([
  { bundle: 'com.google.Chrome.helper', obj: 1, out: true, pid: 1 },
  { bundle: 'com.anthropic.claudefordesktop.helper', obj: 2, out: false, pid: 2 },
])

type Body = Extract<Parameters<typeof test>[1], (...a: never[]) => unknown>
type Dollar = Parameters<Body>[0]
type On = Parameters<Body>[1]
function engine(on: On, o: { procs: string }) {
  const listens: string[][] = []
  let asked = 0
  mock.store(on)
  const clock = mock.clock(on, { now: Date.UTC(2026, 11, 14, 3, 30) })
  on('command.register', () => ({ value: { command: 'x' } }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('fs.write', () => ({ value: { version: 1 } }) as never)
  on('fs.stat', (_, e) => {
    if (e.path !== BIN) throw new Error('ENOENT')
    return { value: { size: 1 } } as never
  })
  on('prompt.submit', (_, e) => ({ text: e.text }))
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('process.run', (_, e) => {
    const argv = [...e.argv]
    if (argv[0] === '/usr/bin/printenv') return { value: { exitCode: 0, stdout: `${HOME}\n`, stderr: '' } } as never
    if (argv[0] === BIN && argv[1] === 'procs') {
      asked++
      return { value: { exitCode: 0, stdout: o.procs, stderr: '' } } as never
    }
    return { value: { exitCode: 0, stdout: '[]', stderr: '' } } as never
  })
  let end = (): void => undefined
  const ends = new Promise<void>(r => {
    end = r
  })
  on('process.spawn', async function* (_$: unknown, e: { argv: readonly string[] }) {
    listens.push([...e.argv])
    yield { stream: 'stdout' as const, text: 'RMS_level=-18.7\nRMS_level=-22.0\n' }
    await ends

    return { value: { code: 0, signal: null } }
  } as never)

  return { listens, clock, end: () => end(), asked: () => asked }
}
async function look($: Dollar): Promise<string> {
  const ui = await $.ui.mount(PANE)
  const all = JSON.stringify(await ui.find({ type: 'Box' }))
  await ui.unmount()

  return all
}
async function until($: Dollar, ok: (all: string) => boolean): Promise<string> {
  let all = ''
  for (let i = 0; i < 40; i++) {
    all = await look($)
    if (ok(all)) break
  }

  return all
}
const AICHAN = { command: 'aichan', args: '' } as never
const TYPED = { text: '口パクしません', wait: false, origin: { kind: 'sdk' as const } }

test('通話中かの見分け：Claude のアプリが音を出しているときだけ○。ほかのアプリや、こわれた文は×', () => {
  expect(isCalling(CALLING)).toBe(true)
  expect(isCalling(IDLE)).toBe(false)
  expect(isCalling('こわれた文')).toBe(false)
  expect(isCalling('{"a":1}')).toBe(false)
  expect(isCalling('[null,{"out":true},{"bundle":"com.anthropic.claudefordesktopX","out":true}]')).toBe(false)
})

test('通話していないときは、窓を出していても聞かない。通話が始まると、30秒ごとの見回りで聞き始める', { timeoutMs: 20000 }, async ($, on) => {
  const o = { procs: IDLE }
  const m = engine(on, o)
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await $.command.run(AICHAN)
  await look($)
  await m.clock.advance(31 * 1000)
  await until($, () => m.asked() >= 2)
  expect(m.asked()).toBeGreaterThan(1)
  expect(m.listens).toEqual([])
  o.procs = CALLING
  await m.clock.advance(31 * 1000)
  const all = await until($, x => x.includes('口を動かしています'))
  expect(m.listens).toEqual([[BIN, 'listen']])
  expect(all).toContain('通話の声に合わせて口を動かしています')
  m.end()
  await until($, x => !x.includes('口を動かしています'))
})

test('通話中に /aichan で窓を開くと、声の言葉がなくても聞き始めて口を動かす', { timeoutMs: 20000 }, async ($, on) => {
  const m = engine(on, { procs: CALLING })
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await $.command.run(AICHAN)
  const all = await until($, x => x.includes('口を動かしています'))
  expect(m.listens).toEqual([[BIN, 'listen']])
  expect(all).toContain('通話の声に合わせて口を動かしています')
  // 文字のお願いが来ても、聞く係を2つにしない
  await $.prompt.submit(TYPED)
  await look($)
  expect(m.listens.length).toBe(1)
  m.end()
  await until($, x => !x.includes('口を動かしています'))
})

test('通話中に、窓を出したまま文字でお願いすると、聞き始めて口を動かす', { timeoutMs: 20000 }, async ($, on) => {
  const m = engine(on, { procs: CALLING })
  await look($)
  await $.prompt.submit(TYPED)
  const all = await until($, x => x.includes('口を動かしています'))
  expect(m.listens).toEqual([[BIN, 'listen']])
  expect(all).toContain('通話の声に合わせて口を動かしています')
  m.end()
})
