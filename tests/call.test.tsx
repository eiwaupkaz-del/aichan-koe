import { expect, mock, test } from 'claude-code/testing'

// 0.17.0（12/13 企画会議の決定：案A）：通話の残り時間のゲージ。声の言葉が20分より長いすき間のあとに届いた時刻から数え、
// 上限は /aichan-call で決める（初めは180分）。残り10分で黄色・1分で赤。「通話をはじめから」で数え直す

const T0 = Date.UTC(2026, 11, 13, 3, 17)
const MIN = 60 * 1000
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
const VOICE = { text: 'Spoken on a voice call, by a caller: いまの様子を教えて', wait: false, origin: { kind: 'sdk' as const } }
const TYPED = { text: 'いまの様子を教えて', wait: false, origin: { kind: 'sdk' as const } }
const CALL = (args: string) => ({ command: 'aichan-call', args, origin: { kind: 'composer' } }) as never

type Body = Extract<Parameters<typeof test>[1], (...a: never[]) => unknown>
type Dollar = Parameters<Body>[0]
type On = Parameters<Body>[1]
// 窓の30秒ごとの見直しは session.start で始まるので、試しでも始める
// boot：Mac が立ち上がった時刻（ミリ秒）。undefined なら読めない
async function engine($: Dollar, on: On, boot: { at: number | undefined } = { at: T0 - 600 * MIN }) {
  const clock = mock.clock(on, { now: T0 })
  mock.store(on)
  on('process.run', (_, e) => {
    if (!e.argv.includes('kern.boottime') || boot.at === undefined) return { value: { exitCode: 1, stdout: '', stderr: 'no' } } as never
    return { value: { exitCode: 0, stdout: `{ sec = ${Math.floor(boot.at / 1000)}, usec = 356678 } Mon Dec 14 04:21:46 2026\n`, stderr: '' } } as never
  })
  on('command.register', () => ({ value: { command: 'x' } }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('fs.write', () => ({ value: { version: 1 } }) as never)
  on('prompt.submit', (_, e) => ({ text: e.text }))
  on('ui.open', () => ({ value: { isPlaced: true } }))
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })

  return clock
}

async function shown($: Dollar): Promise<string> {
  const ui = await $.ui.mount(PANE)
  const all = JSON.stringify(await ui.find({ type: 'Box' }))
  await ui.unmount()

  return all
}

test('通話の残り：声の言葉が届いた時刻から数え、上限180分から減る（文字のお願いでは出さない）', async ($, on) => {
  const clock = await engine($, on)
  await $.prompt.submit(TYPED)
  expect(await shown($)).not.toContain('通話の残り')

  await $.prompt.submit(VOICE)
  let all = await shown($)
  expect(all).toContain('通話の残り')
  expect(all).toContain('あと 180分（180分のうち）')
  expect(all).toContain('通話の始まり')
  expect(all).toContain('通話をはじめから')
  // 通話の残りは、窓のいちばん上（今週の使用量より上）
  expect(all.indexOf('通話の残り')).toBeLessThan(all.indexOf('今週の使用量'))

  await clock.advance(10 * MIN)
  await $.prompt.submit(VOICE)
  all = await shown($)
  expect(all).toContain('あと 170分（180分のうち）')
})

test('通話の残り：/aichan-call で上限を変え、残り10分で黄色・1分で赤・こえたら知らせる。ボタンで数え直す', async ($, on) => {
  const clock = await engine($, on)
  expect((await $.command.run(CALL(''))).text).toContain('180分')
  expect((await $.command.run(CALL('abc'))).text).toContain('1〜600')
  expect((await $.command.run(CALL('0'))).text).toContain('1〜600')
  expect((await $.command.run(CALL('15'))).text).toContain('15分にしました')

  await $.prompt.submit(VOICE)
  let all = await shown($)
  expect(all).toContain('あと 15分（15分のうち）')
  expect(all).not.toContain('yellow')

  await clock.advance(6 * MIN)
  all = await shown($)
  expect(all).toContain('あと 9分')
  expect(all).toContain('yellow')

  await clock.advance(8 * MIN + 30 * 1000)
  all = await shown($)
  expect(all).toContain('あと 1分')
  expect(all).toContain('通話が、あと1分ほどで切れます')
  expect(all).toContain('"red"')

  await clock.advance(1 * MIN)
  all = await shown($)
  expect(all).toContain('通話の上限の時間をこえました')

  const ui = await $.ui.mount(PANE)
  await ui.press({ key: 'call-restart' })
  await ui.unmount()
  all = await shown($)
  expect(all).toContain('あと 15分（15分のうち）')
  expect(all).not.toContain('通話の上限の時間をこえました')
})

test('通話の残り：20分より長く声が来なければ消え、次の声から数え直す', async ($, on) => {
  const clock = await engine($, on)
  await $.prompt.submit(VOICE)
  await clock.advance(19 * MIN)
  await $.prompt.submit(VOICE)
  await clock.advance(19 * MIN)
  let all = await shown($)
  expect(all).toContain('あと 142分')

  await clock.advance(2 * MIN)
  expect(await shown($)).not.toContain('通話の残り')

  await $.prompt.submit(VOICE)
  all = await shown($)
  expect(all).toContain('あと 180分')
})

test('通話の残り：英語とヒンディー語の言葉', async ($, on) => {
  await engine($, on)
  await $.command.run({ command: 'aichan-lang', args: 'hi', origin: { kind: 'composer' } } as never)
  await $.prompt.submit(VOICE)
  let all = await shown($)
  expect(all).toContain('कॉल का बचा समय')
  expect(all).toContain('180 मिनट बचे (180 में से)')
  await $.command.run({ command: 'aichan-lang', args: 'en', origin: { kind: 'composer' } } as never)
  all = await shown($)
  expect(all).toContain('180 min left (of 180)')
  expect(all).toContain('Restart the call timer')
})

// 0.17.1（12/14 決定）：12/14 4:21 に Mac を立ち上げ直し、20分たたずにかけ直したら、前の通話（1:11 から）の続きと数えて「残り0分」になった
test('通話の残り：Mac を立ち上げ直したら、20分以内にかけ直しても新しい通話として数える', async ($, on) => {
  const boot: { at: number | undefined } = { at: T0 - 600 * MIN }
  const clock = await engine($, on, boot)
  await $.prompt.submit(VOICE)
  await clock.advance(15 * MIN)
  await $.prompt.submit(VOICE)
  expect(await shown($)).toContain('あと 165分')

  // 5分後に立ち上げ直し、その3分後に次の声
  await clock.advance(8 * MIN)
  boot.at = T0 + 20 * MIN
  await $.prompt.submit(VOICE)
  expect(await shown($)).toContain('あと 180分（180分のうち）')

  // 立ち上げ直したあとの通話は、そのまま減っていく
  await clock.advance(10 * MIN)
  await $.prompt.submit(VOICE)
  expect(await shown($)).toContain('あと 170分（180分のうち）')
})

test('通話の残り：立ち上げ直したあと、声が来る前は前の通話のゲージを出さない', async ($, on) => {
  const boot: { at: number | undefined } = { at: T0 - 600 * MIN }
  const clock = await engine($, on, boot)
  await $.prompt.submit(VOICE)
  expect(await shown($)).toContain('通話の残り')
  await clock.advance(5 * MIN)
  boot.at = T0 + 4 * MIN
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  expect(await shown($)).not.toContain('通話の残り')
})

test('通話の残り：立ち上がりの時刻が読めないときは、今までどおり20分のすき間で見分ける', async ($, on) => {
  const clock = await engine($, on, { at: undefined })
  await $.prompt.submit(VOICE)
  await clock.advance(10 * MIN)
  await $.prompt.submit(VOICE)
  expect(await shown($)).toContain('あと 170分（180分のうち）')
})
