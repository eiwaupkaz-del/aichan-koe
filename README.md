**English** | [日本語](README.ja.md) | [हिन्दी](README.hi.md)

# aichan-koe (Ai-chan's window)

A mod (plugin) for the Claude Code desktop app that shows a small window with a character, "Claude's Ai-chan", next to your conversation.

- **Ai-chan** (愛ちゃん) is the character's name. 愛 (*ai*) means "love" and sounds like "AI"; *-chan* is a friendly, casual suffix used for names in Japanese.
- **koe** (声) means "voice".

Version: 0.16.0

> **The window speaks Japanese, English, or Hindi.** Japanese is the default. Type `/aichan-lang en` for English or `/aichan-lang hi` for Hindi (see [Choosing the window language](#choosing-the-window-language)). The comments in the code are in Japanese. Below, button names are given in English, with the Japanese label in parentheses.

## What it does

- **A window next to the conversation.** Ai-chan's face changes with what Claude is doing: idle, thinking, searching, or talking.
- **Two gauges at the top of the window.**
  1. Weekly usage: how much of your plan's 7-day usage limit you have used (in %), and when it resets. It is refreshed every 30 minutes and after each reply.
  2. Context left: how much room is left before the conversation is automatically compacted (summarized). When less than 20% is left, a red message suggests writing a hand-over note and clearing the conversation.
- **Voice requests are confirmed before anything happens (the decision box).**
  - Words that arrive from a voice call in the Claude app may have been misheard, so Claude does not act on them right away.
  - Read-only tools (reading or searching files, reading web pages, and so on) are allowed as usual. `hooks/readonly.ts` decides what counts as read-only.
  - Tools that write, edit, send, or run commands are blocked until you press the **Carry out the decisions** button (決定事項を実行する) in the window. Saying "yes" or "OK" out loud does not start anything.
  - When Claude's reply contains a line that says **Summary** (まとめ in Japanese, सारांश in Hindi) followed by numbered lines, those lines go into the window's decision box. You can edit them before pressing the button; the work then starts with what is in the box.
  - Press **That's not it** (ちがう) to have Claude ask you again.
- **Later memo** (あとでメモ, the tool `mcp__aichan-koe__memo`): when Claude cannot take on a request right now, it writes it down and the memo is listed in the window. Claude removes each memo itself when it is done.
- **Lip sync with the call audio (macOS only).**
  - Set the Claude app's call output to a **Multi-Output Device** (made in Audio MIDI Setup, combining your speakers and BlackHole 2ch). The call audio then also goes to BlackHole 2ch.
  - Only while a call is going on, the mod uses ffmpeg to read the volume of BlackHole 2ch every 0.1 seconds, and moves Ai-chan's mouth while a voice is coming in.
  - If no call audio arrives for 15 minutes, it stops listening by itself.

## Removed features

- Reading Claude's replies aloud with the Mac's text-to-speech voice was removed in 0.14. You now talk with Claude directly through the Claude app's voice calls. `/aichan-koe` only opens the window.

## Commands

- `/aichan`: open Ai-chan's window in this conversation.
- `/aichan-koe`: also opens the window (the old name, kept so it keeps working).
- `/aichan-koko`: always open the window automatically in this conversation (*koko* means "here"). The setting carries over when you clear the conversation and a new one starts.
- `/aichan-lang ja`, `/aichan-lang en`, `/aichan-lang hi`: choose the window language. Type `/aichan-lang` alone to see the current language.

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

## Requirements

- The Claude Code desktop app, in a version that supports mods.
- macOS. The author only uses it on a Mac, and lip sync relies on macOS audio tools. Other systems have not been tried.
- ffmpeg, expected at `/opt/homebrew/bin/ffmpeg` (install it with Homebrew).
- For lip sync only: BlackHole 2ch, and a Multi-Output Device made in Audio MIDI Setup.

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
- `hooks/readonly.ts`: tells read-only commands and browser actions apart from the rest
- `hooks/pics.ts`: the five faces shown in the window (SVG, generated by `tools/draw.py`)
- `assets/`: the window's pictures (SVG, plus PNG for text-only surfaces)
- `tools/draw.py`: the program that draws the five faces (regenerates `assets/*.svg` and `hooks/pics.ts`)
- `types/index.d.ts`: types of the values the window keeps
- `tests/`: tests (run them with the mod test tool, `claude plugin test .`)

## Things to know

- The mod writes temporary files to `/tmp/aichan-koe/`: `ear.txt` (the state of the lip-sync listener) and `last-prompt.txt` (the first 600 characters of the latest message, kept to check how voice messages are recognized).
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
