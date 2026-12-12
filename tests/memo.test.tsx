import { expect, mock, test } from 'claude-code/testing'

const said = (text: string) => ({ text, wait: false, origin: { kind: 'sdk' as const } })
const VOICE = 'Spoken on a voice call, by a caller: ファイルを直して'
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

test('あとでメモ：Claude Code が書き、窓に出て、自分で消せる（確かめ待ちの間も使える）', async ($, on) => {
  on('store.get', () => ({ value: undefined }))
  on('fs.write', () => ({ value: { version: 1 } }) as never)
  on('prompt.submit', (_, e) => ({ text: e.text }))

  await $.prompt.submit(said(VOICE))
  const call = await $.tool.call({ tool: 'mcp__aichan-koe__memo', action: 'add', text: '会話の長さをパーセントで出す' } as never)
  expect((call as { deny?: string }).deny).toBeUndefined()
  expect(JSON.stringify(call)).toContain('会話の長さをパーセントで出す')

  const ui = await $.ui.mount(PANE)
  expect(await ui.find({ type: 'Text', text: /あとでメモ/ })).toBeDefined()
  expect(JSON.stringify(await ui.find({ type: 'Text', text: /会話の長さをパーセントで出す/ }))).toContain('1.')
  await ui.unmount()

  await $.tool.call({ tool: 'mcp__aichan-koe__memo', action: 'remove', id: 1 } as never)
  const list = await $.tool.call({ tool: 'mcp__aichan-koe__memo', action: 'list' } as never)
  expect(JSON.stringify(list)).toContain('メモはありません')
  // 答えは文（MCP の道具の答えの形）。12/12 夜、物の形で返して「形がちがう」で止まった
  expect(typeof (call as { result?: unknown }).result).toBe('string')
})

test('会話の残り：自動の要約の数を目安に割合を出し、20%を切ったら知らせる', async ($, on) => {
  const toasts: string[] = []
  on('store.get', () => ({ value: undefined }))
  on('session.usage', () => ({ value: { context: { window: 200000, breakdown: { autoCompactThreshold: 160000 } } } }) as never)
  on('session.measure', () => ({ changed: [] }) as never)
  on('ui.toast', (_, e) => {
    toasts.push(JSON.stringify(e))
    return { value: undefined } as never
  })

  await $.session.measure({ context: { tokens: 40000, window: 200000 }, rateLimits: [] } as never)
  let ui = await $.ui.mount(PANE)
  expect(JSON.stringify(await ui.find({ type: 'Text', text: /会話の残り/ }))).toContain('あと 75%')
  await ui.unmount()

  await $.session.measure({ context: { tokens: 140000, window: 200000 }, rateLimits: [] } as never)
  ui = await $.ui.mount(PANE)
  expect(JSON.stringify(await ui.find({ type: 'Text', text: /会話の残り/ }))).toContain('あと 13%')
  expect(await ui.find({ type: 'Text', text: /引き継ぎ書を書いてクリア/ })).toBeDefined()
  await ui.unmount()
  expect(toasts.length).toBe(1)
})

// 12/12 夜 企画会議の決定：今週の使用量（/usage の「今週」）を窓のいちばん上に、30分ごとに読み直す
test('今週の使用量：窓のいちばん上にゲージと％とリセットの日時を出す（7日の枠だけ）', async ($, on) => {
  on('store.get', () => ({ value: undefined }))
  on('session.usage', () => ({ value: { context: { window: 200000 }, rateLimits: [] } }) as never)
  on('session.measure', () => ({ changed: [] }) as never)
  const reset = new Date(2026, 11, 19, 5, 0).toISOString()

  await $.session.measure({
    context: { tokens: 40000, window: 200000 },
    rateLimits: [
      { kind: 'five_hour', percentUsed: 30 },
      { kind: 'seven_day', percentUsed: 6, resetsAt: reset },
    ],
  } as never)
  const ui = await $.ui.mount(PANE)
  const all = JSON.stringify(await ui.find({ type: 'Box' }))
  expect(all).toContain('6% 使用済み')
  expect(all).not.toContain('30% 使用済み')
  expect(all).toContain('12/19（土）5:00 にリセット')
  expect(all).toContain('7日のうち')
  expect(all.indexOf('今週の使用量')).toBeGreaterThan(-1)
  expect(all.indexOf('今週の使用量')).toBeLessThan(all.indexOf('会話の残り'))
  await ui.unmount()
})

test('今週の使用量：始まったときに読み、そのあと30分ごとに読み直す', async ($, on) => {
  const clock = mock.clock(on)
  let used = 6
  on('command.register', () => ({ value: { command: 'x' } }))
  on('tool.register', () => ({ value: undefined }) as never)
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('session.id', () => ({ value: 'x' }))
  on('store.get', () => ({ value: undefined }))
  on('session.usage', () => ({ value: { context: { window: 200000 }, rateLimits: [{ kind: 'seven_day', percentUsed: used }] } }) as never)

  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await clock.advance(1)
  let ui = await $.ui.mount(PANE)
  expect(JSON.stringify(await ui.find({ type: 'Box' }))).toContain('6% 使用済み')
  await ui.unmount()

  used = 7
  await clock.advance(30 * 60 * 1000)
  ui = await $.ui.mount(PANE)
  expect(JSON.stringify(await ui.find({ type: 'Box' }))).toContain('7% 使用済み')
  await ui.unmount()
})

test('今週の使用量：まだ読めていないときは、そう出す', async ($, on) => {
  on('store.get', () => ({ value: undefined }))
  const ui = await $.ui.mount(PANE)
  expect(await ui.find({ type: 'Text', text: /今週の使用量：まだ読めていません/ })).toBeDefined()
  await ui.unmount()
})
