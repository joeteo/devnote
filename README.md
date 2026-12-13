<p align="center"><img src="resources/icon.png" width="96" alt="DevNote icon"></p>

<h1 align="center">DevNote</h1>

<p align="center"><b>A local note app for developers</b><br>Notes are saved as HTML files in a folder on your computer, and everything works offline except AI, updates and sync.</p>

<p align="center"><b>Connect Claude Code, Codex or another AI tool over MCP, and AI creates, finds and edits your notes directly</b> — <a href="#working-with-ai-mcp">how to connect</a></p>

<p align="center"><a href="https://devnote-app.pages.dev"><b>Website</b></a> · <a href="https://github.com/joeteo/devnote/releases/latest"><b>Download</b></a></p>

<p align="center"><b>English</b> | <a href="README.ko.md">한국어</a></p>

<p align="center"><img src="docs/images/en/hero.gif" alt="Typing Markdown, annotating a screenshot, editing a flowchart, and Claude Code writing a note in DevNote" width="900"></p>

## What it does

- **Annotate screenshots right in the note** — paste a screenshot with `Ctrl+V` and draw rectangles, arrows, numbers, text, highlights, pixelation and blur. No switching to another program, and the original is kept so you can open it again and change any mark
- **Edit flowcharts visually** — in flowcharts and sequence diagrams, double-click a box to rename it, connect arrows and add accent colors. Edit the Mermaid code instead and the diagram follows. Diagrams are saved as Mermaid code, so AI can read and edit them too
- **AI works on your notes directly** — connect an AI tool such as Claude Code or Codex over MCP and ask in plain words: "Create a note about RS-485 below this note", "Move this document into a DevNote note", "Fix the boot flow diagram"
  - Every change AI makes is marked **AI** in version history, so you can undo it
  - Saves go through the same format check as the app, so notes AI writes won't break the app's formatting
  - Only the notes AI finds or reads are sent to that AI service
- **A WYSIWYG editor you type like Markdown** — type `#`·`-`·`- [ ]`·`` ``` ``·`**bold**`·`==highlight==`·`$math$` and it turns into formatting as you type, with no symbols left behind. Paste Markdown, like an AI answer, and it becomes formatted text. On top of that, you get formatting Markdown doesn't have
  - Tables: merged cells, cell background colors, horizontal and vertical alignment per cell, column widths
  - Text: text colors, superscript and subscript, paragraph alignment
  - Images: captions, resizing, side by side
- **Your notes stay as files in your folder** — no server, no account. Notes are saved as plain HTML files in a folder you choose. Copy the folder and you have a backup. Everything works offline except AI, updates and sync
- **Write like a document, export as a document** — not an infinite canvas, but a fixed-width page you write from top to bottom. Export exactly what you see as a single-file HTML or a PDF (with a table of contents and page numbers), to share and print

## Also

- **Find and link** — search the titles, text, code and captions of all notes, `[[` note links and backlinks, quick open (`Ctrl+P`) and the command palette (`Ctrl+Shift+P`)
- **History and safety** — autosave, per-note version history, 30-day trash
- **Code blocks** — syntax highlighting, language picker, copy

A new vault comes with a sample note, **"Welcome to DevNote"**, that shows the features in action.

| Annotate a screenshot |
|---|
| <img src="docs/images/en/image-editor.gif" alt="Drawing a box, text, an arrow, numbers, a highlight and pixelation on a screenshot pasted into a note"> |

| Insert blocks with the `/` menu |
|---|
| <img src="docs/images/en/slash-menu.gif" alt="Inserting a table from the / menu"> |

| Edit diagrams |
|---|
| <img src="docs/images/en/diagram.gif" alt="Renaming a box and coloring another on the flowchart, then adding a step in the code updates the diagram"> |

| Search all notes |
|---|
| <img src="docs/images/en/search.gif" alt="Searching all notes and jumping to the match"> |

## Install

Download the file for your OS from [Releases](https://github.com/joeteo/devnote/releases/latest) and run it.

| OS | File |
|---|---|
| Windows 10·11 | `DevNote-<version>-windows-x64-setup.exe` |
| macOS (Apple silicon) | `DevNote-<version>-macos-arm64.dmg` |
| macOS (Intel) | `DevNote-<version>-macos-x64.dmg` |
| Linux | `DevNote-<version>-linux-x86_64.AppImage` or `DevNote-<version>-linux-amd64.deb` |

The Windows installer asks for a language (English or 한국어) when it starts; DevNote uses the same language. You can change it later in Settings → General.

DevNote isn't code-signed, so your OS warns you the first time you run it.

- **Windows** — in the "Windows protected your PC" dialog, click **More info** → **Run anyway**. DevNote installs into your user folder without administrator rights
- **macOS** — DevNote is a free app without an Apple developer signature, so you need to allow it once
  1. Move DevNote to the Applications folder and open it. When a dialog blocks it, click **Done**
  2. In **System Settings → Privacy & Security**, click **Open Anyway** under "Security" at the bottom (the button only appears for about an hour after DevNote is blocked)
  3. Open DevNote again, click **Open**, and enter your Mac password. From then on it opens normally
  4. If you see "DevNote is damaged and can't be opened", run `xattr -cr /Applications/DevNote.app` in Terminal and open it again

  If you download the dmg in a browser, you need to repeat these steps for each new version. Once installed, get new versions from **Settings → About** and open them with **Install**
- **Linux** — for the AppImage, run `chmod +x DevNote-*.AppImage` and then run it. For the deb, run `sudo apt install ./DevNote-*.deb`

DevNote downloads new versions automatically (you can turn this off in Settings → About).

## Getting started

1. On the welcome screen, choose the folder (vault) for your notes. The default is `DevNote` in your home folder
2. Read the sample note "Welcome to DevNote"
3. See the keyboard shortcuts with `Ctrl+/` (`⌘/` on macOS), and find every command with `Ctrl+Shift+P`

A vault is a regular folder. Notes are HTML files under `notes`, in the same folder structure as the sidebar, and images are in `assets`. Copy the folder to back it up, or put it in a synced folder to use it on another computer.

## Working with AI (MCP)

In **Settings → MCP**, click **Connect** next to Claude Code, Claude Desktop or Codex. For any other AI tool that supports MCP (VS Code, Cursor, Gemini CLI and more), copy the connection settings from **Other AI tools** and add them to that tool's MCP settings.

| Connect to Claude Code |
|---|
| <img src="docs/images/en/mcp-connect.gif" alt="Connecting to Claude Code from the MCP settings"> |

| Ask AI for a note |
|---|
| <img src="docs/images/en/ai.gif" alt="Asking Claude Code for a note creates it in DevNote, and version history marks it as AI"> |

- Ask things like "Create a note about RS-485 below this note", "Find the UART note in DevNote and summarize it", or "Move this document into a DevNote note"
- Right-click a note in the sidebar or an image in a note to copy its `Title (n_…)`, and paste it to point the AI at it
- Notes changed by AI show **AI** in version history, so you can undo the changes

To register it yourself, copy the commands under **Set up in a terminal** on the same screen and run them.

## Feedback and bugs

Open an issue in [Issues](https://github.com/joeteo/devnote/issues). There's a shortcut in Settings → About.

## Development

```bash
npm ci
npm run dev          # run in development
npm test             # unit tests
npm run test:e2e     # E2E tests that launch the real app
npm run dist         # installer for this OS (dist/)
```

## License

[MIT](LICENSE). Notices for the bundled open-source software and fonts are in [licenses](licenses/) and in the app under Settings → About → Licenses.
