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
async function engine($: Dollar, on: On) {
  const clock = mock.clock(on, { now: T0 })
  mock.store(on)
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
