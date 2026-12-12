import { expect, test } from 'claude-code/testing'

// 12/12 夜：企画会議で /aichan-koko が「この会話の番号が読めませんでした」になった。
// $.session.info() には番号が入っていないので、$.session.id() で読むように直した（0.10.1）
const ME = '964f5779-9a6e-43db-aaa7-7b948b05adb8'
const KOKO = { command: 'aichan-koko', args: '', origin: { kind: 'composer' } } as never

test('/aichan-koko：会話の番号を読んで覚え、窓を開く', async ($, on) => {
  const kept: Array<{ key: string; value: unknown }> = []
  let opened = 0
  on('session.id', () => ({ value: ME }))
  on('store.set', (_, e) => {
    kept.push({ key: e.key, value: e.value })

    return { value: undefined } as never
  })
  on('ui.open', () => {
    opened += 1

    return { value: { isPlaced: true } }
  })

  const r = await $.command.run(KOKO)
  expect(r.text).toContain('964f5779')
  expect(r.text).not.toContain('読めませんでした')
  expect(kept).toEqual([{ key: 'home', value: ME }])
  expect(opened).toBe(1)
})

test('/aichan-koko：番号が読めないときは記録のファイルの名前から読む', async ($, on) => {
  const kept: unknown[] = []
  on('session.id', () => {
    throw new Error('読めない')
  })
  on('session.info', () => ({ value: { transcriptPath: `/Users/me/.claude/projects/x/${ME}.jsonl` } }))
  on('store.set', (_, e) => {
    kept.push(e.value)

    return { value: undefined } as never
  })
  on('ui.open', () => ({ value: { isPlaced: true } }))

  const r = await $.command.run(KOKO)
  expect(r.text).toContain('964f5779')
  expect(kept).toEqual([ME])
})

test('覚えた会話（企画会議）だけ、始まったときに窓が自動で開く', async ($, on) => {
  let opened = 0
  let id = ME
  on('command.register', () => ({ value: { command: 'x' } }))
  on('tool.register', () => ({ value: undefined }) as never)
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('session.id', () => ({ value: id }))
  on('store.get', (_, e) => ({ value: e.key === 'home' ? ME : undefined }) as never)
  on('ui.open', () => {
    opened += 1

    return { value: { isPlaced: true } }
  })

  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  expect(opened).toBe(1)

  id = '00000000-0000-0000-0000-000000000000'
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  expect(opened).toBe(1)
})

// 12/12 夜 企画会議の決定：クリアで会話の番号が変わっても、企画会議の窓は /aichan-koko なしで開く
const NEW = '11111111-2222-3333-4444-555555555555'

// session.load の { id } はエンジンだけが答えるので、試しではクリアの取りやめ（skip）と、控えの道で確かめる
test('クリアが取りやめになったときは、覚えた番号を変えない', async ($, on) => {
  const kept: unknown[] = []
  on('session.id', () => ({ value: ME }))
  on('store.get', (_, e) => ({ value: e.key === 'home' ? ME : undefined }) as never)
  on('store.set', (_, e) => {
    kept.push(e.value)

    return { value: undefined } as never
  })
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('session.load', () => ({ skip: '試し' }))

  await $.session.load({ messages: [] })
  expect(kept).toEqual([])
})

test('ほかの会話のクリアや、企画会議でほかの会話を開いた（resume）ときは、覚えた番号を変えない', async ($, on) => {
  const kept: unknown[] = []
  let id = ME
  on('session.id', () => ({ value: id }))
  on('store.get', (_, e) => ({ value: e.key === 'home' ? ME : undefined }) as never)
  on('store.set', (_, e) => {
    kept.push(e.value)

    return { value: undefined } as never
  })
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('fs.write', () => ({ value: { version: 1 } }) as never)
  on('prompt.submit', (_, e) => ({ text: e.text }))
  on('session.end', (_, e) => ({ sessionId: e.sessionId }) as never)

  await $.session.end({ reason: 'clear', sessionId: '99999999-0000-0000-0000-000000000000', resume: {} } as never)
  await $.session.end({ reason: 'resume', sessionId: ME, resume: {} } as never)
  id = NEW
  await $.prompt.submit({ text: 'こんにちは', wait: false, origin: { kind: 'sdk' as const } })
  expect(kept).toEqual([])
})

test('控えの道：クリアの終わりの知らせのあと、最初のお願いで新しい番号を覚え直す', async ($, on) => {
  const kept: unknown[] = []
  let id = ME
  on('session.id', () => ({ value: id }))
  on('store.get', (_, e) => ({ value: e.key === 'home' ? ME : undefined }) as never)
  on('store.set', (_, e) => {
    kept.push(e.value)

    return { value: undefined } as never
  })
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('fs.write', () => ({ value: { version: 1 } }) as never)
  on('prompt.submit', (_, e) => ({ text: e.text }))
  on('session.end', (_, e) => ({ sessionId: e.sessionId }) as never)

  await $.session.end({ reason: 'clear', sessionId: ME, resume: {} } as never)
  id = NEW
  await $.prompt.submit({ text: 'こんにちは', wait: false, origin: { kind: 'sdk' as const } })
  expect(kept).toEqual([NEW])
})
