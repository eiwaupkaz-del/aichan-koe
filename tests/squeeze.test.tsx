import { expect, mock, test } from 'claude-code/testing'

// 0.17.0（12/13 企画会議の決定）：会話が何回圧縮されたかを窓に出し、10回を超えたら「そろそろクリアを」と、Claude への引き継ぎ書の案内

const ME = '0390a60d-5f78-485d-ba47-82cc8f931620'
const PATH = `/Users/test/.claude/projects/x/${ME}.jsonl`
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
const LINE = (n: number): string => `{"type":"system","subtype":"compact_boundary","content":"Conversation compacted","n":${n}}\n`
const COMPACT = { trigger: 'auto', messages: [{ role: 'user', text: 'これまでの話', toolUses: [] }] } as never
const said = (text: string) => ({ text, wait: false, origin: { kind: 'peer' as const } })

type Body = Extract<Parameters<typeof test>[1], (...a: never[]) => unknown>
type On = Parameters<Body>[1]
function engine(on: On, transcript: string, stored: Record<string, unknown> | undefined, compacted: unknown = { messages: [{ role: 'user', text: 'まとめ', toolUses: [] }] }) {
  const kept: Record<string, unknown> = {}
  const toasts: string[] = []
  const reads: Array<{ offset?: number; length?: number }> = []
  const sent: Array<readonly string[] | undefined> = []
  on('command.register', () => ({ value: { command: 'x' } }))
  on('tool.register', () => ({ value: undefined }) as never)
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('session.id', () => ({ value: ME }))
  on('session.info', () => ({ value: { transcriptPath: PATH } }) as never)
  on('session.usage', () => ({ value: { context: { window: 200000 }, rateLimits: [] } }) as never)
  on('store.get', (_, e) => ({ value: e.key === 'compacts' ? (kept.compacts ?? stored) : undefined }))
  on('store.set', (_, e) => {
    kept[e.key] = e.value

    return { value: undefined } as never
  })
  on('fs.stat', () => ({ value: { size: new TextEncoder().encode(transcript).length } }) as never)
  on('fs.read', (_, e) => {
    if (e.path !== PATH) throw new Error('ENOENT')
    reads.push({ ...(e.offset !== undefined ? { offset: e.offset } : {}), ...(e.length !== undefined ? { length: e.length } : {}) })
    const bytes = new TextEncoder().encode(transcript)
    const from = e.offset ?? 0

    return { value: new TextDecoder().decode(bytes.slice(from, from + (e.length ?? bytes.length))) }
  })
  on('ui.toast', (_, e) => {
    toasts.push(JSON.stringify(e))

    return { value: undefined } as never
  })
  on('session.compact', () => compacted as never)
  on('prompt.submit', (_, e) => {
    sent.push(e.context)

    return { text: e.text }
  })

  return { kept, toasts, reads, sent }
}

async function shown($: Parameters<Body>[0]): Promise<string> {
  const ui = await $.ui.mount(PANE)
  const all = JSON.stringify(await ui.find({ type: 'Box' }))
  await ui.unmount()

  return all
}

test('圧縮の回数：はじめての会話は、記録のファイルの圧縮の印を1回だけ数えて覚える', async ($, on) => {
  const clock = mock.clock(on)
  const { kept, reads } = engine(on, `${LINE(1)}{"type":"user","message":"a"}\n${LINE(2)}`, undefined)
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await clock.advance(1)
  expect(await shown($)).toContain('圧縮 2回（自動の要約）')
  expect(JSON.stringify(kept.compacts)).toContain(`"${ME}":{"n":2`)
  expect(reads.length).toBe(1)
  // 2回目の始まり（読み直し）では、覚えた数を使い、記録のファイルは読まない
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await clock.advance(1)
  expect(reads.length).toBe(1)
  expect(await shown($)).toContain('圧縮 2回')
})

test('圧縮の回数：本当にできた圧縮で +1', async ($, on) => {
  const clock = mock.clock(on)
  engine(on, '', { [ME]: { n: 3, t: 1 } })
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await clock.advance(1)
  expect(await shown($)).toContain('圧縮 3回')
  await $.session.compact(COMPACT)
  expect(await shown($)).toContain('圧縮 4回')
})

test('圧縮の回数：止められた（skip）圧縮は数えない', async ($, on) => {
  const clock = mock.clock(on)
  engine(on, '', { [ME]: { n: 3, t: 1 } }, { skip: '試し' })
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await clock.advance(1)
  await $.session.compact(COMPACT)
  expect(await shown($)).toContain('圧縮 3回')
})

test('圧縮の回数：10回を超えたら窓に赤の警告と知らせ、次のお願いに1回だけ引き継ぎ書の案内を足す', async ($, on) => {
  const clock = mock.clock(on)
  const { toasts, sent, kept } = engine(on, '', { [ME]: { n: 10, t: 1 } })
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await clock.advance(1)
  let all = await shown($)
  expect(all).toContain('圧縮 10回')
  expect(all).not.toContain('そろそろクリアを')

  await $.session.compact(COMPACT)
  all = await shown($)
  expect(all).toContain('圧縮 11回')
  expect(all).toContain('圧縮が11回になりました。そろそろクリアを')
  expect(toasts.join('')).toContain('11回圧縮されました')
  expect(JSON.stringify(kept.compacts)).toContain('"n":11')

  await $.prompt.submit(said('ほかの会話からの知らせ'))
  await $.prompt.submit(said('もう1つの知らせ'))
  const first = (sent[0] ?? []).join('\n')
  expect(first).toContain('引き継ぎ書を書いてください')
  expect(first).toContain('クリアするのは使う人です')
  expect((sent[1] ?? []).join('\n')).not.toContain('引き継ぎ書')
})

test('圧縮の回数：大きな記録のファイルは区切って読み、区切りにまたがった印も1回だけ数える', async ($, on) => {
  const clock = mock.clock(on)
  const pad = 'x'.repeat(4 * 1024 * 1024 - 10)
  const { kept, reads } = engine(on, `${pad}${LINE(1)}${LINE(2)}`, undefined)
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await clock.advance(1)
  expect(reads.length).toBe(2)
  expect(JSON.stringify(kept.compacts)).toContain('"n":2')
})

test('圧縮の回数：前もって作るだけの要約（precompute）と、手伝いの係（agentId）の圧縮は数えない', async ($, on) => {
  const clock = mock.clock(on)
  engine(on, '', { [ME]: { n: 5, t: 1 } })
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await clock.advance(1)
  await $.session.compact({ trigger: 'precompute', messages: [{ role: 'user', text: 'a', toolUses: [] }] } as never)
  await $.session.compact({ trigger: 'auto', agentId: 'sub-1', messages: [{ role: 'user', text: 'a', toolUses: [] }] } as never)
  expect(await shown($)).toContain('圧縮 5回')
  await $.session.compact({ trigger: 'manual', messages: [{ role: 'user', text: 'a', toolUses: [] }] } as never)
  expect(await shown($)).toContain('圧縮 6回')
})
