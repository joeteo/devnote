<p align="center"><img src="resources/icon.png" width="96" alt="DevNote icon"></p>

<h1 align="center">DevNote</h1>

<p align="center"><b>A local note app for developers</b><br>Notes are saved as HTML files in a folder on your computer, and everything works offline except AI, updates and sync.</p>

<p align="center"><b>Connect Claude Code, Codex or another AI tool over MCP, and AI creates, finds and edits your notes directly</b> — <a href="#working-with-ai-mcp">how to connect</a></p>

<p align="center"><a href="https://devnote-app.pages.dev"><b>Website</b></a> · <a href="https://github.com/joeteo/devnote/releases/latest"><b>Download</b></a></p>

<p align="center"><b>English</b> | <a href="README.ko.md">한국어</a></p>

<p align="center"><img src="docs/images/en/hero.gif" alt="DevNote in action: writing a note, AI drawing an architecture diagram, AI marking up a datasheet figure, editing a flowchart, and comparing versions" width="900"></p>

## What it does

- **AI draws the architecture, and you refine it** — ask AI to analyze a repo or a document, and it draws a block diagram in your note, with grouped areas and color-coded arrows. Drag a block and its connectors stay attached. AI reads your edits and keeps going: "Drop Wi-Fi and switch to LoRa"
- **AI finds the image and marks what matters** — a datasheet figure or a screenshot on your PC: AI adds it to the note, crops it and draws boxes, arrows and numbers. The marks stay editable, so you can move, recolor or delete them, and AI can read them again and change them: "Remove number 3". The original image is kept
- **Edit diagrams visually, right on the diagram** — diagrams written as Mermaid or WaveDrom code can be edited by clicking on the diagram, and the code follows
  - Flowcharts and sequence diagrams: edit text, add shapes and messages, connect arrows
  - Packet and register diagrams: edit names, sizes and bit ranges in the field panel
  - Timing diagrams: write waves in code, edit signal names and data labels on the diagram
  - Saved as code, so AI can read and edit them too
- **Calculate right in your note's tables** — use hex and bitwise operators, like `=SUM(D2:D9)` or `=0x40|B3`. Edit a cell and every formula in the table recalculates. Hex formatting, conditional colors, fill down and sorting
- **See what changed, as a diff** — pick a version to see what changed in it: removed lines in red, added lines in green. Don't like it? Restore that version. Each version shows who made it: you, AI or another app
- **AI works on your notes directly** — connect an AI tool such as Claude Code or Codex over MCP and ask in plain words: "Create a note about RS-485 below this note", "Move this document into a DevNote note", "Fix the boot flow diagram"
  - Saves go through the same format check as the app, so notes AI writes won't break the app's formatting
  - Only the notes AI finds or reads are sent to that AI service. Hide a note from AI to keep it out of AI's note list and search
- **A WYSIWYG editor you type like Markdown** — type `#`·`-`·`- [ ]`·`` ``` ``·`**bold**`·`==highlight==`·`$math$` and it turns into formatting as you type, with no symbols left behind. Paste Markdown, like an AI answer, and it becomes formatted text. On top of that, you get formatting Markdown doesn't have
  - Tables: merged cells, cell background colors, horizontal and vertical alignment per cell, column widths
  - Text: text colors, superscript and subscript, paragraph alignment
  - Images: captions, resizing, side by side
- **Your notes stay as files in your folder** — no server, no account. Notes are saved as plain HTML files in a folder you choose. Copy the folder and you have a backup. Everything works offline except AI, updates and sync
- **Write like a document, export as a document** — a fixed-width page you write from top to bottom. See where PDF pages break while you write, start a new page where you want, and turn wide notes into landscape pages. Export exactly what you see as a single-file HTML or a PDF (with a table of contents and page numbers), to share and print

## Also

- **Annotate screenshots** — paste a screenshot with `Ctrl+V` and draw rectangles, arrows, numbers, text, highlights, pixelation and blur. The original is kept, so you can open it again and change any mark
- **Canvas** — draw a block diagram on a blank board with shapes, arrows and text. Move a shape and its arrows follow
- **Writing** — callouts, toggles, button links, my symbols, footnotes, math, and code blocks with syntax highlighting and a copy button
- **Organize** — drag to reorder, folder notes that list what's inside, favorites, and two notes side by side in a split view
- **Find and link** — search the titles, text, code and captions of all notes, `[[` note links and backlinks, quick open (`Ctrl+P`) and the command palette (`Ctrl+Shift+P`)
- **Safety** — autosave and a 30-day trash

A new vault comes with a sample note, **"Welcome to DevNote"**, that shows the features in action.

| AI draws the architecture |
|---|
| <img src="docs/images/en/ai-diagram.gif" alt="Asking Claude Code to draw the architecture of a repo creates a block diagram in the note, then a block is moved and AI swaps Wi-Fi for LoRa"> |

| AI marks up an image |
|---|
| <img src="docs/images/en/ai-image-marks.gif" alt="AI adds a datasheet figure to the note with boxes and numbers on the clock path, a box is moved by hand, and AI removes number 3"> |

| Edit diagrams |
|---|
| <img src="docs/images/en/diagram.gif" alt="Renaming a box and coloring another on the flowchart, then adding a step in the code updates the diagram"> |

| Table formulas |
|---|
| <img src="docs/images/en/table-formula.gif" alt="Hex address formulas filled down a register table, and a SUM that recalculates when a size changes"> |

| Annotate a screenshot |
|---|
| <img src="docs/images/en/image-editor.gif" alt="Drawing a box, text, an arrow, numbers, a highlight and pixelation on a screenshot pasted into a note"> |

| Insert blocks with the `/` menu |
|---|
| <img src="docs/images/en/slash-menu.gif" alt="Inserting a table from the / menu"> |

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

| Settings → MCP |
|---|
| <img src="docs/images/en/mcp-connect.png" alt="The MCP settings, with Connect buttons for Claude Code, Claude Desktop and Codex, and setup for other AI tools"> |

| Ask AI for a note |
|---|
| <img src="docs/images/en/ai.gif" alt="Asking Claude Code for a note creates it in DevNote, and version history marks it as AI"> |

- Ask things like "Create a note about RS-485 below this note", "Find the UART note in DevNote and summarize it", or "Move this document into a DevNote note"
- Right-click a note in the sidebar or an image in a note to copy its `Title (n_…)`, and paste it to point the AI at it
- Notes changed by AI show **AI** in version history, so you can undo the changes

To register it yourself, expand **Set up manually** on the same screen and copy the command or settings and run them.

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
