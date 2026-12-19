/** English sample notes */
import { sampleCanvas } from "./canvas.js";
import type { SampleContent } from "./types.js";

const MAIN = String.raw`<div data-callout="summary"><p>DevNote is a local note app for developers. Your notes are saved as HTML files in a folder on this computer, and everything works offline except AI, updates and sync. This note shows the features in action. Edit it freely, and delete it when you're done.</p></div>
<h2>Try these first</h2>
<ul><li data-checked="false">Type <code>/</code> on an empty line to open the insert menu — tables, code, diagrams, canvases, equations, callouts</li><li data-checked="false"><strong>Double-click the image</strong> below to open the image editor</li><li data-checked="false">Press <code>Ctrl+P</code> to open a note quickly, <code>Ctrl+Shift+P</code> to find any command</li><li data-checked="true">Install DevNote</li></ul>
<p>On macOS, press <code>⌘</code> instead of <code>Ctrl</code>. Press <code>Ctrl+/</code> to see all keyboard shortcuts.</p>
<h2>Writing</h2>
<p><strong>Bold</strong>, <em>italic</em>, <u>underline</u>, <s>strikethrough</s>, <code>inline code</code>, <mark data-color="yellow">highlight</mark>, <span style="color: #c00000">text color</span>, superscript 2<sup>10</sup>, subscript f<sub>PCLK2</sub>. Select text and change it from the toolbar above.</p>
<p>Markdown works too. At the start of a line, <code># </code> makes a heading, <code>- </code> a list, <code>- [ ] </code> a to-do, <code>&gt; </code> a quote, and <code>&#96;&#96;&#96;</code> a code block. Inside a sentence, <code>**bold**</code>, <code>&#96;code&#96;</code> and <code>==highlight==</code> turn into formatting as you type. Paste Markdown — like an AI answer — and it becomes formatted text.</p>
<h3>Callouts</h3>
<div data-callout="tip"><p>Click the icon on the left to change the callout type (info, summary, tip, important, caution, warning).</p></div>
<div data-callout="warn"><p>If you edit a note file directly in another program, parts of it may become unreadable to the app. Edit notes in DevNote.</p></div>
<h3>Toggles</h3>
<details><summary>Board settings — click ▸ to expand</summary><ul><li>HSE 8 MHz, SYSCLK 84 MHz</li><li>USART2 115200 8N1</li><li>I²C1 400 kHz</li></ul></details>
<h3>Button links and symbols</h3>
<p><a href="note://__LINKED_ID__" data-button>Note links and backlinks</a><a href="https://devnote-app.pages.dev/" data-button="soft-green">DevNote site</a></p>
<p>Right-click a link to turn it into a button and pick its style and color. Click <strong>Ω</strong> in the toolbar to open <strong>My symbols</strong> and insert symbols like → ± ° Ω µ ✓.</p>
<h3>Page breaks</h3>
<p>For a note you'll export as PDF, right-click it in the sidebar, turn on <strong>Show page breaks</strong>, and press <code>Ctrl+Enter</code> to start a new page. What follows the double line below starts on a new page in the PDF.</p>
<div data-page-break></div>
<h3>Code blocks</h3>
<pre><code data-lang="c">/* Put one byte into the ring buffer. Returns false when full */
bool ring_put(ring_t *r, uint8_t byte)
{
    uint16_t next = (r-&gt;head + 1) % RING_SIZE;
    if (next == r-&gt;tail) {
        return false;
    }
    r-&gt;buf[r-&gt;head] = byte;
    r-&gt;head = next;
    return true;
}</code></pre>
<p>Code is syntax-highlighted. Pick the language or copy the code at the top right, or press <code>Ctrl+Alt+L</code> to open the language list.</p>
<h3>Tables</h3>
<table><thead><tr><th data-width="55">Action</th><th data-width="45">Shortcut</th></tr></thead><tbody><tr><td>Quick open</td><td><code>Ctrl+P</code></td></tr><tr><td>Command palette</td><td><code>Ctrl+Shift+P</code></td></tr><tr><td>Search all notes</td><td><code>Ctrl+Shift+F</code></td></tr><tr><td>Find · replace in note</td><td><code>Ctrl+F</code> · <code>Ctrl+H</code></td></tr><tr><td>Add link</td><td><code>Ctrl+K</code></td></tr><tr><td>Copy as Markdown</td><td><code>Ctrl+Shift+C</code></td></tr><tr><td>Back · forward</td><td><code>Alt+←</code> · <code>Alt+→</code></td></tr></tbody></table>
<p>Right-click a cell to add rows and columns, merge cells, align, or set a background color.</p>
<p>Start a cell with <code>=</code> to calculate. Use hex, bit operations and <code>SUM</code>; editing a cell recalculates the table. Click into a cell to see its formula.</p>
<table><thead><tr><th>Register</th><th>Offset</th><th>Address</th><th>Size</th></tr></thead><tbody><tr><td>SR</td><td>0x00</td><td data-formula="=0x40011000+B2" data-hex="on">0x40011000</td><td>4</td></tr><tr><td>DR</td><td>0x04</td><td data-formula="=0x40011000+B3" data-hex="on">0x40011004</td><td>4</td></tr><tr><td>BRR</td><td>0x08</td><td data-formula="=0x40011000+B4" data-hex="on">0x40011008</td><td>4</td></tr><tr><td>Total</td><td></td><td></td><td data-formula="=SUM(D2:D4)">12</td></tr></tbody></table>
<h3>Equations and footnotes</h3>
<p>Write an inline equation <span data-math="V = IR"></span> with <code>$…$</code> and a block equation with <code>$$</code>.</p>
<div data-math="\\text{baud} = \\frac{f_{PCLK}}{16 \\times \\text{USARTDIV}}"></div>
<p>Add sources and side notes as footnotes<sup data-fn="1">1</sup>. Hover over a footnote number to read it.</p>
<h2>Pictures</h2>
<h3>Images</h3>
<p>Paste a screenshot with <code>Ctrl+V</code>, then double-click it to draw rectangles, arrows, numbers, text and pixelation. The original stays intact, so you can edit it again anytime, and AI can read and edit the marks too. Drag a corner to resize, or drop an image next to another to place them side by side.</p>
__FIGURE__
<ol><li>Sidebar — folders and notes. Drag to move; right-click to create, export, or open version history</li><li>Toolbar — text formatting and inserting blocks</li><li>Body — where you write, like this note</li></ol>
<h3>Canvas</h3>
<p>Draw block diagrams on a blank board with shapes, arrows and text. Connected arrows follow shapes as you move them, and you can drop in a photo and remove its background. Double-click to edit.</p>
<p>__CANVAS__</p>
<h3>Diagrams</h3>
<p>Diagrams are saved as Mermaid or WaveDrom code, so AI can read and edit them too. Double-click to edit shapes and connections right on the diagram.</p>
<figure data-diagram="mermaid"><pre><code data-lang="mermaid">flowchart TD
  power[Power on] --&gt; clock[Configure clock]
  clock --&gt; check{Config file?}
  check --&gt;|Yes| load[Read config]
  check --&gt;|No| fallback[Use defaults]
  load --&gt; loop[Main loop]
  fallback --&gt; loop
  style loop fill:#DCFCE7,stroke:#22C55E</code></pre><figcaption>Flowchart — boot sequence</figcaption></figure>
<figure data-diagram="mermaid"><pre><code data-lang="mermaid">sequenceDiagram
  participant host as PC
  participant mcu as MCU
  host-&gt;&gt;mcu: Status request
  mcu--&gt;&gt;host: Status response
  loop Every second
    host-&gt;&gt;mcu: Heartbeat
  end</code></pre><figcaption>Sequence — PC and MCU messages</figcaption></figure>
<figure data-diagram="mermaid"><pre><code data-lang="mermaid">packet
  0-7: "STX"
  8-15: "Length"
  16-47: "Data"
  48-63: "CRC16"</code></pre><figcaption>Packet — UART frame</figcaption></figure>
<figure data-diagram="wavedrom"><pre><code data-lang="wavedrom">{reg: [{name: 'EN', bits: 1, attr: 'RW'}, {name: 'MODE', bits: 2, attr: 'RW'}, {bits: 5}, {name: 'PRESC', bits: 8, attr: 'RW'}]}</code></pre><figcaption>Register — CTRL bits</figcaption></figure>
<figure data-diagram="wavedrom"><pre><code data-lang="wavedrom">{signal: [{name: 'CLK', wave: 'p.......'}, {name: 'nCS', wave: '10.....1'}, {name: 'MOSI', wave: 'x34..x..', data: ['CMD', 'ADDR']}, {name: 'MISO', wave: 'x....5x.', data: ['DATA']}]}</code></pre><figcaption>Timing — SPI read</figcaption></figure>
<h2>Finding and linking</h2>
<ul><li>To point to another note, type <code>[[</code> and search for its name. For example: <a href="note://__LINKED_ID__">Note links and backlinks</a>. <code>Ctrl+click</code> to open it.</li><li><code>Ctrl+Shift+F</code> searches the titles, text, code and captions of all notes.</li><li>The outline on the right follows where you're reading. Click a heading to jump to it.</li></ul>
<h2>Saving and history</h2>
<ul><li>Notes save as you type. There's no save button.</li><li>Right-click a note in the sidebar and choose <strong>Version history</strong> to see and restore earlier versions.</li><li>Deleted notes stay in the trash for 30 days.</li><li>Right-click and choose <strong>Export…</strong> to create HTML, PDF or Markdown files.</li></ul>
<h2>Working with AI</h2>
<p>Connect Claude Code in Settings → <strong>MCP</strong>, and AI can find, read and write notes and edit diagrams, canvases and image marks. Right-click a note or image to copy its <code>Title (n_…)</code> and paste it to point the AI at it. Changes made by AI appear as <strong>AI</strong> in version history, so you can undo them.</p>
<section data-footnotes><ol><li id="fn-1">Notes are saved under <code>notes</code> in the vault folder, in the same folder structure as the sidebar. You can open the vault folder from Settings → General.</li></ol></section>`;

const LINKED = String.raw`<p>This note is linked from <a href="note://__MAIN_ID__">Welcome to DevNote</a>.</p>
<p>Notes that link here appear automatically under <strong>Backlinks</strong> at the bottom.</p>
<ul><li>Hover over a link to preview the start of that note.</li><li>Links keep working when you rename a note or move it to another folder.</li><li>If the target note is deleted, the link is struck through.</li></ul>`;

export const en: SampleContent = {
  folder: "Getting started",
  mainTitle: "Welcome to DevNote",
  linkedTitle: "Note links and backlinks",
  figureCaption: "DevNote window — rectangles and numbers drawn with the image editor",
  canvas: sampleCanvas("Sensor node layout", { mcu: "MCU", sensor: "Temp/humidity sensor", radio: "BLE module", battery: "Battery", flash: "SPI flash" }),
  main: MAIN,
  linked: LINKED,
};
