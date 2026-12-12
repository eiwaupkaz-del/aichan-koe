import { expect, test } from 'claude-code/testing'

import { SVG as FACES } from '../hooks/pics'

const PANE = {
  plugin: 'aichan-koe',
  component: 'Pane',
  requestId: 'aichan',
  props: {
    title: '愛ちゃん',
    isFocused: false,
    bodyColumns: 40,
    placement: 'dock',
    scroll: { offset: 0, bodyRows: 30 },
    view: {},
  },
} as const

const SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 2 2"><path fill="#cc6633" d="M0 0h2v2h-2z"/></svg>'
const DOT =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg=='

test('窓に「いま」と手順が出る（どの画面でも）', async ($, on) => {
  on('command.register', () => ({ value: { command: 'x' } }))
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('tool.call', () => ({ result: {} }))
  on('fs.read', (_, e) =>
    String((e as { path?: unknown }).path ?? '').endsWith('.svg')
      ? { value: SVG }
      : { value: { base64: DOT } },
  )
  on('store.get', () => ({ value: undefined }))

  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await $.tool.call({
    tool: 'mcp__ccd_turn__update_plan',
    items: [
      { content: '一つ目', status: 'in_progress' },
      { content: '二つ目', status: 'pending' },
    ],
  } as never)
  await $.tool.call({ tool: 'Bash', command: 'ls', description: '一覧を見る' })
  await $.tool.call({ tool: 'mcp__ccd_turn__update_plan', advance: true } as never)

  for (const surface of ['terminal', 'desktop', 'vscode', 'mobile'] as const) {
    const ui = await $.ui.mount({ ...PANE, surface })
    expect((await ui.find({ type: 'Text', text: /一覧を見る/ }))?.text).toBe('一覧を見る')
    expect((await ui.find({ type: 'Text', text: /二つ目/ }))?.text).toBe('▶ 二つ目')
    expect((await ui.find({ type: 'Text', text: /一つ目/ }))?.text).toBe('✓ 一つ目')
    if (surface === 'desktop') {
      expect(await ui.find({ type: 'Svg' })).toBeDefined()
    }
    await ui.unmount()
  }
})

test('本物の愛ちゃんの Svg 5つ（口を閉じた絵を含む）がデスクトップで受けつけられる', async ($, on) => {
  let mood: 'idle' | 'thinking' | 'working' | 'talking' = 'idle'
  on('store.get', () => ({ value: undefined }))
  on('state.get', (_, e) =>
    (e as { key?: unknown }).key === 'view'
      ? { value: { value: { mood, doing: 'x', said: '', plan: [] }, version: 1, shape: 'view-1' } }
      : { value: { value: true, version: 1 } },
  )
  for (const one of ['idle', 'thinking', 'working', 'talking'] as const) {
    mood = one
    const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
    const svg = await ui.find({ type: 'Svg' })
    expect(svg).toBeDefined()
    await ui.unmount()
  }
  expect(Object.keys(FACES).length).toBe(5)
})
