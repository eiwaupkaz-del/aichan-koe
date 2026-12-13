import { expect, test } from 'claude-code/testing'

import { LANGS, WORDS, restate, toLang } from '../hooks/lang'

// 0.16.0（12/13 企画会議の決定）：窓の言葉を日本語・英語・ヒンディー語から選べる。初めは日本語のまま

const said = (text: string) => ({ text, wait: false, origin: { kind: 'sdk' as const } })
const VOICE = 'Spoken on a voice call, by a caller: please fix the file'
const PANE = {
  plugin: 'aichan-koe',
  component: 'Pane',
  requestId: 'aichan',
  surface: 'desktop',
  props: {
    title: 'Ai-chan',
    isFocused: false,
    bodyColumns: 40,
    placement: 'dock',
    scroll: { offset: 0, bodyRows: 40 },
    view: {},
  },
} as const
const bash = { tool: 'Bash', command: 'touch /tmp/x', description: 'x' } as const
const denied = (r: unknown): string => (r as { deny?: string }).deny ?? ''
const LANG = (code: string) => ({ command: 'aichan-lang', args: code, origin: { kind: 'composer' } }) as never

test('3つの言葉の表は同じ項目をもち、英語とヒンディー語に日本語が残っていない', () => {
  const keys = Object.keys(WORDS.ja).sort()
  for (const l of LANGS) {
    expect(Object.keys(WORDS[l]).sort()).toEqual(keys)
    for (const k of keys) {
      const v = (WORDS[l] as Record<string, unknown>)[k]
      const text = typeof v === 'function' ? String((v as (...a: unknown[]) => unknown)(new Date(2026, 11, 19, 5, 0), 3)) : String(v)
      expect(text.length).toBeGreaterThan(0)
      // 言葉の選び方（ja 日本語）のところだけは、日本語の名前を出す
      if (l !== 'ja') expect(text.replace(/日本語/g, '')).not.toMatch(/[぀-ヿ一-鿿]/)
    }
  }
  expect(WORDS.en.rule).toContain('"Summary"')
  expect(WORDS.hi.rule).toContain('"सारांश"')
  expect(WORDS.en.reset(new Date(2026, 11, 19, 5, 0), 3)).toBe('Resets Sat Dec 19, 5:00 · day 3 of 7')
  expect(WORDS.ja.reset(new Date(2026, 11, 19, 5, 0), 3)).toBe('12/19（土）5:00 にリセット・7日のうち3日目')
})

test('言葉の名前の読み方と、前に出した様子の言いかえ', () => {
  expect(toLang('en')).toBe('en')
  expect(toLang(' English ')).toBe('en')
  expect(toLang('हिंदी')).toBe('hi')
  expect(toLang('日本語')).toBe('ja')
  expect(toLang('fr')).toBeUndefined()
  expect(toLang(undefined)).toBeUndefined()
  expect(restate('お話を待っています', 'en')).toBe('Waiting for you to talk')
  expect(restate('Thinking', 'ja')).toBe('考えています')
  expect(restate('一覧を見る', 'hi')).toBe('一覧を見る')
})

test('/aichan-lang en：言葉を残し、コマンドの説明と窓を英語にする', async ($, on) => {
  const kept: Array<{ key: string; value: unknown }> = []
  const descs: string[] = []
  const titles: string[] = []
  let stored: unknown
  on('store.get', (_, e) => ({ value: e.key === 'lang' ? stored : undefined }) as never)
  on('store.set', (_, e) => {
    kept.push({ key: e.key, value: e.value })
    if (e.key === 'lang') stored = e.value

    return { value: undefined } as never
  })
  on('command.register', (_, e) => {
    descs.push(`${e.name}: ${e.description}`)

    return { value: { command: e.name } } as never
  })
  on('ui.open', (_, e) => {
    titles.push(String(e.title))

    return { value: { isPlaced: true } }
  })

  const r = await $.command.run(LANG('en'))
  expect(r.text).toBe('The window language is now English.')
  expect(kept).toEqual([{ key: 'lang', value: 'en' }])
  expect(descs).toContain('aichan-lang: Choose the window language (ja 日本語 · en English · hi हिन्दी)')
  expect(descs).toContain("aichan: Open Ai-chan's window")
  expect(titles).toContain('Ai-chan')

  const ui = await $.ui.mount(PANE)
  expect(await ui.find({ type: 'Text', text: 'Decision box' })).toBeDefined()
  expect(await ui.find({ type: 'Button', text: 'Carry out the decisions' })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: 'Waiting for you to talk' })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /決定欄/ })).toBeUndefined()
  await ui.unmount()

  // 言葉なしで打つと、いまの言葉と選び方を出す
  const now = await $.command.run(LANG(''))
  expect(now.text).toContain('The window language is English.')
  expect(now.text).toContain('/aichan-lang hi')

  // 日本語に戻す
  const back = await $.command.run(LANG('ja'))
  expect(back.text).toBe('窓の言葉を日本語にしました。')
  const ui2 = await $.ui.mount({ ...PANE, props: { ...PANE.props, title: '愛ちゃん' } })
  expect(await ui2.find({ type: 'Text', text: '決定欄' })).toBeDefined()
  expect(await ui2.find({ type: 'Button', text: '決定事項を実行する' })).toBeDefined()
  await ui2.unmount()
})

test('ヒンディー語：声のお願いの案内・止める文・まとめ（सारांश）から決定欄・実行の文', async ($, on) => {
  const seen: Array<{ text: string; context: readonly string[] }> = []
  on('store.get', (_, e) => ({ value: e.key === 'lang' ? 'hi' : undefined }) as never)
  on('command.register', (_, e) => ({ value: { command: e.name } }) as never)
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('fs.write', () => ({ value: { version: 1 } }) as never)
  on('prompt.submit', (_, e) => {
    seen.push({ text: e.text, context: e.context ?? [] })

    return { text: e.text }
  })
  on('tool.call', () => ({ result: {} }))
  on('turn.complete', () => ({ text: '' }))

  await $.prompt.submit(said(VOICE))
  expect(seen[0]?.context.join('')).toContain('[आई-चान की विंडो (aichan-koe) से]')
  const d = denied(await $.tool.call(bash))
  expect(d).toContain('aichan-koe')
  expect(d).toContain('निर्णय लागू करें')

  await $.turn.complete({
    reason: 'answer',
    answer: 'ठीक है।\n\nमैंने समझा: फ़ाइल ठीक करनी है। क्या यह ठीक है?\n\n**सारांश**\n1. फ़ाइल का दूसरा भाग ठीक करना\n2. जाँच चलाना',
    durationMs: 1,
    isAborted: false,
    turnId: 't1',
  } as never)

  const ui = await $.ui.mount(PANE)
  expect(await ui.find({ type: 'Text', text: 'निर्णय-बॉक्स' })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: 'आवाज़ वाला अनुरोध पुष्टि के इंतज़ार में' })).toBeDefined()
  expect(JSON.stringify(await ui.drawn())).toContain('1. फ़ाइल का दूसरा भाग ठीक करना\\n2. जाँच चलाना')
  await ui.press({ key: 'send' })
  await ui.unmount()
  const last = seen[seen.length - 1]
  expect(last?.text).toBe('कृपया ये निर्णय लागू करें:\n1. फ़ाइल का दूसरा भाग ठीक करना\n2. जाँच चलाना')
})

test('英語：作業の途中の声の案内と、メモの道具の答え', async ($, on) => {
  const seen: Array<readonly string[]> = []
  on('store.get', (_, e) => ({ value: e.key === 'lang' ? 'en' : undefined }) as never)
  on('command.register', (_, e) => ({ value: { command: e.name } }) as never)
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('fs.write', () => ({ value: { version: 1 } }) as never)
  on('prompt.submit', (_, e) => {
    seen.push(e.context ?? [])

    return { text: e.text }
  })

  await $.prompt.submit({ ...said(VOICE), turnId: 't1' } as never)
  expect(seen[0]?.join('')).toContain('Words arrived by voice in the middle of your work')
  const add = await $.tool.call({ tool: 'mcp__aichan-koe__memo', action: 'add', text: 'check the logs' } as never)
  expect(String((add as { result?: unknown }).result)).toMatch(/^Wrote memo 1 \(\d{2}:\d{2}\): check the logs$/)
  const list = await $.tool.call({ tool: 'mcp__aichan-koe__memo', action: 'list' } as never)
  expect(String((list as { result?: unknown }).result)).toMatch(/^1\. check the logs \(\d{2}:\d{2}\)$/)
  const ui = await $.ui.mount(PANE)
  expect(await ui.find({ type: 'Text', text: 'Later memos (written by Claude Code)' })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /^1\. check the logs \(\d{2}:\d{2}\)$/ })).toBeDefined()
  await ui.unmount()
})
