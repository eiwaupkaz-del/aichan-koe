import { expect, test } from 'claude-code/testing'
import { SVG } from '../hooks/pics'

// 12/13 企画会議の決定：通話の声（Claude のアプリの通話の出力を「複数出力装置 2ch」にすると BlackHole 2ch に来る）に合わせて、愛ちゃんの口を動かす

const said = (text: string) => ({ text, wait: false, origin: { kind: 'sdk' as const } })
const VOICE = 'Spoken on a voice call, by a caller: こんにちは'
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

const level = (db: string) => ({ stream: 'stdout' as const, text: `frame:1 pts:1600 pts_time:0.1\nlavfi.astats.Overall.RMS_level=${db}\n` })

function gate(): { wait: Promise<void>; open: () => void } {
  let open = (): void => undefined
  const wait = new Promise<void>(r => {
    open = r
  })

  return { wait, open }
}

// 窓の中に「ない」ことの確かめは1つ約0.5秒待つので、この試しは長めの時間にする
test('通話の声が BlackHole 2ch に来ている間だけ口を動かし、静かになると止める', { timeoutMs: 20000 }, async ($, on) => {
  on('store.get', () => ({ value: undefined }))
  on('fs.write', () => ({ value: { version: 1 } }) as never)
  on('prompt.submit', (_, e) => ({ text: e.text }))
  const argvs: string[][] = []
  const loud = gate()
  const go = gate()
  const quiet = gate()
  const end = gate()
  const first = gate()
  const next1 = gate()
  on('process.spawn', async function* (_$: unknown, e: { argv: readonly string[] }) {
    argvs.push([...e.argv])
    yield level('-inf')
    first.open()
    await next1.wait
    yield level('-33.2')
    yield level('-31.9')
    loud.open()
    await go.wait
    for (let i = 0; i < 5; i++) yield level('-inf')
    quiet.open()
    await end.wait

    return { value: { code: 0, signal: null } }
  } as never)

  await $.prompt.submit(said(VOICE))
  await first.wait
  // 声がまだ来ていないときは、絵のすぐ下にそう出る（通話の出力の選び方も）
  const ui0 = await $.ui.mount(PANE)
  expect(await ui0.find({ type: 'Text', text: /まだ声が来ていません.*複数出力装置 2ch/ })).toBeDefined()
  await ui0.unmount()
  next1.open()
  await loud.wait
  expect(argvs.length).toBe(1)
  expect(argvs[0]).toContain(':BlackHole 2ch')

  const ui = await $.ui.mount(PANE)
  expect(await ui.find({ type: 'Text', text: /通話の声に合わせて口を動かしています/ })).toBeDefined()
  await ui.unmount()

  // 12/13：会話が動いて顔が「考え中」に書きかえられても、通話の声の間は話している顔のまま（ふだんの顔のままで口が動かなかった）
  await $.turn.start({ text: '' } as never).catch(() => undefined)
  await $.prompt.submit(said('文字のお願い'))
  const uiF = await $.ui.mount({ ...PANE, surface: 'desktop' })
  const svg = JSON.stringify(await uiF.find({ type: 'Svg' }))
  expect(svg.includes(JSON.stringify(SVG['talking']).slice(1, 200)) || svg.includes(JSON.stringify(SVG['talking2']).slice(1, 200))).toBe(true)
  await uiF.unmount()

  go.open()
  await quiet.wait
  const ui2 = await $.ui.mount(PANE)
  expect(await ui2.find({ type: 'Text', text: /通話の声に合わせて口を動かしています/ })).toBeUndefined()
  expect(await ui2.find({ type: 'Text', text: /通話の声を聞いています/ })).toBeDefined()
  expect(await ui2.find({ type: 'Text', text: /まだ声が来ていません/ })).toBeUndefined()
  await ui2.unmount()

  // 2回目の声の言葉では、聞く係を2つにしない
  await $.prompt.submit(said(VOICE))
  expect(argvs.length).toBe(1)
  end.open()
})

test('文字で打ったお願いでは、通話の声を聞かない', async ($, on) => {
  on('store.get', () => ({ value: undefined }))
  on('fs.write', () => ({ value: { version: 1 } }) as never)
  on('prompt.submit', (_, e) => ({ text: e.text }))
  let spawned = 0
  on('process.spawn', async function* (_$: unknown, _e: unknown) {
    spawned++
    yield level('-inf')

    return { value: { code: 0, signal: null } }
  } as never)

  await $.prompt.submit(said('ファイルを読んで'))
  expect(spawned).toBe(0)
})

// 12/13：窓に何も出ず、聞けているのか分からなかった。聞けなかったときは、わけを絵のすぐ下に出す（この試しはいちばん最後に置く：5分は聞き直さないため）
test('聞けなかったときは、わけを窓に出す', { timeoutMs: 20000 }, async ($, on) => {
  on('store.get', () => ({ value: undefined }))
  const logs: string[] = []
  on('fs.write', (_, e) => {
    logs.push(String((e as { content?: unknown }).content ?? ''))
    return { value: { version: 1 } } as never
  })
  on('prompt.submit', (_, e) => ({ text: e.text }))
  on('process.spawn', async function* (_$: unknown, _e: unknown) {
    yield { stream: 'stderr' as const, text: '[in#0] Error opening input: Input/output error' }

    return { value: { code: 1, signal: null } }
  } as never)

  await $.prompt.submit(said(VOICE))
  let found: unknown
  for (let i = 0; i < 50 && found === undefined; i++) {
    const ui = await $.ui.mount(PANE)
    found = await ui.find({ type: 'Text', text: /通話の声を聞けませんでした.*Error opening input/ })
    await ui.unmount()
  }
  expect(found).toBeDefined()
})
