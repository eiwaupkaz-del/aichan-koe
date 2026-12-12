import { expect, test } from 'claude-code/testing'

// 試しの中だけで使う待ち（型の表に setTimeout がないので、ここで名前だけ知らせる）
declare const setTimeout: (fn: () => void, ms: number) => unknown
const wait = (ms: number): Promise<void> => new Promise(done => void setTimeout(done, ms))

const PANE = {
  plugin: 'aichan-koe',
  component: 'Pane',
  requestId: 'aichan',
  props: {
    title: '愛ちゃん',
    isFocused: false,
    bodyColumns: 40,
    placement: 'dock',
    scroll: { offset: 0, bodyRows: 40 },
    view: {},
  },
} as const

test('入力欄に書いて Enter で、使う人の言葉として送る', async ($, on) => {
  const sent: Array<{ text: string; asUser?: boolean }> = []
  on('store.get', () => ({ value: undefined }))
  on('prompt.submit', (_, e) => {
    const one = e as unknown as { text: string; origin?: { asUser?: boolean } }
    sent.push({ text: one.text, asUser: one.origin?.asUser })
    return { text: one.text }
  })

  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await ui.input({ key: 'in-0', text: 'こんにちは、愛ちゃん' })
  expect(sent.length).toBe(1)
  expect(sent[0]?.text).toBe('こんにちは、愛ちゃん')
  expect(sent[0]?.asUser).toBe(true)
  await ui.unmount()
})
