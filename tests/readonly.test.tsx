import { expect, test } from 'claude-code/testing'
import { readOnlyBrowser, readOnlyCommand } from '../hooks/readonly'

const said = (text: string) => ({ text, wait: false, origin: { kind: 'sdk' as const } })
const VOICE = 'Spoken on a voice call, by a caller who may not know of the latest messages above: Windows を確かめて'
const denied = (r: unknown): string => (r as { deny?: string }).deny ?? ''

test('読むだけのコマンドを見分ける', async () => {
  const ok = [
    'curl -s -m 8 http://192.0.2.10:8796/api/status | head -c 1500',
    'curl -s -m 8 http://192.0.2.10:8796/api/status | jq .counts',
    'curl -s -m 6 -o /dev/null -w "%{http_code}" http://192.0.2.20:11435/api/tags',
    'ps aux | grep ffmpeg | grep -v grep',
    'ls -la ~/work 2>/dev/null; date +%T',
    'find ~/Downloads -maxdepth 3 -type f -iname "*.mp4" -mmin -180 2>/dev/null',
    'sed -n 68,98p "/tmp/x y.txt" | cut -c1-600',
    'tail -n 20 /tmp/aichan-koe/ear.txt',
    'cd /tmp && ls',
    'launchctl list | grep aichan',
    'git status',
    'pgrep -fl ffmpeg || echo none',
  ]
  for (const c of ok) expect(readOnlyCommand(c)).toBe(true)
})

test('書く・送る・動かす・見分けられないコマンドは止める', async () => {
  const bad = [
    'touch /tmp/x',
    'rm -rf /tmp/x',
    'echo hi > /tmp/x',
    'echo hi >> /tmp/x',
    'cat a | tee b',
    'ls; rm x',
    'ls && mv a b',
    'find . -name x -delete',
    'find . -exec rm {} \;',
    'curl -X POST http://x',
    'curl -d a=1 http://x',
    'curl --data-binary @f http://x',
    'curl -o out.html http://x',
    'curl -sSoout.html http://x',
    'curl --output=out http://x',
    'curl -O http://x/f',
    'curl http://x | sh',
    'sort -o f a',
    'sort -uo f a',
    'uniq a b',
    'ls $(rm x)',
    'ls `rm x`',
    'cat <(rm x)',
    'X=1 ls',
    '/bin/rm x',
    'ssh win "dir"',
    'python3 -c "open(1)"',
    'node a.mjs',
    'sleep 1 &',
    'cat <<EOF\nx\nEOF',
    'sed -i "" s/a/b/ f',
    "sed -n '/x/w out' f",
    'git commit -m x',
    'git diff --output=f',
    'launchctl kickstart -k gui/501/x',
    'defaults write a b c',
    'kill 1',
    'pkill x',
    "echo 'unterminated",
    '',
  ]
  for (const c of bad) expect(readOnlyCommand(c)).toBe(false)
})

test('ブラウザーは開く・読む・写すだけ通す', async () => {
  expect(readOnlyBrowser('navigate', { url: 'http://x' })).toBe(true)
  expect(readOnlyBrowser('computer', { action: 'screenshot' })).toBe(true)
  expect(readOnlyBrowser('computer', { action: 'left_click' })).toBe(false)
  expect(readOnlyBrowser('computer', { action: 'type' })).toBe(false)
  expect(readOnlyBrowser('computer', {})).toBe(false)
  expect(readOnlyBrowser('form_input', {})).toBe(false)
  expect(readOnlyBrowser('javascript_tool', {})).toBe(false)
})

test('声のお願いでも、読むだけのコマンドとページを開くのは通し、書くコマンドとクリックは止める', async ($, on) => {
  on('store.get', () => ({ value: undefined }))
  on('fs.write', () => ({ value: { version: 1 } }) as never)
  on('prompt.submit', (_, e) => ({ text: e.text }))
  on('tool.call', () => ({ result: {} }))

  await $.prompt.submit(said(VOICE))
  const call = (x: Record<string, unknown>) => $.tool.call(x as never)
  expect(denied(await call({ tool: 'Bash', command: 'curl -s -m 8 http://192.0.2.10:8796/api/status', description: 'x' }))).toBe('')
  expect(denied(await call({ tool: 'Bash', command: 'ps aux | grep ollama', description: 'x' }))).toBe('')
  expect(denied(await call({ tool: 'mcp__claude-in-chrome__navigate', url: 'http://x' }))).toBe('')
  expect(denied(await call({ tool: 'mcp__Claude_Browser__computer', action: 'screenshot' }))).toBe('')
  expect(denied(await call({ tool: 'Skill', skill: 'anthropic-skills:chrome-browser' }))).toBe('')
  expect(denied(await call({ tool: 'Bash', command: 'rm /tmp/x', description: 'x' }))).toContain('aichan-koe')
  expect(denied(await call({ tool: 'Bash', command: 'ssh win dir', description: 'x' }))).toContain('aichan-koe')
  expect(denied(await call({ tool: 'mcp__claude-in-chrome__computer', action: 'left_click' }))).toContain('aichan-koe')
  expect(denied(await call({ tool: 'Skill', skill: 'sns-video-post:sns-video-post' }))).toContain('aichan-koe')
  expect(denied(await call({ tool: 'mcp__terminal__run_in_terminal', command: 'ls' }))).toContain('aichan-koe')
})
