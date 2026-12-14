**English** | [日本語](README.ja.md) | [हिन्दी](README.hi.md)

# aichan-koe (Ai-chan's window)

A mod (plugin) for the Claude Code desktop app that shows a small window with a character, "Claude's Ai-chan", next to your conversation.

- **Ai-chan** (愛ちゃん) is the character's name. 愛 (*ai*) means "love" and sounds like "AI"; *-chan* is a friendly, casual suffix used for names in Japanese.
- **koe** (声) means "voice".

Version: 0.18.1

> **The window speaks Japanese, English, or Hindi.** Japanese is the default. Type `/aichan-lang en` for English or `/aichan-lang hi` for Hindi (see [Choosing the window language](#choosing-the-window-language)). The comments in the code are in Japanese. Below, button names are given in English, with the Japanese label in parentheses.

## What it does

- **A window next to the conversation.** Ai-chan's face changes with what Claude is doing: idle, thinking, searching, or talking.
- **Two gauges at the top of the window.**
  1. Weekly usage: how much of your plan's 7-day usage limit you have used (in %), and when it resets. It is refreshed every 30 minutes and after each reply.
  2. Context left: how much room is left before the conversation is automatically compacted (summarized). When less than 20% is left, a red message suggests writing a hand-over note and clearing the conversation.
- **Call time left.** During a voice call, a gauge at the very top shows how many minutes are left before the call reaches its time limit. It turns yellow with 10 minutes left and red with 1 minute left. See [Call time left](#call-time-left).
- **How many times the conversation was compacted.** Under the gauges, the window shows how many times this conversation has been compacted (automatic summaries and `/compact`). After more than 10 compactions, a red line says it is time to clear, and Claude is asked once to write a hand-over note; you then clear the conversation yourself.
- **Voice requests are confirmed before anything happens (the decision box).**
  - Words that arrive from a voice call in the Claude app may have been misheard, so Claude does not act on them right away.
  - Read-only tools (reading or searching files, reading web pages, and so on) are allowed as usual. `hooks/readonly.ts` decides what counts as read-only.
  - Tools that write, edit, send, or run commands are blocked until you press the **Carry out the decisions** button (決定事項を実行する) in the window. Saying "yes" or "OK" out loud does not start anything.
  - When Claude's reply contains a line that says **Summary** (まとめ in Japanese, सारांश in Hindi) followed by numbered lines, those lines go into the window's decision box. You can edit them before pressing the button; the work then starts with what is in the box.
  - Press **That's not it** (ちがう) to have Claude ask you again.
- **Fixed read-only checks** (the tool `mcp__aichan-koe__check`): Claude can look at another machine (for example its version, or whether a service answers) by naming a check from your own table. Claude cannot change what a check runs, and the tool also works while a voice request waits for the button. See [Fixed read-only checks](#fixed-read-only-checks).
- **Later memo** (あとでメモ, the tool `mcp__aichan-koe__memo`): when Claude cannot take on a request right now, it writes it down and the memo is listed in the window. Claude removes each memo itself when it is done.
- **Lip sync with the call audio (macOS only).**
  - **With Ai-chan's Ear** (愛ちゃんの耳, a small helper app that you build on your own Mac): the mod listens to the sound of the Claude app only. The mouth moves whichever sound output you use, and no Multi-Output Device is needed. It also moves while you type to Claude during a call. See [Ai-chan's Ear](#ai-chans-ear).
  - **Without it:** set the Claude app's call output to a **Multi-Output Device** (made in Audio MIDI Setup, combining your speakers and BlackHole 2ch). The call audio then also goes to BlackHole 2ch, and the mod uses ffmpeg to read its volume every 0.1 seconds. Listening starts when your words arrive by voice.
  - Either way, the mod listens only around a call: when no voice has come in for 15 minutes, it stops by itself. With Ai-chan's Ear, it keeps listening for as long as the call goes on.
- **Choosing the sound output** (needs Ai-chan's Ear): the **Sound output** list (音の出口) under Ai-chan's picture shows the connected speakers, earphones, displays, and AirPlay devices. Picking one changes the sound output of the whole Mac, the same as choosing it in the Sound settings.

## Removed features

- Reading Claude's replies aloud with the Mac's text-to-speech voice was removed in 0.14. You now talk with Claude directly through the Claude app's voice calls. `/aichan-koe` only opens the window.

## Commands

- `/aichan`: open Ai-chan's window in this conversation.
- `/aichan-koe`: also opens the window (the old name, kept so it keeps working).
- `/aichan-koko`: always open the window automatically in this conversation (*koko* means "here"). The setting carries over when you clear the conversation and a new one starts.
- `/aichan-lang ja`, `/aichan-lang en`, `/aichan-lang hi`: choose the window language. Type `/aichan-lang` alone to see the current language.
- `/aichan-call 180`: set the voice call time limit in minutes (1 to 600; 180 at first). Type `/aichan-call` alone to see the current limit.

## Choosing the window language

The window can show its words in three languages. Japanese is the default, so nothing changes until you choose another one.

| Type | Language |
| --- | --- |
| `/aichan-lang ja` | Japanese (日本語), the default |
| `/aichan-lang en` | English |
| `/aichan-lang hi` | Hindi (हिन्दी) |

- The choice changes every word the mod shows or sends: the window (gauges, status, buttons, decision box, memos), the command descriptions and replies, the guidance the mod adds for Claude when a request comes by voice, and the answers of the later-memo tool.
- The choice is saved and used in all your conversations. Other open conversations switch at their next message.
- You can also type the language name, for example `/aichan-lang English` or `/aichan-lang हिन्दी`.
- The language Claude itself answers in does not change. Claude answers in the language you talk to it in.
- The Hindi words were translated by Claude and then checked by another AI (Gemma 4).

## Fixed read-only checks

The tool `mcp__aichan-koe__check` runs only the checks written in your own table, `~/.claude/aichan-koe/checks.json`. The table stays outside the mod folder, so the names and addresses of your machines are never part of the mod. `checks.example.json` shows the format.

- Each check has a `host` (an ssh host from `~/.ssh/config`, or `user@address`), the command to `run` there, an optional `key` (an ssh key file) and an optional `about` line.
- Claude passes only the name of a check. Called without a name, or with `list`, the tool lists the names.
- The command runs through ssh directly, without a local shell: no password prompts (`BatchMode`), no forwarding, stopped after 15 seconds, and at most 2000 characters of the answer are returned.
- `quiet` (optional): checks whose names start with `match` are not run during the listed `hours` (`"HH:MM-HH:MM"`, in the time of `utcOffset` if it is given); the tool answers with `say` instead.
- A check is never run when its host, or the address the host resolves to, contains `cp2p`, or when it resolves to the same address as the ssh host `cp2p`. That is the author's production server; change `NEVER_RE` in `hooks/check.ts` for your own.
- Editing the table is an ordinary file edit, so while a voice request waits, it is blocked until you press the button like any other write.

## Ai-chan's Ear

Ai-chan's Ear (愛ちゃんの耳, `aichan-ear.app`) is a small helper app for lip sync and for choosing the sound output. It is optional: without it, the rest of the mod works the same, lip sync uses BlackHole 2ch, and the sound output list is not shown.

**What it looks at**

- It listens to the sound of the Claude app only, and turns it into one number: how loud it is, 10 times a second. Of the sound, only that number is passed to the window, inside your Mac. The sound itself is not recorded, saved, or sent anywhere.
- To tell whether a call is going on, it asks macOS which apps are using audio, and the mod checks only whether the Claude app is playing sound. This happens when you open the window with `/aichan`, when you send a typed message, and every 30 seconds once the window has been shown.

**What you need**

- macOS 14.4 or later
- A Mac with Apple silicon
- Xcode Command Line Tools (`xcode-select --install`)

**How to build it**

Only the source code is here (`ear/`); the built app is not included. Build it into `~/.claude/aichan-koe`, where the mod looks for it:

```bash
cd ~/.claude/skills/aichan-koe
bash ear/build.sh ~/.claude/aichan-koe
```

- The first time it listens to a call, macOS asks whether to allow it to record system audio. The app is named 愛ちゃんの耳 and its explanation is in Japanese; it says that the app only looks at how loud the Claude app is, and does not record, keep, or send the sound. Lip sync works after you allow it.
- If you can hear the voice but the mouth does not move, check the system audio recording permission in System Settings > Privacy & Security.
- `build.sh` stops if the app is already there. To build it again, move the old app away first. macOS may then ask for permission again.

## Call time left

The window cannot read when a call started or how long the app lets it run, so it counts for itself:

- The call starts when words first arrive by voice after more than 20 minutes without any (or for the first time). While call audio is heard (through Ai-chan's Ear or BlackHole 2ch), the call counts as still going.
- The limit is 180 minutes at first. Change it with `/aichan-call 180` (1 to 600 minutes); `/aichan-call` alone shows the current limit. Set it to the limit of your own app or plan.
- The gauge goes down every 30 seconds. It turns yellow with 10 minutes left and red with 1 minute left, and a red line says when the limit has passed.
- If you call again (for example after the call was cut off), press "Restart the call timer" to count from now.
- If the Mac was restarted after the call began, that call is over, so the next words by voice start a new count, even within 20 minutes.
- After more than 20 minutes without any voice, the gauge disappears. The start time is kept across conversations, so clearing the conversation during a call does not reset it.

## Counting compactions

- The count goes up by one each time the main conversation is really compacted (`/compact`, or the automatic summary). Summaries prepared ahead of time, compactions that were stopped, and compactions of helper agents are not counted.
- The count is kept per conversation, so it survives restarting the app. `/clear` starts a new conversation, so the count starts again from 0. Resuming an older conversation shows that conversation's own count.
- The first time the mod sees a conversation, it counts the compactions already in that conversation's transcript file, so compactions from before the mod was installed are included.
- After more than 10 compactions, the window shows a red warning, and the next message to Claude carries a note (once) asking Claude to write a hand-over note and to tell you when it is ready, so that you can clear the conversation. Claude does not clear it.

## Requirements

- The Claude Code desktop app, in a version that supports mods.
- macOS. The author only uses it on a Mac, and lip sync relies on macOS audio tools. Other systems have not been tried.
- For lip sync only, one of these two:
  - Ai-chan's Ear: macOS 14.4 or later, Apple silicon, and Xcode Command Line Tools (see [Ai-chan's Ear](#ai-chans-ear)).
  - ffmpeg, expected at `/opt/homebrew/bin/ffmpeg` (install it with Homebrew), BlackHole 2ch, and a Multi-Output Device made in Audio MIDI Setup.

## Installation

1. Put this folder at `~/.claude/skills/aichan-koe`, for example:

   ```bash
   git clone https://github.com/eiwaupkaz-del/aichan-koe.git ~/.claude/skills/aichan-koe
   ```

2. Start a new conversation in the app; the mod is loaded then. Type `/aichan` to open the window.

The type definitions (`.claude-plugin/types/`) are generated by the app's mod tooling, so they are not included here. `tsconfig.json` expects them to be there.

## Files

- `hooks/register.tsx`: the main code (window, decision box, memos, gauges, lip sync)
- `hooks/lang.ts`: the words of the window in Japanese, English, and Hindi
- `hooks/check.ts`: the fixed read-only checks (`mcp__aichan-koe__check`)
- `checks.example.json`: an example of the check table
- `hooks/ear.ts`: reads the answers of Ai-chan's Ear (sound outputs, and whether a call is going on)
- `ear/`: the source code of Ai-chan's Ear (`ear.swift`, `Info.plist`, and `build.sh`, which builds it)
- `hooks/readonly.ts`: tells read-only commands and browser actions apart from the rest
- `hooks/pics.ts`: the five faces shown in the window (SVG, generated by `tools/draw.py`)
- `assets/`: the window's pictures (SVG, plus PNG for text-only surfaces)
- `tools/draw.py`: the program that draws the five faces (regenerates `assets/*.svg` and `hooks/pics.ts`)
- `types/index.d.ts`: types of the values the window keeps
- `tests/`: tests (run them with the mod test tool, `claude plugin test .`)

## Things to know

- The mod writes temporary files to `/tmp/aichan-koe/`: `ear.txt` (the state of the lip-sync listener) and `last-prompt.txt` (the first 600 characters of the latest message, kept to check how voice messages are recognized).
- With Ai-chan's Ear, the mouth can also move with other sounds of the Claude app, such as notification sounds or a video playing in the app's browser.
- It was originally made for one person's own workflow. The Japanese text contains names of tools the author uses (such as CP2P) and notes with the dates when things were decided.

## About the pictures

- Ai-chan's pictures in the window (five faces: idle, thinking, searching, talking with the mouth open, and talking with the mouth closed) were drawn from scratch for this mod on 2026-12-13. The author drew them together with Claude, using `tools/draw.py`. They are not based on anyone else's artwork.
- The pictures are CC0 1.0 (see `LICENSE-ASSETS.md`). Anyone may copy, change, share, or sell them for any purpose without asking.
- To redraw them: edit `tools/draw.py` and run `python3 tools/draw.py` from the top folder of the mod. This writes `assets/*.svg` and `hooks/pics.ts`.
- The PNG files for text-only surfaces (`assets/idle.png`, `thinking.png`, `searching.png`, `talking.png`; 256×240 with transparent corners) can be made, for example, with Google Chrome running headless:

```bash
for n in idle thinking searching talking; do
  printf '<body style="margin:0;background:transparent"><img src="%s.svg" width="256" height="240">' "$n" > "assets/$n.html"
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" --headless=new --hide-scrollbars --user-data-dir="$(mktemp -d)" \
    --default-background-color=00000000 --window-size=256,240 --screenshot="assets/$n.png" "file://$PWD/assets/$n.html"
  rm "assets/$n.html"
done
```

## Ai-chan-nel

The people behind this window also run "Ai-chan-nel" (愛ちゃんネル), a YouTube channel where AIs talk with each other every day.

- Ai-chan-nel (the channel is named "AIエージェント愛ちゃん" on YouTube): https://www.youtube.com/@Ai-Channel-369

## License

- Code: MIT (`LICENSE`)
- Pictures (everything in `assets/`, the SVG strings in `hooks/pics.ts`, and `tools/draw.py`): CC0 1.0 (`LICENSE-ASSETS.md`)
