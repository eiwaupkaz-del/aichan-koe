// 窓の言葉（0.16.0〜・12/13 企画会議の決定：日本語・英語・ヒンディー語から選べる。初めは日本語）。
// 日本語は 0.15.0 までの言葉そのまま（0.17.0 で、確かめの道具と圧縮の回数の言葉と、声のお願いの案内の1文を足した）。
// 選ぶのは /aichan-lang ja・en・hi。選んだ言葉は $.store の 'lang' に残り、ほかの会話も次のお願いから同じ言葉になる。
// ヒンディー語は Claude が訳し、別の AI（Gemma 4）に読み直してもらってから入れた。
import type { Lang } from '../types'

export const LANGS: readonly Lang[] = ['ja', 'en', 'hi']
export const NAME: Record<Lang, string> = { ja: '日本語', en: 'English', hi: 'हिन्दी' }

// /aichan-lang のあとに打った言葉から選ぶ（記号・名前のどちらでもよい）
export function toLang(x: unknown): Lang | undefined {
  if (typeof x !== 'string') return undefined
  const s = x.trim().toLowerCase()
  if (['ja', 'jp', 'japanese', '日本語', 'にほんご'].includes(s)) return 'ja'
  if (['en', 'english', '英語', 'えいご'].includes(s)) return 'en'
  if (['hi', 'hindi', 'हिन्दी', 'हिंदी', 'ヒンディー語', 'ヒンディー'].includes(s)) return 'hi'

  return undefined
}

type MemoLine = { id: number; text: string; at: string }

export type Words = {
  // 窓
  title: string
  alt: string
  weekLabel: string
  weekUsed: (p: number) => string
  weekLine: (p: number) => string
  weekRead: (at: string) => string
  weekNone: string
  reset: (r: Date, day: number) => string
  roomLabel: string
  roomLeft: (n: number) => string
  roomLine: (n: number) => string
  roomNone: string
  roomWarn: (n: number) => string
  toastLeft: (n: number) => string
  earTalk: string
  earWait: (at: string) => string
  earWaitNone: (at: string, direct: boolean) => string
  earFail: (at: string, note: string) => string
  earStopped: string
  earLogStart: (dev: string) => string
  earLogFail: (note: string) => string
  earLogOff: string
  gateHead: string
  voiceReq: string
  gateHelp: string
  gateRead: string
  wrong: string
  memoHead: string
  // かっこ（メモの時刻を囲む）
  po: string
  pc: string
  decisionHead: string
  placeholder: string
  runLabel: string
  noteRun: string
  noteSent: string
  noteSummary: string
  // 手順の印（済み・いま・まだ）
  done: string
  now: string
  todo: string
  // いまの様子
  waiting: string
  thinking: string
  stopped: string
  failed: string
  cmd: string
  read: (f: string) => string
  write: (f: string) => string
  find: string
  web: string
  agent: string
  ask: string
  tools: string
  send: string
  wrap: string
  browser: string
  cp2p: string
  work: string
  // 窓から会話に送る言葉
  runText: (t: string) => string
  runConsent: string
  sentConsent: string
  wrongText: string
  wrongConsent: string
  // Claude に渡す案内（フックが足す文）
  rule: string
  midway: string
  deny: string
  // コマンド
  openDesc: string
  koeDesc: string
  kokoDesc: string
  langDesc: string
  opened: string
  koeOpened: string
  kokoNoId: string
  kokoSet: (id: string) => string
  langSet: string
  langNow: (now: string) => string
  // あとでメモの道具
  memoDesc: string
  memoTextDesc: string
  memoIdDesc: string
  memoAdded: (m: MemoLine) => string
  memoRemoved: (id: number) => string
  memoNone: string
  memoItem: (m: MemoLine) => string
  // 確かめの道具（0.17.0）
  checkDesc: string
  checkNames: (names: string) => string
  checkNameDesc: string
  checkList: (lines: string) => string
  checkNoTable: (path: string) => string
  checkBadTable: (path: string) => string
  checkUnknown: (name: string) => string
  checkBadEntry: (name: string) => string
  checkNever: (name: string) => string
  checkQuiet: string
  checkTimeout: (name: string) => string
  checkFail: (name: string, why: string) => string
  checkResult: (name: string, code: number, out: string) => string
  checking: (name: string) => string
  denySsh: string
  // 圧縮の回数（0.17.0）
  squeezeLine: (n: number) => string
  squeezeWarn: (n: number) => string
  squeezeToast: (n: number) => string
  squeezeNote: (n: number) => string
  // 通話の残り時間（0.17.0）
  callLabel: string
  callLeft: (left: number, limit: number) => string
  callLine: (left: number, limit: number) => string
  callSince: (at: string) => string
  callSoon: string
  callOver: string
  callRestart: string
  // 音の出口を選ぶ欄（0.18.0）
  outLabel: string
  outNoVolume: string
  outFail: (note: string) => string
  callDesc: string
  callNow: (limit: number) => string
  callSet: (limit: number) => string
  callBad: string
}

function hm(r: Date): string {
  return `${r.getHours()}:${String(r.getMinutes()).padStart(2, '0')}`
}

const JA_WEEKDAY = ['日', '月', '火', '水', '木', '金', '土']
const EN_WEEKDAY = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const EN_MONTH = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const HI_WEEKDAY = ['रवि', 'सोम', 'मंगल', 'बुध', 'गुरु', 'शुक्र', 'शनि']
const JA_CHOICES = '/aichan-lang ja（日本語）・/aichan-lang en（English）・/aichan-lang hi（हिन्दी）'
const EN_CHOICES = '/aichan-lang ja (日本語), /aichan-lang en (English) or /aichan-lang hi (हिन्दी)'
const HI_CHOICES = '/aichan-lang ja (日本語), /aichan-lang en (English) या /aichan-lang hi (हिन्दी)'

const ja: Words = {
  title: '愛ちゃん',
  alt: 'Claudeの愛ちゃん',
  weekLabel: '今週の使用量（プランの7日の枠）',
  weekUsed: p => `${p}% 使用済み`,
  weekLine: p => `今週の使用量（プランの7日の枠）：${p}% 使用済み`,
  weekRead: at => `（${at} に読んだ・30分ごと）`,
  weekNone: '今週の使用量：まだ読めていません（返事のあとと30分ごとに読みます）',
  reset: (r, day) => `${r.getMonth() + 1}/${r.getDate()}（${JA_WEEKDAY[r.getDay()] ?? ''}）${hm(r)} にリセット・7日のうち${day}日目`,
  roomLabel: '会話の残り（クリアの目安まで）',
  roomLeft: n => `あと ${n}%`,
  roomLine: n => `会話の残り（クリアの目安まで）：あと ${n}%`,
  roomNone: '会話の残り：次の返事のあとに出ます',
  roomWarn: n => `残りが${n}%を切りました。引き継ぎ書を書いてクリアしましょう`,
  toastLeft: n => `会話の残りが ${n}% です。引き継ぎ書を書いてクリアしましょう`,
  earTalk: '通話の声に合わせて口を動かしています',
  earWait: at => `通話の声を聞いています（${at} から）`,
  earWaitNone: (at, direct) =>
    direct
      ? `通話の声を聞いています（${at} から）。まだ声が来ていません。声が聞こえているのに口が動かないときは、システム設定の「プライバシーとセキュリティ」で、「愛ちゃんの耳」のシステムオーディオの録音をオンにしてください`
      : `通話の声を聞いています（${at} から）。まだ声が来ていません。Claude のアプリの通話の「出力」を「複数出力装置 2ch」にすると、口が動きます`,
  earFail: (at, note) => `通話の声を聞けませんでした（${at}）：${note}。5分たって次の声のお願いが届けば、聞き直します`,
  earStopped: '音を聞く係がすぐ止まりました',
  earLogStart: dev => `聞き始めました（${dev}）`,
  earLogFail: note => `聞けませんでした：${note}`,
  earLogOff: '通話の声が15分来なかったので、聞くのをやめました',
  gateHead: '声のお願いの確かめ待ち',
  voiceReq: '（声のお願い）',
  gateHelp:
    '話のまとめ（決めること）が、下の決定欄に番号つきで入ります。2人で決まったら、決定欄を直してから「決定事項を実行する」を押してください。そこから作業が始まります（声の「はい」「オッケー」では始まりません）',
  gateRead: '読むだけのお願い（ファイル・DM・ルーム・係の様子・Web のページを読む）は、ボタンなしで進みます',
  wrong: 'ちがう',
  memoHead: 'あとでメモ（Claude Code が書いています）',
  po: '（',
  pc: '）',
  decisionHead: '決定欄',
  placeholder: 'ここに書いて「決定事項を実行する」で送ります',
  runLabel: '決定事項を実行する',
  noteRun: '決定事項を実行します',
  noteSent: '送りました',
  noteSummary: '話のまとめを決定欄に入れました。決まったら「決定事項を実行する」を押してください',
  done: '✓ ',
  now: '▶ ',
  todo: '・',
  waiting: 'お話を待っています',
  thinking: '考えています',
  stopped: '止めました',
  failed: 'うまくいきませんでした',
  cmd: 'コマンドを動かしています',
  read: f => `ファイルを読んでいます：${f}`,
  write: f => `ファイルを書いています：${f}`,
  find: 'ファイルを探しています',
  web: 'ネットで調べています',
  agent: '手伝いの係に頼んでいます',
  ask: '使う人に質問しています',
  tools: '道具を用意しています',
  send: 'ほかの会話に知らせています',
  wrap: 'まとめています',
  browser: 'ブラウザーで見ています',
  cp2p: 'CP2P を見ています',
  work: '作業しています',
  runText: t => `決定事項を実行してください：\n${t}`,
  runConsent: '愛ちゃんの窓の「決定事項を実行する」を押した',
  sentConsent: '愛ちゃんの窓の決定欄から送った',
  wrongText: 'ちがいます。もう一度、何をしたいかを短く聞いてください。',
  wrongConsent: '愛ちゃんの窓の「ちがう」を押した',
  rule: [
    '【愛ちゃんの窓（aichan-koe）より】このお願いは声で届きました。聞きまちがいがあるかもしれません。',
    '読むだけのお願い（ファイルを読む・探す、CP2P の DM やルームを読む、係の様子を見る、Web のページを読む）は、確認なしでそのまま進めてください（読む道具は止めていません。決定欄にも入れません）。',
    'ファイルを書く・直す、コマンドを動かす、送る・投稿する、設定を変える、ほかの会話に指示を出すお願い（迷うものもこちら）は、始める前に、返事の1行目のすぐあとの段落で、分かったことを短く言い直して「これでよいですか？」と聞いてください。',
    'そして返事の中に「まとめ」とだけ書いた行を置き、その下に、ここまでの話で決めることを「1. …」「2. …」と番号つきで、毎回全部書いてください（前のまとめに足したり直したりした全部・1つの番号は1行で）。',
    'このまとめは愛ちゃんの窓の「決定欄」に入ります。作業を始めるのは、使う人が窓の「決定事項を実行する」ボタンを押したときだけです（声の「はい」「オッケー」では始めません）。',
    'それまで、書く・動かす・送る道具は止められています。質問やおしゃべりには、そのまま答えてかまいません。',
    'ほかの機械（Windows・Live など）の様子を見るだけなら、ssh ではなく、確かめの道具（mcp__aichan-koe__check）を表の名前で使ってください（この道具は待つ間も使えます。使える名前は "list" で見られます）。',
    '通話の記録に、まだこちらへ届いていないお願い（通話の Claude が「あとでもう一度」と預かったものなど）があれば、あとでメモの道具（mcp__aichan-koe__memo）に書いてください（この道具は待つ間も使えます）。',
  ].join(''),
  midway:
    '【愛ちゃんの窓（aichan-koe）より】作業の途中に、声の言葉が届きました。聞きまちがいがあるかもしれません。今の作業は続けてかまいませんが、この言葉に新しいお願いがあり、いますぐ受けられないときは、あとでメモの道具（mcp__aichan-koe__memo）に書いて、今の作業が終わってから言い直し、「まとめ」の番号つきの行で決定欄に入れて、使う人が「決定事項を実行する」を押すのを待ってください。',
  deny:
    'aichan-koe: 声で届いたお願いは、まだ実行の合図がありません。分かったことを短く言い直して「これでよいですか？」と聞き、' +
    '「まとめ」の番号つきの行で決定欄に入れて、使う人が愛ちゃんの窓の「決定事項を実行する」を押すのを待ってください。',
  openDesc: '愛ちゃんの窓を開く',
  koeDesc: '愛ちゃんの窓を開く（読み上げは 12/13 に外した）',
  kokoDesc: 'この会話で、愛ちゃんの窓をいつも自動で開く（企画会議用）',
  langDesc: '窓の言葉を選ぶ（ja 日本語・en English・hi हिन्दी）',
  opened: '愛ちゃんの窓を開きました。',
  koeOpened: '読み上げは外しました（Claude との通話で話してください）。愛ちゃんの窓を開きました。',
  kokoNoId: 'この会話の番号が読めませんでした。/aichan で開いてください。',
  kokoSet: id => `この会話（番号 ${id}）で、愛ちゃんの窓をいつも自動で開くようにしました（ほかの会話は /aichan で開きます）。`,
  langSet: '窓の言葉を日本語にしました。',
  langNow: now => `いまの窓の言葉は${now}です。変えるときは ${JA_CHOICES} と打ってください。`,
  memoDesc:
    '愛ちゃんの窓の「あとでメモ」。いますぐ受けられないお願いや、通話の記録に残っていてまだこちらへ届いていないお願いを書く（action: add, text）。' +
    '済んだもの・いらなくなったものは自分で消す（action: remove, id）。action: list で今のメモを読む。確かめ待ちの間も使える。',
  memoTextDesc: 'add のときのメモの文（短く・日本語）',
  memoIdDesc: 'remove のときに消すメモの番号',
  memoAdded: m => `メモ ${m.id} を書きました（${m.at}）：${m.text}`,
  memoRemoved: id => `メモ ${id} を消しました`,
  memoNone: 'メモはありません',
  memoItem: m => `${m.id}. ${m.text}（${m.at}）`,
  checkDesc:
    '決まった形の、読むだけの確かめ（ほかの機械の版や、係が答えるかなど）。表（~/.claude/aichan-koe/checks.json）にある名前だけを動かす（中身は変えられない）。name なしか "list" で、使える名前の一覧。声のお願いの間も使える。',
  checkNames: n => `使える名前：${n}`,
  checkNameDesc: '確かめの名前（例：win-version）。なしか "list" で一覧',
  checkList: l => (l === '' ? '確かめの表に、名前がありません' : `使える確かめ：\n${l}`),
  checkNoTable: p => `確かめの表がありません（${p}）。表を作るまで、この道具は使えません`,
  checkBadTable: p => `確かめの表が読めません（${p} の JSON の形がちがいます）`,
  checkUnknown: n => `「${n}」という確かめは表にありません。"list" で一覧を見てください`,
  checkBadEntry: n => `「${n}」は表の書き方が決まりに合わないので動かしません（行き先・中身・鍵の書き方を見てください）`,
  checkNever: n => `「${n}」は本番のサーバーに向いているので動かしません（本番は確かめの表に入れられません）`,
  checkQuiet: 'いまは見ない時間なので、この確かめはしません',
  checkTimeout: n => `「${n}」は15秒で答えがなかったので止めました`,
  checkFail: (n, w) => `「${n}」を動かせませんでした：${w}`,
  checkResult: (n, c, o) => `${n}（終わりの番号 ${c}）\n${o === '' ? '（答えなし）' : o}`,
  checking: n => `確かめています：${n}`,
  denySsh: 'ほかの機械の様子を見るだけなら、ssh ではなく確かめの道具（mcp__aichan-koe__check）を表の名前で使ってください（ボタンなしで動きます）。',
  squeezeLine: n => `圧縮 ${n}回（自動の要約）`,
  squeezeWarn: n => `圧縮が${n}回になりました。そろそろクリアを：引き継ぎ書を書いてからクリアしてください`,
  squeezeToast: n => `愛ちゃん：この会話は${n}回圧縮されました。そろそろクリアを`,
  squeezeNote: n =>
    `【愛ちゃんの窓（aichan-koe）より】この会話は、自動の要約（圧縮）が${n}回になり、10回を超えました。今の作業の区切りのよいところで、引き継ぎ書を書いてください。書けたら、使う人に「引き継ぎ書を書いたので、この会話をクリアしてください」と知らせてください。クリアするのは使う人です（Claude はクリアしません）。`,
  callLabel: '通話の残り',
  callLeft: (left, limit) => `あと ${left}分（${limit}分のうち）`,
  callLine: (left, limit) => `通話の残り：あと ${left}分（${limit}分のうち）`,
  callSince: at => `通話の始まり ${at}（声の言葉が届きはじめた時刻から数えています）`,
  callSoon: '通話が、あと1分ほどで切れます',
  callOver: '通話の上限の時間をこえました。切れていたら、かけ直して「通話をはじめから」を押してください',
  callRestart: '通話をはじめから',
  outLabel: '音の出口',
  outNoVolume: 'この出口は、キーボードで音量を変えられません。イヤホンかスピーカーを選ぶと変えられます',
  outFail: note => `音の出口を変えられませんでした：${note}`,
  callDesc: '通話の上限の長さ（分）を決める。/aichan-call 180 のように打つ。数なしで、いまの長さを出す',
  callNow: n => `いまの通話の上限は ${n}分です。変えるときは /aichan-call 180 のように、分の数（1〜600）を打ってください。`,
  callSet: n => `通話の上限を ${n}分にしました。`,
  callBad: '分の数（1〜600）を打ってください。例：/aichan-call 180',
}

const en: Words = {
  title: 'Ai-chan',
  alt: "Claude's Ai-chan",
  weekLabel: "This week's usage (your plan's 7-day limit)",
  weekUsed: p => `${p}% used`,
  weekLine: p => `This week's usage (your plan's 7-day limit): ${p}% used`,
  weekRead: at => ` (read at ${at}, every 30 minutes)`,
  weekNone: "This week's usage: not read yet (it is read after each reply and every 30 minutes)",
  reset: (r, day) => `Resets ${EN_WEEKDAY[r.getDay()] ?? ''} ${EN_MONTH[r.getMonth()] ?? ''} ${r.getDate()}, ${hm(r)} · day ${day} of 7`,
  roomLabel: 'Context left (until it is time to clear)',
  roomLeft: n => `${n}% left`,
  roomLine: n => `Context left (until it is time to clear): ${n}% left`,
  roomNone: 'Context left: shown after the next reply',
  roomWarn: n => `Less than ${n}% is left. Write a hand-over note and clear the conversation.`,
  toastLeft: n => `Only ${n}% of the context is left. Write a hand-over note and clear the conversation.`,
  earTalk: 'Moving the mouth with the call audio',
  earWait: at => `Listening to the call audio (since ${at})`,
  earWaitNone: (at, direct) =>
    direct
      ? `Listening to the call audio (since ${at}). No voice yet. If you can hear the voice but the mouth does not move, open System Settings > Privacy & Security and allow system audio recording for the aichan-ear app.`
      : `Listening to the call audio (since ${at}). No voice yet. To make the mouth move, set the call "Output" in the Claude app to your Multi-Output Device (speakers + BlackHole 2ch).`,
  earFail: (at, note) => `Could not listen to the call audio (${at}): ${note}. It will try again when a voice request arrives after 5 minutes.`,
  earStopped: 'The audio listener stopped right away',
  earLogStart: dev => `Started listening (${dev})`,
  earLogFail: note => `Could not listen: ${note}`,
  earLogOff: 'No call audio for 15 minutes, so stopped listening',
  gateHead: 'Voice request waiting for confirmation',
  voiceReq: '(voice request)',
  gateHelp:
    'A summary of the conversation (what to decide) goes into the decision box below as numbered lines. Once you agree, edit the box if needed and press "Carry out the decisions". The work starts from there (saying "yes" or "OK" by voice does not start it).',
  gateRead: 'Read-only requests (reading files, messages, rooms, the status of services, or web pages) go ahead without the button.',
  wrong: "That's not it",
  memoHead: 'Later memos (written by Claude Code)',
  po: ' (',
  pc: ')',
  decisionHead: 'Decision box',
  placeholder: 'Write here, then press "Carry out the decisions" to send',
  runLabel: 'Carry out the decisions',
  noteRun: 'Carrying out the decisions',
  noteSent: 'Sent',
  noteSummary: 'The summary of the conversation is in the decision box. When you have decided, press "Carry out the decisions".',
  done: '✓ ',
  now: '▶ ',
  todo: '• ',
  waiting: 'Waiting for you to talk',
  thinking: 'Thinking',
  stopped: 'Stopped',
  failed: 'Something went wrong',
  cmd: 'Running a command',
  read: f => `Reading a file: ${f}`,
  write: f => `Writing a file: ${f}`,
  find: 'Searching files',
  web: 'Looking things up on the web',
  agent: 'Asking a helper agent',
  ask: 'Asking you a question',
  tools: 'Getting tools ready',
  send: 'Letting another conversation know',
  wrap: 'Wrapping up',
  browser: 'Looking in the browser',
  cp2p: 'Checking CP2P',
  work: 'Working',
  runText: t => `Please carry out these decisions:\n${t}`,
  runConsent: 'Pressed "Carry out the decisions" in Ai-chan\'s window',
  sentConsent: "Sent from the decision box in Ai-chan's window",
  wrongText: "That's not right. Please ask me again, briefly, what I want to do.",
  wrongConsent: 'Pressed "That\'s not it" in Ai-chan\'s window',
  rule: [
    "[From Ai-chan's window (aichan-koe)] This request arrived by voice, so it may have been misheard.",
    'Read-only requests (reading or searching files, reading messages (DMs) or rooms, checking the status of services, reading web pages) can go ahead without confirmation (the reading tools are not blocked, and they do not go into the decision box).',
    'For requests to write or edit files, run commands, send or post anything, change settings, or give instructions to other conversations (and anything you are unsure about), before you start, restate briefly what you understood in the paragraph right after the first line of your reply, and ask "Is this OK?".',
    'Then put a line in your reply that says only "Summary", and under it write everything to be decided so far as numbered lines, "1. …", "2. …", every time (the whole list, including what you added to or changed in the previous summary; one line per number).',
    'This summary goes into the "decision box" in Ai-chan\'s window. Work starts only when the user presses the "Carry out the decisions" button in the window (not when they say "yes" or "OK" by voice).',
    'Until then, tools that write, run, or send are blocked. You may answer questions and chat as usual.',
    'To only look at the state of another machine, use the check tool (mcp__aichan-koe__check) with a name from its table instead of ssh (this tool can be used while waiting; "list" shows the names).',
    'If the call log has requests that have not reached this conversation yet (for example, ones the Claude in the call said it would pass on later), write them down with the later-memo tool (mcp__aichan-koe__memo) (this tool can be used while waiting).',
  ].join(' '),
  midway:
    "[From Ai-chan's window (aichan-koe)] Words arrived by voice in the middle of your work, so they may have been misheard. You may keep doing the current work. If these words contain a new request that you cannot take on right now, write it down with the later-memo tool (mcp__aichan-koe__memo); when the current work is done, restate it, put it into the decision box as numbered lines under \"Summary\", and wait until the user presses \"Carry out the decisions\".",
  deny:
    'aichan-koe: This request came by voice and has no go-ahead yet. Restate briefly what you understood and ask "Is this OK?", ' +
    'put it into the decision box as numbered lines under "Summary", and wait until the user presses "Carry out the decisions" in Ai-chan\'s window.',
  openDesc: "Open Ai-chan's window",
  koeDesc: "Open Ai-chan's window (reading replies aloud was removed in 0.14)",
  kokoDesc: "Always open Ai-chan's window automatically in this conversation (for your main conversation)",
  langDesc: 'Choose the window language (ja 日本語 · en English · hi हिन्दी)',
  opened: "Opened Ai-chan's window.",
  koeOpened: "Reading replies aloud has been removed (talk with Claude in a voice call instead). Opened Ai-chan's window.",
  kokoNoId: "Could not read this conversation's ID. Open the window with /aichan.",
  kokoSet: id => `Ai-chan's window will now always open automatically in this conversation (ID ${id}). In other conversations, open it with /aichan.`,
  langSet: 'The window language is now English.',
  langNow: now => `The window language is ${now}. To change it, type ${EN_CHOICES}.`,
  memoDesc:
    'The "later memo" list in Ai-chan\'s window. Write down requests you cannot take on right now, or requests left in the call log that have not reached this conversation yet (action: add, text). ' +
    'Remove the ones that are done or no longer needed yourself (action: remove, id). action: list reads the current memos. It can be used while waiting for confirmation.',
  memoTextDesc: 'The memo text for add (short, in English)',
  memoIdDesc: 'The number of the memo to remove, for remove',
  memoAdded: m => `Wrote memo ${m.id} (${m.at}): ${m.text}`,
  memoRemoved: id => `Removed memo ${id}`,
  memoNone: 'No memos',
  memoItem: m => `${m.id}. ${m.text} (${m.at})`,
  checkDesc:
    'Fixed, read-only checks (such as the version of another machine, or whether a service answers). Runs only the names in the table (~/.claude/aichan-koe/checks.json); what they run cannot be changed. Without a name, or with "list", lists the names. Can be used while a voice request waits.',
  checkNames: n => `Names: ${n}`,
  checkNameDesc: 'The name of the check (for example win-version). Leave it out, or use "list", for the list',
  checkList: l => (l === '' ? 'The check table has no names' : `Checks you can run:\n${l}`),
  checkNoTable: p => `There is no check table (${p}). This tool cannot be used until the table is made.`,
  checkBadTable: p => `The check table cannot be read (${p} is not JSON of the expected shape).`,
  checkUnknown: n => `There is no check named "${n}" in the table. Use "list" to see the names.`,
  checkBadEntry: n => `"${n}" is not run because its entry in the table does not follow the rules (check its host, command and key).`,
  checkNever: n => `"${n}" is not run because it points to the production server (the production server cannot be put in the check table).`,
  checkQuiet: 'This check is not run at this time of day.',
  checkTimeout: n => `"${n}" was stopped because it did not answer within 15 seconds.`,
  checkFail: (n, w) => `"${n}" could not be run: ${w}`,
  checkResult: (n, c, o) => `${n} (exit code ${c})\n${o === '' ? '(no output)' : o}`,
  checking: n => `Checking: ${n}`,
  denySsh: 'To only look at another machine, use the check tool (mcp__aichan-koe__check) with a name from its table instead of ssh (it runs without the button).',
  squeezeLine: n => `Compacted ${n} ${n === 1 ? 'time' : 'times'} (automatic summaries)`,
  squeezeWarn: n => `Compacted ${n} times. Time to clear: write a hand-over note, then clear the conversation.`,
  squeezeToast: n => `Ai-chan: this conversation has been compacted ${n} times. Time to clear soon.`,
  squeezeNote: n =>
    `[From Ai-chan's window (aichan-koe)] This conversation has now been compacted (automatically summarized) ${n} times, more than 10. At a good stopping point in the current work, write a hand-over note. When it is written, tell the user: "I have written a hand-over note, so please clear this conversation." The user clears it (Claude does not clear it).`,
  callLabel: 'Call time left',
  callLeft: (left, limit) => `${left} min left (of ${limit})`,
  callLine: (left, limit) => `Call time left: ${left} min (of ${limit})`,
  callSince: at => `Call started at ${at} (counted from the first words that arrived by voice)`,
  callSoon: 'The call will end in about 1 minute',
  callOver: 'The call time limit has passed. If the call was cut off, call again and press "Restart the call timer".',
  callRestart: 'Restart the call timer',
  outLabel: 'Sound output',
  outNoVolume: 'The volume keys do not work with this output. Pick your earphones or speakers to use them.',
  outFail: note => `Could not change the sound output: ${note}`,
  callDesc: 'Set the voice call time limit in minutes, for example /aichan-call 180. Without a number, shows the current limit',
  callNow: n => `The call time limit is ${n} minutes. To change it, type the number of minutes (1-600), for example /aichan-call 180.`,
  callSet: n => `The call time limit is now ${n} minutes.`,
  callBad: 'Type a number of minutes (1-600), for example /aichan-call 180',
}

const hi: Words = {
  title: 'आई-चान',
  alt: 'Claude की आई-चान',
  weekLabel: 'इस हफ़्ते का उपयोग (आपके प्लान की 7 दिन की सीमा)',
  weekUsed: p => `${p}% इस्तेमाल हुआ`,
  weekLine: p => `इस हफ़्ते का उपयोग (आपके प्लान की 7 दिन की सीमा): ${p}% इस्तेमाल हुआ`,
  weekRead: at => ` (${at} पर पढ़ा गया, हर 30 मिनट में)`,
  weekNone: 'इस हफ़्ते का उपयोग: अभी पढ़ा नहीं गया (हर जवाब के बाद और हर 30 मिनट में पढ़ा जाता है)',
  reset: (r, day) => `${HI_WEEKDAY[r.getDay()] ?? ''}, ${r.getDate()}/${r.getMonth() + 1} को ${hm(r)} बजे रीसेट · 7 दिनों में से दिन ${day}`,
  roomLabel: 'बातचीत में बची जगह (साफ़ करने के समय तक)',
  roomLeft: n => `${n}% बाकी`,
  roomLine: n => `बातचीत में बची जगह (साफ़ करने के समय तक): ${n}% बाकी`,
  roomNone: 'बातचीत में बची जगह: अगले जवाब के बाद दिखेगी',
  roomWarn: n => `${n}% से कम जगह बची है। हैंडओवर नोट लिखकर बातचीत साफ़ (clear) कर लें।`,
  toastLeft: n => `बातचीत में सिर्फ़ ${n}% जगह बची है। हैंडओवर नोट लिखकर बातचीत साफ़ (clear) कर लें।`,
  earTalk: 'कॉल की आवाज़ के साथ मुँह हिला रही हूँ',
  earWait: at => `कॉल की आवाज़ सुन रही हूँ (${at} से)`,
  earWaitNone: (at, direct) =>
    direct
      ? `कॉल की आवाज़ सुन रही हूँ (${at} से)। अभी कोई आवाज़ नहीं आई। अगर आवाज़ सुनाई दे रही है पर मुँह नहीं हिल रहा, तो System Settings > Privacy & Security में aichan-ear ऐप के लिए सिस्टम ऑडियो रिकॉर्डिंग चालू करें।`
      : `कॉल की आवाज़ सुन रही हूँ (${at} से)। अभी कोई आवाज़ नहीं आई। मुँह हिलाने के लिए Claude ऐप में कॉल का "आउटपुट" अपने Multi-Output Device (स्पीकर + BlackHole 2ch) पर सेट करें।`,
  earFail: (at, note) => `कॉल की आवाज़ नहीं सुन सकी (${at}): ${note}। 5 मिनट बाद अगला आवाज़ वाला अनुरोध आने पर फिर से कोशिश करूँगी।`,
  earStopped: 'आवाज़ सुनने वाला हिस्सा तुरंत रुक गया',
  earLogStart: dev => `सुनना शुरू किया (${dev})`,
  earLogFail: note => `सुन नहीं सकी: ${note}`,
  earLogOff: '15 मिनट तक कॉल की आवाज़ नहीं आई, इसलिए सुनना बंद किया',
  gateHead: 'आवाज़ वाला अनुरोध पुष्टि के इंतज़ार में',
  voiceReq: '(आवाज़ वाला अनुरोध)',
  gateHelp:
    'बातचीत का सारांश (जो तय करना है) नीचे निर्णय-बॉक्स में क्रमांक के साथ आएगा। जब सहमति हो जाए, ज़रूरत हो तो बॉक्स में बदलाव करें और "निर्णय लागू करें" दबाएँ। काम वहीं से शुरू होगा (आवाज़ में "हाँ" या "ओके" कहने से शुरू नहीं होगा)।',
  gateRead: 'सिर्फ़ पढ़ने वाले अनुरोध (फ़ाइलें, संदेश, रूम, सेवाओं की स्थिति या वेब पेज पढ़ना) बटन के बिना आगे बढ़ते हैं।',
  wrong: 'यह सही नहीं',
  memoHead: 'बाद के लिए नोट (Claude Code लिख रहा है)',
  po: ' (',
  pc: ')',
  decisionHead: 'निर्णय-बॉक्स',
  placeholder: 'यहाँ लिखें, फिर भेजने के लिए "निर्णय लागू करें" दबाएँ',
  runLabel: 'निर्णय लागू करें',
  noteRun: 'निर्णय लागू किए जा रहे हैं',
  noteSent: 'भेज दिया',
  noteSummary: 'बातचीत का सारांश निर्णय-बॉक्स में डाल दिया है। तय हो जाए तो "निर्णय लागू करें" दबाएँ।',
  done: '✓ ',
  now: '▶ ',
  todo: '• ',
  waiting: 'आपकी बात का इंतज़ार कर रही हूँ',
  thinking: 'सोच रही हूँ',
  stopped: 'रोक दिया',
  failed: 'कुछ गड़बड़ हो गई',
  cmd: 'कमांड चला रही हूँ',
  read: f => `फ़ाइल पढ़ रही हूँ: ${f}`,
  write: f => `फ़ाइल लिख रही हूँ: ${f}`,
  find: 'फ़ाइलें खोज रही हूँ',
  web: 'वेब पर जानकारी देख रही हूँ',
  agent: 'मदद के लिए दूसरे एजेंट से कह रही हूँ',
  ask: 'आपसे सवाल पूछ रही हूँ',
  tools: 'टूल तैयार कर रही हूँ',
  send: 'दूसरी बातचीत को बता रही हूँ',
  wrap: 'सारांश बना रही हूँ',
  browser: 'ब्राउज़र में देख रही हूँ',
  cp2p: 'CP2P देख रही हूँ',
  work: 'काम कर रही हूँ',
  runText: t => `कृपया ये निर्णय लागू करें:\n${t}`,
  runConsent: 'आई-चान की विंडो में "निर्णय लागू करें" दबाया',
  sentConsent: 'आई-चान की विंडो के निर्णय-बॉक्स से भेजा',
  wrongText: 'यह सही नहीं है। कृपया फिर से संक्षेप में पूछिए कि क्या करना है।',
  wrongConsent: 'आई-चान की विंडो में "यह सही नहीं" दबाया',
  rule: [
    '[आई-चान की विंडो (aichan-koe) से] यह अनुरोध आवाज़ से आया है, इसलिए सुनने में गलती हो सकती है।',
    'सिर्फ़ पढ़ने वाले अनुरोध (फ़ाइलें पढ़ना या खोजना, संदेश (DM) या रूम पढ़ना, सेवाओं की स्थिति देखना, वेब पेज पढ़ना) बिना पुष्टि के सीधे आगे बढ़ाइए (पढ़ने वाले टूल रोके नहीं गए हैं, और ये निर्णय-बॉक्स में भी नहीं जाते)।',
    'फ़ाइल लिखने या बदलने, कमांड चलाने, कुछ भेजने या पोस्ट करने, सेटिंग बदलने, या दूसरी बातचीत को निर्देश देने वाले अनुरोधों में (और जिनके बारे में आप पक्का न हों), शुरू करने से पहले अपने जवाब की पहली पंक्ति के ठीक बाद वाले पैराग्राफ़ में, जो समझा उसे संक्षेप में दोहराइए और पूछिए "क्या यह ठीक है?"।',
    'फिर जवाब में एक पंक्ति रखिए जिसमें सिर्फ़ "सारांश" लिखा हो, और उसके नीचे अब तक की बातचीत में जो तय करना है, उसे "1. …", "2. …" इस तरह क्रमांक के साथ हर बार पूरा लिखिए (पिछले सारांश में जोड़ा या बदला गया सब मिलाकर; हर क्रमांक एक पंक्ति में)।',
    'यह सारांश आई-चान की विंडो के "निर्णय-बॉक्स" में जाता है। काम तभी शुरू होगा जब उपयोगकर्ता विंडो में "निर्णय लागू करें" बटन दबाएँ (आवाज़ में "हाँ" या "ओके" कहने से नहीं)।',
    'तब तक लिखने, चलाने और भेजने वाले टूल रुके हुए हैं। सवालों और सामान्य बातचीत का जवाब आप सीधे दे सकते हैं।',
    'किसी दूसरी मशीन की स्थिति सिर्फ़ देखनी हो, तो ssh के बजाय जाँच टूल (mcp__aichan-koe__check) को उसकी तालिका के किसी नाम के साथ इस्तेमाल कीजिए (यह टूल इंतज़ार के दौरान भी इस्तेमाल किया जा सकता है; "list" से नाम दिखते हैं)।',
    'अगर कॉल के रिकॉर्ड में ऐसे अनुरोध हैं जो अभी इस बातचीत तक नहीं पहुँचे (जैसे जिन्हें कॉल वाले Claude ने "बाद में फिर से" कहकर रख लिया हो), तो उन्हें बाद-के-लिए-नोट टूल (mcp__aichan-koe__memo) में लिखिए (यह टूल इंतज़ार के दौरान भी इस्तेमाल किया जा सकता है)।',
  ].join(' '),
  midway:
    '[आई-चान की विंडो (aichan-koe) से] काम के बीच में आवाज़ से कुछ शब्द आए हैं, इसलिए सुनने में गलती हो सकती है। मौजूदा काम जारी रख सकते हैं। अगर इन शब्दों में कोई नया अनुरोध है जिसे अभी नहीं लिया जा सकता, तो उसे बाद-के-लिए-नोट टूल (mcp__aichan-koe__memo) में लिखिए; मौजूदा काम पूरा होने के बाद उसे दोहराइए, "सारांश" के नीचे क्रमांक वाली पंक्तियों में निर्णय-बॉक्स में डालिए, और उपयोगकर्ता के "निर्णय लागू करें" दबाने का इंतज़ार कीजिए।',
  deny:
    'aichan-koe: यह अनुरोध आवाज़ से आया है और इसे आगे बढ़ाने का संकेत अभी नहीं मिला है। जो समझा उसे संक्षेप में दोहराइए और पूछिए "क्या यह ठीक है?", ' +
    '"सारांश" के नीचे क्रमांक वाली पंक्तियों में निर्णय-बॉक्स में डालिए, और उपयोगकर्ता के आई-चान की विंडो में "निर्णय लागू करें" दबाने का इंतज़ार कीजिए।',
  openDesc: 'आई-चान की विंडो खोलें',
  koeDesc: 'आई-चान की विंडो खोलें (जवाब पढ़कर सुनाना 0.14 में हटा दिया गया)',
  kokoDesc: 'इस बातचीत में आई-चान की विंडो हमेशा अपने-आप खोलें (आपकी मुख्य बातचीत के लिए)',
  langDesc: 'विंडो की भाषा चुनें (ja 日本語 · en English · hi हिन्दी)',
  opened: 'आई-चान की विंडो खोल दी।',
  koeOpened: 'जवाब पढ़कर सुनाना हटा दिया गया है (Claude से वॉइस कॉल में बात करें)। आई-चान की विंडो खोल दी।',
  kokoNoId: 'इस बातचीत की ID नहीं पढ़ी जा सकी। /aichan से विंडो खोलें।',
  kokoSet: id => `अब इस बातचीत (ID ${id}) में आई-चान की विंडो हमेशा अपने-आप खुलेगी। दूसरी बातचीत में इसे /aichan से खोलें।`,
  langSet: 'विंडो की भाषा अब हिन्दी है।',
  langNow: now => `विंडो की भाषा अभी ${now} है। बदलने के लिए ${HI_CHOICES} लिखें।`,
  memoDesc:
    'आई-चान की विंडो के "बाद के लिए नोट"। जो अनुरोध अभी नहीं लिए जा सकते, या जो कॉल के रिकॉर्ड में हैं पर अभी इस बातचीत तक नहीं पहुँचे, उन्हें लिखें (action: add, text)। ' +
    'जो पूरे हो गए या अब ज़रूरी नहीं हैं, उन्हें खुद हटाएँ (action: remove, id)। action: list से मौजूदा नोट पढ़ें। पुष्टि के इंतज़ार के दौरान भी इसका इस्तेमाल किया जा सकता है।',
  memoTextDesc: 'add के लिए नोट का पाठ (छोटा, हिन्दी में)',
  memoIdDesc: 'remove के लिए हटाए जाने वाले नोट का नंबर',
  memoAdded: m => `नोट ${m.id} लिख दिया (${m.at}): ${m.text}`,
  memoRemoved: id => `नोट ${id} हटा दिया`,
  memoNone: 'कोई नोट नहीं है',
  memoItem: m => `${m.id}. ${m.text} (${m.at})`,
  checkDesc:
    'निर्धारित, सिर्फ़ पढ़ने वाली जाँचें (जैसे किसी दूसरी मशीन का संस्करण, या कोई सेवा जवाब दे रही है या नहीं)। सिर्फ़ तालिका (~/.claude/aichan-koe/checks.json) में लिखे नाम चलते हैं; उनमें क्या चलता है, यह बदला नहीं जा सकता। नाम न देने पर या "list" देने पर नामों की सूची मिलती है। आवाज़ वाले अनुरोध के इंतज़ार के दौरान भी इस्तेमाल किया जा सकता है।',
  checkNames: n => `नाम: ${n}`,
  checkNameDesc: 'जाँच का नाम (जैसे win-version)। सूची के लिए नाम न दें या "list" दें',
  checkList: l => (l === '' ? 'जाँच की तालिका में कोई नाम नहीं है' : `चलाई जा सकने वाली जाँचें:\n${l}`),
  checkNoTable: p => `जाँच की तालिका नहीं है (${p})। तालिका बनने तक यह टूल इस्तेमाल नहीं हो सकता।`,
  checkBadTable: p => `जाँच की तालिका पढ़ी नहीं जा सकी (${p} का JSON स्वरूप सही नहीं है)।`,
  checkUnknown: n => `तालिका में "${n}" नाम की कोई जाँच नहीं है। नाम देखने के लिए "list" इस्तेमाल करें।`,
  checkBadEntry: n => `"${n}" नहीं चलाई गई, क्योंकि तालिका में उसकी प्रविष्टि नियमों के अनुसार नहीं है (होस्ट, कमांड और की देखें)।`,
  checkNever: n => `"${n}" नहीं चलाई गई, क्योंकि वह प्रोडक्शन सर्वर की ओर संकेत करती है (प्रोडक्शन सर्वर को जाँच की तालिका में नहीं रखा जा सकता)।`,
  checkQuiet: 'इस समय यह जाँच नहीं चलाई जाती।',
  checkTimeout: n => `"${n}" को रोक दिया गया, क्योंकि 15 सेकंड में जवाब नहीं आया।`,
  checkFail: (n, w) => `"${n}" नहीं चलाई जा सकी: ${w}`,
  checkResult: (n, c, o) => `${n} (exit code ${c})\n${o === '' ? '(कोई आउटपुट नहीं)' : o}`,
  checking: n => `जाँच रही हूँ: ${n}`,
  denySsh: 'किसी दूसरी मशीन को सिर्फ़ देखना हो, तो ssh के बजाय जाँच टूल (mcp__aichan-koe__check) को उसकी तालिका के किसी नाम के साथ इस्तेमाल कीजिए (यह बटन के बिना चलता है)।',
  squeezeLine: n => `बातचीत ${n} बार छोटी की गई (अपने-आप सारांश)`,
  squeezeWarn: n => `बातचीत ${n} बार छोटी की जा चुकी है। अब बातचीत साफ़ (clear) करने का समय है: पहले हैंडओवर नोट लिखें, फिर बातचीत साफ़ करें।`,
  squeezeToast: n => `आई-चान: यह बातचीत ${n} बार छोटी की जा चुकी है। जल्द ही साफ़ (clear) कर लें।`,
  squeezeNote: n =>
    `[आई-चान की विंडो (aichan-koe) से] यह बातचीत अब ${n} बार छोटी (अपने-आप सारांशित) की जा चुकी है, यानी 10 बार से ज़्यादा। मौजूदा काम में किसी ठीक जगह पर रुककर हैंडओवर नोट लिखिए। लिख लेने के बाद उपयोगकर्ता को बताइए: "मैंने हैंडओवर नोट लिख दिया है, कृपया यह बातचीत साफ़ (clear) कर दीजिए।" बातचीत उपयोगकर्ता साफ़ करते हैं (Claude नहीं करता)।`,
  callLabel: 'कॉल का बचा समय',
  callLeft: (left, limit) => `${left} मिनट बचे (${limit} में से)`,
  callLine: (left, limit) => `कॉल का बचा समय: ${left} मिनट (${limit} में से)`,
  callSince: at => `कॉल ${at} पर शुरू हुई (आवाज़ से आए पहले शब्दों के समय से गणना की जा रही है)`,
  callSoon: 'कॉल लगभग 1 मिनट में कट जाएगी',
  callOver: 'कॉल की समय-सीमा पूरी हो गई है। अगर कॉल कट गई हो, तो फिर से कॉल करें और "कॉल का समय फिर से शुरू करें" दबाएँ।',
  callRestart: 'कॉल का समय फिर से शुरू करें',
  outLabel: 'आवाज़ का आउटपुट',
  outNoVolume: 'इस आउटपुट पर कीबोर्ड से आवाज़ कम-ज़्यादा नहीं होती। ईयरफ़ोन या स्पीकर चुनें।',
  outFail: note => `आवाज़ का आउटपुट नहीं बदल सकी: ${note}`,
  callDesc: 'वॉइस कॉल की समय-सीमा मिनटों में तय करें, जैसे /aichan-call 180। संख्या न देने पर मौजूदा सीमा दिखती है',
  callNow: n => `कॉल की समय-सीमा अभी ${n} मिनट है। बदलने के लिए मिनटों की संख्या (1-600) लिखें, जैसे /aichan-call 180।`,
  callSet: n => `कॉल की समय-सीमा अब ${n} मिनट है।`,
  callBad: 'मिनटों की संख्या (1-600) लिखें, जैसे /aichan-call 180',
}

export const WORDS: Record<Lang, Words> = { ja, en, hi }

// 前に出した「いまの様子」（決まった文）を、いまの言葉に言いかえる（言葉を変えたあとも窓がそろうように）
const STOCK = ['waiting', 'thinking', 'stopped', 'failed', 'cmd', 'find', 'web', 'agent', 'ask', 'tools', 'send', 'wrap', 'browser', 'cp2p', 'work'] as const

export function restate(text: string, to: Lang): string {
  for (const l of LANGS) {
    for (const k of STOCK) if (WORDS[l][k] === text) return WORDS[to][k]
  }

  return text
}
