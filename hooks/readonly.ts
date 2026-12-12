// 声のお願いのあいだも通してよい「読むだけ」のコマンドとブラウザーの見分け（0.15.0・12/13 企画会議の決定）
// 読むだけ：一覧や記録を読む・ファイルを探す・係の様子（ps など）を見る・Web のページを読む。
// 書く・送る・動かす・消すもの、見分けられないもの（ssh・python・node・sh など）は、今までどおり止める。

// どの引数でも読むだけのコマンド
const PLAIN = new Set([
  'ls', 'cat', 'head', 'tail', 'grep', 'egrep', 'fgrep', 'wc', 'cut', 'tr', 'nl', 'column',
  'ps', 'pgrep', 'lsof', 'uptime', 'df', 'du', 'stat', 'which', 'whoami', 'sw_vers',
  'uname', 'pwd', 'echo', 'printf', 'true', 'jq', 'md5', 'shasum', 'basename', 'dirname', 'realpath',
  'readlink', 'id', 'diff', 'cmp', 'mdfind', 'mdls', 'ping', 'dig',
  'nslookup', 'host', 'cd', 'sleep', 'system_profiler', 'vm_stat', 'top', 'iostat',
])

// sort は -o（書き出し）のときだけ止める（-uo のようにまとめた形も）
const NO_OUT = /^-[^-]*o|^--output/

// find は消す・動かす・書き出す印があれば止める
const FIND_BAD = new Set(['-delete', '-exec', '-execdir', '-ok', '-okdir', '-fprint', '-fprint0', '-fprintf', '-fls'])

// curl は取ってくる（GET）だけ。送る・書き出す・設定を読む印は止める（-o /dev/null だけはよい）
const CURL_LONG_BAD = /^--(request|data|data-[\w-]+|form|form-string|upload-file|remote-name|remote-name-all|config|remote-header-name|json|user|cookie|cookie-jar|dump-header|output|output-dir|trace|trace-ascii|stderr|libcurl|etag-save|hsts|alt-svc)(=|$)/
// 1文字の印で通すもの（m w H A e は値をとるので、そのあとの文字は値）
const CURL_SAFE = new Set('sSfLkviIgN0123456'.split(''))
const CURL_VALUE = new Set('mwHAe'.split(''))
function curlOk(args: string[]): boolean {
  for (let i = 0; i < args.length; i++) {
    const a = args[i]!
    if (a.startsWith('--')) {
      if (a === '--output' && args[i + 1] === '/dev/null') continue
      if (a === '--output=/dev/null') continue
      if (CURL_LONG_BAD.test(a)) return false
      continue
    }
    if (!a.startsWith('-') || a === '-') continue
    const ls = a.slice(1)
    for (let k = 0; k < ls.length; k++) {
      const c = ls[k]!
      if (CURL_VALUE.has(c)) break
      if (c === 'o') {
        const rest = ls.slice(k + 1)
        if (rest === '/dev/null') break
        if (rest === '' && args[i + 1] === '/dev/null') break
        return false
      }
      if (!CURL_SAFE.has(c)) return false
    }
  }

  return true
}

// 1つの区切り（| ; && || と改行のあいだ）の単語
type Seg = string[]

// 文を単語と区切りに分ける。読めない形（$( や ` や <( >( や << や & だけ・ファイルへの書き出し）は null
function split(cmd: string): Seg[] | null {
  const segs: Seg[] = []
  let words: string[] = []
  let w = ''
  let has = false
  let q: '' | "'" | '"' = ''
  const push = (): void => {
    if (has) words.push(w)
    w = ''
    has = false
  }
  const end = (): void => {
    push()
    if (words.length > 0) segs.push(words)
    words = []
  }
  for (let i = 0; i < cmd.length; i++) {
    const c = cmd[i]!
    const n = cmd[i + 1] ?? ''
    if (q === "'") {
      if (c === "'") q = ''
      else w += c
      continue
    }
    if (c === '`') return null
    if (c === '$' && n === '(') return null
    if (q === '"') {
      if (c === '"') q = ''
      else if (c === '\\' && n !== '') {
        w += n
        i++
      } else w += c
      continue
    }
    if (c === "'" || c === '"') {
      q = c
      has = true
      continue
    }
    if (c === '\\' && n !== '') {
      if (n === '\n') {
        i++
        continue
      }
      w += n
      has = true
      i++
      continue
    }
    if (c === ' ' || c === '\t') {
      push()
      continue
    }
    if (c === '\n' || c === ';') {
      end()
      continue
    }
    if (c === '|') {
      end()
      if (n === '|') i++
      continue
    }
    if (c === '&') {
      if (n === '&') {
        end()
        i++
        continue
      }
      // &>/dev/null だけはよい
      const m = /^&>\s*\/dev\/null(?![^\s;|&])/.exec(cmd.slice(i))
      if (m === null) return null
      push()
      i += m[0].length - 1
      continue
    }
    if (c === '<') {
      if (n === '<' || n === '(') return null
      // 読み込み（< ファイル）はよい
      push()
      continue
    }
    if (c === '>') {
      if (n === '(') return null
      // 書き出しは /dev/null と 2>&1 だけ
      const fd = /^[12]$/.test(w) && has ? w : ''
      const rest = cmd.slice(i)
      const m = /^>>?\s*\/dev\/null(?![^\s;|&])/.exec(rest) ?? /^>&[12](?![^\s;|&])/.exec(rest)
      if (m === null) return null
      if (fd !== '') {
        w = ''
        has = false
      } else push()
      i += m[0].length - 1
      continue
    }
    w += c
    has = true
  }
  if (q !== '') return null
  end()

  return segs
}

function okSeg(s: Seg): boolean {
  const [head, ...args] = s
  if (head === undefined) return true
  // X=1 cmd の形・パスつきのコマンドは見分けないで止める
  if (/=/.test(head) || head.includes('/')) return false
  if (PLAIN.has(head)) return true
  switch (head) {
    case 'sort':
      return !args.some(a => NO_OUT.test(a))
    case 'find':
      return !args.some(a => FIND_BAD.has(a))
    case 'curl':
      return curlOk(args)
    case 'uniq':
      // uniq 入れ物 出し先 の形は書き出すので止める
      return args.filter(a => !a.startsWith('-')).length <= 1
    case 'hostname':
      return args.every(a => a === '-s' || a === '-f')
    case 'ifconfig':
      return args.length === 0 || (args.length === 1 && /^(-a|-l|[a-z]+[0-9]*)$/.test(args[0]!))
    case 'plutil':
      return args[0] === '-p' || args[0] === '-lint'
    case 'date':
      return args.every(a => a.startsWith('+') || a === '-u' || a === '-R')
    case 'sed':
      // sed は -n と p だけの読み出し（例：sed -n 1,20p）
      return args.every(a => !a.startsWith('-') || a === '-n' || a === '-E') &&
        args.some(a => a === '-n') &&
        args.filter(a => !a.startsWith('-')).slice(0, 1).every(a => /^[0-9,$p; ]+$/.test(a))
    case 'launchctl':
      return args[0] === 'list' || args[0] === 'print'
    case 'defaults':
      return args[0] === 'read'
    case 'pmset':
      return args[0] === '-g'
    case 'tailscale':
      return args[0] === 'status' || args[0] === 'ip'
    case 'git':
      return ['status', 'log', 'diff', 'show', 'rev-parse', 'ls-files'].includes(args[0] ?? '') &&
        !args.some(a => a.startsWith('--output') || a === '--ext-diff' || a.startsWith('--textconv'))
    default:
      return false
  }
}

// コマンド（Bash）が読むだけなら true
export function readOnlyCommand(cmd: string): boolean {
  if (cmd.trim() === '') return false
  const segs = split(cmd)
  if (segs === null) return false

  return segs.every(okSeg)
}

// ブラウザーの道具で、読むだけの動き（開く・写す・転がす）なら true（名前は mcp__ の終わり）
const LOOK = new Set(['screenshot', 'scroll', 'scroll_to', 'zoom', 'wait'])
export function readOnlyBrowser(last: string, a: Record<string, unknown>): boolean {
  if (last === 'navigate' || last === 'tabs_create' || last === 'tabs_create_mcp' || last === 'select_browser') {
    return true
  }
  if (last === 'tabs_close' || last === 'tabs_close_mcp') return true
  if (last === 'computer') return typeof a.action === 'string' && LOOK.has(a.action)

  return false
}

// 道具の使い方を読むだけのスキル（ブラウザーを使う前に読む決まりのもの）
export const READ_SKILLS = new Set(['anthropic-skills:chrome-browser', 'chrome-browser'])
