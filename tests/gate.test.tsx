import { expect, test } from 'claude-code/testing'

// 試しで会話に言葉を入れる形（エンジンが打ったときと同じ形）
const said = (text: string) => ({ text, wait: false, origin: { kind: 'sdk' as const } })

const VOICE = 'Spoken on a voice call, by a caller who may not know of the latest messages above: ファイルを直して'
const REMIND =
  '<system-reminder>\nThe first line of text after this note that is not a system reminder came from a voice call.\n</system-reminder>\n\n'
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
// 書くコマンド（読むだけのコマンドは 0.15.0 から声でも通すため）
const bash = { tool: 'Bash', command: 'touch /tmp/x', description: 'x' } as const
const denied = (r: unknown): string => (r as { deny?: string }).deny ?? ''

test('声のお願いは書く道具を止め、読む道具は通す。声の「オッケー」では始めない', async ($, on) => {
  const seen: Array<{ text: string; context: number }> = []
  on('store.get', () => ({ value: undefined }))
  on('fs.write', () => ({ value: { version: 1 } }) as never)
  on('prompt.submit', (_, e) => {
    seen.push({ text: e.text, context: (e.context ?? []).length })
    return { text: e.text }
  })
  on('tool.call', () => ({ result: {} }))

  await $.prompt.submit(said(VOICE))
  expect(seen[0]?.context).toBe(1)
  expect(denied(await $.tool.call(bash))).toContain('決定事項を実行する')
  expect(denied(await $.tool.call({ tool: 'Read', file_path: '/tmp/x' }))).toBe('')

  await $.prompt.submit(said('Spoken on a voice call, by a caller: オッケー'))
  await $.prompt.submit(said(REMIND + 'はい。大丈夫です。これで進めていきましょう。'))
  await $.prompt.submit(said(REMIND + 'えっと、まとめはそれでいい、オッケーです。'))
  expect(denied(await $.tool.call(bash))).toContain('aichan-koe')
})

test('文字で打ったお願いは待たない', async ($, on) => {
  on('store.get', () => ({ value: undefined }))
  on('fs.write', () => ({ value: { version: 1 } }) as never)
  on('prompt.submit', (_, e) => ({ text: e.text }))
  on('tool.call', () => ({ result: {} }))

  await $.prompt.submit(said('ファイルを直して'))
  expect(denied(await $.tool.call(bash))).toBe('')
})

test('声のあとに文字で別のお願いを打つと、待ちが外れる', async ($, on) => {
  on('store.get', () => ({ value: undefined }))
  on('fs.write', () => ({ value: { version: 1 } }) as never)
  on('prompt.submit', (_, e) => ({ text: e.text }))
  on('tool.call', () => ({ result: {} }))

  await $.prompt.submit(said(VOICE))
  await $.prompt.submit(said('やっぱり、表の2行目だけ直してください'))
  expect(denied(await $.tool.call({ tool: 'Edit', file_path: '/tmp/x', old_string: 'a', new_string: 'b' }))).toBe('')
})

test('知らせ（task-notification）が来ても、待ちは外れない', async ($, on) => {
  on('store.get', () => ({ value: undefined }))
  on('fs.write', () => ({ value: { version: 1 } }) as never)
  on('prompt.submit', (_, e) => ({ text: e.text }))
  on('tool.call', () => ({ result: {} }))

  await $.prompt.submit(said(VOICE))
  await $.prompt.submit({ text: '<task-notification>x</task-notification>', wait: false, origin: { kind: 'task-notification' } })
  expect(denied(await $.tool.call(bash))).toContain('aichan-koe')
})

test('作業の途中に届いた声では、止めない', async ($, on) => {
  on('store.get', () => ({ value: undefined }))
  on('fs.write', () => ({ value: { version: 1 } }) as never)
  on('prompt.submit', (_, e) => ({ text: e.text }))
  on('tool.call', () => ({ result: {} }))

  await $.prompt.submit({ ...said(REMIND + VOICE), turnId: 't1' })
  expect(denied(await $.tool.call(bash))).toBe('')
})

test('「音声通話」という言葉を含むだけの文字の頼みでは、止めない', async ($, on) => {
  on('store.get', () => ({ value: undefined }))
  on('fs.write', () => ({ value: { version: 1 } }) as never)
  on('prompt.submit', (_, e) => ({ text: e.text }))
  on('tool.call', () => ({ result: {} }))

  await $.prompt.submit(said('音声通話の記録を調べて、voice call の数を数えて'))
  expect(denied(await $.tool.call(bash))).toBe('')
})

test('頭の印がなくても、通話から来たという知らせがあれば声として待つ', async ($, on) => {
  on('store.get', () => ({ value: undefined }))
  on('fs.write', () => ({ value: { version: 1 } }) as never)
  on('prompt.submit', (_, e) => ({ text: e.text }))
  on('tool.call', () => ({ result: {} }))

  await $.prompt.submit(said(REMIND + 'まずはファイルを直してください。'))
  expect(denied(await $.tool.call(bash))).toContain('aichan-koe')
})

test('窓に「決定欄」と「決定事項を実行する」が出て、確かめ待ちの枠に OK ボタンはない', async ($, on) => {
  on('store.get', () => ({ value: undefined }))
  on('fs.write', () => ({ value: { version: 1 } }) as never)
  on('prompt.submit', (_, e) => ({ text: e.text }))

  await $.prompt.submit(said(VOICE))
  const ui = await $.ui.mount(PANE)
  expect(await ui.find({ type: 'Text', text: /確かめ待ち/ })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /^決定欄$/ })).toBeDefined()
  expect(JSON.stringify(await ui.find({ key: 'send' }))).toContain('決定事項を実行する')
  expect(await ui.find({ key: 'ok' })).toBeUndefined()
  expect(await ui.find({ key: 'wrong' })).toBeDefined()
  await ui.unmount()
})

test('返事の「まとめ」が決定欄に入り、「決定事項を実行する」でその中身から始まる', async ($, on) => {
  const sent: string[] = []
  on('store.get', () => ({ value: undefined }))
  on('fs.write', () => ({ value: { version: 1 } }) as never)
  on('prompt.submit', (_, e) => {
    sent.push(e.text)
    return { text: e.text }
  })
  on('tool.call', () => ({ result: {} }))
  on('audio.speak', () => ({ value: undefined }) as never)
  on('turn.complete', () => ({ text: '' }))

  await $.prompt.submit(said(REMIND + VOICE))
  await $.turn.complete({
    reason: 'answer',
    answer:
      '題：確かめ待ち\n\n分かったことです。これでよいですか？\n\nまとめ\n1. 決定欄に番号で書く\n2. **決定事項を実行する**で始める\n\n- ほかの話',
    durationMs: 1,
    isAborted: false,
    turnId: 't1',
  })
  expect(denied(await $.tool.call(bash))).toContain('aichan-koe')
  const ui = await $.ui.mount(PANE)
  const field = await ui.find({ type: 'Input' })
  expect(JSON.stringify(field)).toContain('1. 決定欄に番号で書く\\n2. 決定事項を実行するで始める')
  await ui.input({ key: 'in-1', text: '1. 決定欄に番号で書く\n2. 決定事項を実行するで始める' })
  const last = sent[sent.length - 1] ?? ''
  expect(last).toContain('決定事項を実行してください')
  expect(last).toContain('2. 決定事項を実行するで始める')
  expect(denied(await $.tool.call(bash))).toBe('')
  await ui.unmount()
})

// 12/12 夜 企画会議の決定：読むだけのお願いは確認なし。送る・変えるときだけボタン
test('声のお願いでも、読むだけの道具（DM・ルーム・ページを読む）はボタンなしで通す', async ($, on) => {
  on('store.get', () => ({ value: undefined }))
  on('fs.write', () => ({ value: { version: 1 } }) as never)
  on('prompt.submit', (_, e) => ({ text: e.text }))
  on('tool.call', () => ({ result: {} }))

  await $.prompt.submit(said(REMIND + 'ボイスの DM を確認してください'))
  const free = [
    'mcp__00000000-0000-0000-0000-000000000000__cp2p_read_dm',
    'mcp__00000000-0000-0000-0000-000000000000__cp2p_read_room',
    'mcp__0000__cp2p_server_status',
    'mcp__claude-in-chrome__get_page_text',
    'mcp__Claude_Browser__read_page',
    'mcp__ccd_session_mgmt__list_sessions',
    'mcp__terminal__read_terminal',
    'Grep',
  ]
  for (const tool of free) {
    expect(denied(await $.tool.call({ tool } as never))).toBe('')
  }
})

test('声のお願いでは、送る・変える・動かす道具と迷うものは、ボタンまで止める', async ($, on) => {
  on('store.get', () => ({ value: undefined }))
  on('fs.write', () => ({ value: { version: 1 } }) as never)
  on('prompt.submit', (_, e) => ({ text: e.text }))
  on('tool.call', () => ({ result: {} }))

  await $.prompt.submit(said(REMIND + 'ルームに投稿して'))
  const held = [
    'mcp__00000000-0000-0000-0000-000000000000__cp2p_post',
    'mcp__00000000-0000-0000-0000-000000000000__cp2p_dm_forward',
    'mcp__00000000-0000-0000-0000-000000000000__cp2p_router_setting',
    'mcp__claude-in-chrome__form_input',
    'mcp__claude-in-chrome__computer',
    'mcp__ccd_session_mgmt__send_message',
    'mcp__terminal__run_in_terminal',
    'Skill',
    'Agent',
    'SendMessage',
  ]
  for (const tool of held) {
    expect(denied(await $.tool.call({ tool } as never))).toContain('aichan-koe')
  }
  expect(denied(await $.tool.call(bash))).toContain('aichan-koe')
  expect(denied(await $.tool.call({ tool: 'Write', file_path: '/tmp/x', content: 'a' }))).toContain('aichan-koe')
})

test('まとめの番号の下に字下げの「-」があっても、そのあとの番号まで決定欄に入る', async ($, on) => {
  on('store.get', () => ({ value: undefined }))
  on('fs.write', () => ({ value: { version: 1 } }) as never)
  on('prompt.submit', (_, e) => ({ text: e.text }))
  on('audio.speak', () => ({ value: undefined }) as never)
  on('turn.complete', () => ({ text: '' }))

  await $.prompt.submit(said(REMIND + VOICE))
  await $.turn.complete({
    reason: 'answer',
    answer: '題\n\n言い直し。これでよいですか？\n\nまとめ\n1. 決まり\n2. 見極めの線\n   - 読むのは確認なし\n   - 書くのは確認\n3. 自動で開く\n4. 部品を直す',
    durationMs: 1,
    isAborted: false,
    turnId: 't1',
  })
  const ui = await $.ui.mount(PANE)
  const field = JSON.stringify(await ui.find({ type: 'Input' }))
  expect(field).toContain('2. 見極めの線（読むのは確認なし）（書くのは確認）')
  expect(field).toContain('3. 自動で開く')
  expect(field).toContain('4. 部品を直す')
  await ui.unmount()
})

test('まとめのない返事（読むだけの答え）では、決定欄の中身を変えない', async ($, on) => {
  on('store.get', () => ({ value: undefined }))
  on('fs.write', () => ({ value: { version: 1 } }) as never)
  on('prompt.submit', (_, e) => ({ text: e.text }))
  on('audio.speak', () => ({ value: undefined }) as never)
  on('turn.complete', () => ({ text: '' }))

  const answer = (text: string, turnId: string) =>
    $.turn.complete({ reason: 'answer', answer: text, durationMs: 1, isAborted: false, turnId })
  await $.prompt.submit(said(REMIND + VOICE))
  await answer('題\n\n言い直し。これでよいですか？\n\nまとめ\n1. 前に決めること', 't1')
  await $.prompt.submit(said(REMIND + 'DM を読んで'))
  await answer('題：DM を読んだ\n\nDM は3件でした。1件目は愛-bot からです。', 't2')
  const ui = await $.ui.mount(PANE)
  const field = JSON.stringify(await ui.find({ type: 'Input' }))
  expect(field).toContain('1. 前に決めること')
  expect(field).not.toContain('DM は3件')
  await ui.unmount()
})
