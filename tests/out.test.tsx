import { expect, mock, test } from 'claude-code/testing'

import { EAR_APP, parseOuts, pickable } from '../hooks/ear'

// 0.18.0（12/14 決定）：窓に音の出口を選ぶ欄を付け、Claude のアプリの声だけをじかに聞いて口を動かす（愛ちゃんの耳・aichan-ear.app）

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
const VOICE = { text: 'Spoken on a voice call, by a caller: こんにちは', wait: false, origin: { kind: 'sdk' as const } }
const DEVICES = [
  { uid: 'spk', name: 'MacBook Proのスピーカー', kind: 'builtin' },
  { uid: 'pods', name: 'AirPods', kind: 'bluetooth' },
  { uid: 'bh2', name: 'BlackHole 2ch', kind: 'virtual' },
  { uid: 'multi', name: '複数出力装置 2ch', kind: 'aggregate' },
]

type Body = Extract<Parameters<typeof test>[1], (...a: never[]) => unknown>
type Dollar = Parameters<Body>[0]
type On = Parameters<Body>[1]
// app：愛ちゃんの耳が置いてあるか。fail：出口を変えられないときの文
function engine(on: On, o: { now: string; app?: boolean; fail?: string }): string[][] {
  const runs: string[][] = []
  mock.store(on)
  mock.clock(on, { now: Date.UTC(2026, 11, 14, 3, 0) })
  on('command.register', () => ({ value: { command: 'x' } }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('fs.write', () => ({ value: { version: 1 } }) as never)
  on('fs.stat', (_, e) => {
    if (o.app === false || e.path !== BIN) throw new Error('ENOENT')
    return { value: { size: 1 } } as never
  })
  on('prompt.submit', (_, e) => ({ text: e.text }))
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('process.run', (_, e) => {
    const argv = [...e.argv]
    if (argv[0] === '/usr/bin/printenv') return { value: { exitCode: 0, stdout: `${HOME}\n`, stderr: '' } } as never
    if (argv[0] !== BIN) return { value: { exitCode: 1, stdout: '', stderr: '' } } as never
    runs.push(argv)
    if (argv[1] === 'set') {
      if (o.fail !== undefined) return { value: { exitCode: 2, stdout: '', stderr: `${o.fail}\n` } } as never
      o.now = argv[2] ?? ''
    }
    return { value: { exitCode: 0, stdout: JSON.stringify(DEVICES.map(d => ({ ...d, now: d.uid === o.now }))), stderr: '' } } as never
  })

  return runs
}
const begin = ($: Dollar) => $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
async function shown($: Dollar): Promise<string> {
  const ui = await $.ui.mount(PANE)
  const all = JSON.stringify(await ui.find({ type: 'Box' }))
  await ui.unmount()

  return all
}
// 裏で動く読み取りが終わるまで待つ
async function until($: Dollar, ok: (all: string) => boolean): Promise<string> {
  let all = ''
  for (let i = 0; i < 40; i++) {
    all = await shown($)
    if (ok(all)) break
  }

  return all
}

test('出口の一覧：読めない形は捨て、中だけの出口と組は、いま使っているときだけ出す', () => {
  expect(parseOuts('こわれた文')).toEqual([])
  expect(parseOuts('{"a":1}')).toEqual([])
  expect(parseOuts('[null,{"uid":"","name":"x"},{"uid":"a"},{"uid":"a","name":"A","now":true},{"uid":"a","name":"A2"}]')).toEqual([
    { uid: 'a', name: 'A', kind: 'other', now: true },
  ])
  const all = (now: string) => DEVICES.map(d => ({ ...d, now: d.uid === now }))
  expect(pickable(all('spk')).map(o => o.uid)).toEqual(['spk', 'pods'])
  expect(pickable(all('multi')).map(o => o.uid)).toEqual(['spk', 'pods', 'multi'])
})

test('音の出口を選ぶ欄：つながっている出口を並べ、選ぶと出口を変える', { timeoutMs: 20000 }, async ($, on) => {
  const runs = engine(on, { now: 'multi' })
  await begin($)
  let all = await until($, x => x.includes('音の出口'))
  expect(all).toContain('AirPods')
  expect(all).toContain('複数出力装置 2ch')
  expect(all).not.toContain('BlackHole 2ch')
  expect(all).toContain('キーボードで音量を変えられません')

  const ui = await $.ui.mount(PANE)
  await ui.select({ key: 'out', value: 'pods' })
  await ui.unmount()
  all = await until($, x => !x.includes('複数出力装置 2ch'))
  expect(runs).toContainEqual([BIN, 'set', 'pods'])
  expect(all).toContain('"value":"pods"')
  expect(all).not.toContain('キーボードで音量を変えられません')
})

test('音の出口を選ぶ欄：変えられなかったときは、わけを出す', { timeoutMs: 20000 }, async ($, on) => {
  engine(on, { now: 'spk', fail: 'その出口はつながっていません' })
  await begin($)
  await until($, x => x.includes('音の出口'))
  const ui = await $.ui.mount(PANE)
  await ui.select({ key: 'out', value: 'pods' })
  await ui.unmount()
  const all = await until($, x => x.includes('変えられませんでした'))
  expect(all).toContain('音の出口を変えられませんでした：その出口はつながっていません')
  expect(all).toContain('"value":"spk"')
})

test('愛ちゃんの耳がないときは、選ぶ欄を出さず、今までどおり BlackHole 2ch を聞く', { timeoutMs: 20000 }, async ($, on) => {
  engine(on, { now: 'spk', app: false })
  const argvs: string[][] = []
  on('process.spawn', async function* (_$: unknown, e: { argv: readonly string[] }) {
    argvs.push([...e.argv])
    yield { stream: 'stderr' as const, text: 'lavfi.astats.Overall.RMS_level=-inf\n' }

    return { value: { code: 0, signal: null } }
  } as never)
  await begin($)
  await $.prompt.submit(VOICE)
  await until($, () => argvs.length > 0)
  expect(argvs[0]).toContain(':BlackHole 2ch')
  expect(await shown($)).not.toContain('"音の出口"')
})

test('愛ちゃんの耳があるときは、Claude のアプリの声をじかに聞いて口を動かす', { timeoutMs: 20000 }, async ($, on) => {
  engine(on, { now: 'pods' })
  const argvs: string[][] = []
  let go = (): void => undefined
  let end = (): void => undefined
  const goes = new Promise<void>(r => {
    go = r
  })
  const ends = new Promise<void>(r => {
    end = r
  })
  on('process.spawn', async function* (_$: unknown, e: { argv: readonly string[] }) {
    argvs.push([...e.argv])
    yield { stream: 'stderr' as const, text: 'EAR start 3\n' }
    yield { stream: 'stdout' as const, text: 'RMS_level=-inf\n' }
    await goes
    yield { stream: 'stdout' as const, text: 'RMS_level=-18.7\nRMS_level=-22.0\n' }
    await ends

    return { value: { code: 0, signal: null } }
  } as never)
  await begin($)
  await $.prompt.submit(VOICE)
  let all = await until($, x => x.includes('まだ声が来ていません'))
  expect(argvs).toEqual([[BIN, 'listen']])
  // じかに聞くときは、出力を「複数出力装置」にする案内を出さない
  expect(all).toContain('愛ちゃんの耳')
  expect(all).not.toContain('複数出力装置 2ch')
  go()
  all = await until($, x => x.includes('口を動かしています'))
  expect(all).toContain('通話の声に合わせて口を動かしています')
  end()
})
