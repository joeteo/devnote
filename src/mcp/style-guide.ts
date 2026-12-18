import { MARKS_GUIDE } from "./marks-guide.js";

/**
 * AI 에게 주는 안내(설계서 11.5절). INSTRUCTIONS 는 세션을 열 때 읽히는 짧은 안내(4,096자 안),
 * styleGuide 는 get_style_guide 가 돌려주는 형식·작성 규칙이다. 글만 쓰는 노트가 그림 안내까지 읽지 않게 둘로 나눈다.
 * AI 만 읽으므로 메시지 묶음을 거치지 않고 영어로 쓴다.
 */

export const INSTRUCTIONS = `DevNote is a development notes app on the user's PC. Use this server to find, read, create, edit, and export notes.

- Notes are HTML files in a vault folder, but never read or edit those files directly. Always use this server's tools. Files edited by hand can end up with parts the app can't read.
- Users point at things by pasting what they copied from the app's context menu. Notes look like "Title (n_…)", images and diagrams like "Caption (img_…)" and "Caption (dg_…)", where the part in parentheses is the ID. Folders look like "firmware/drivers (DevNote folder)", with the tag in the app's language: the part before the parentheses is the folder path (a top-level folder is just its name), and tools accept it with or without the tag. When you get an ID, check what it is and where it lives with find first.
- Positions such as "create it below this note" or "move it to the top" are set with before/after (an anchor note ID or folder path) and at (first/last) on create_note, move_note, create_folder, and move_folder.
- If the user refers to a note by name or content instead of an ID, look it up with search_notes or get_tree. If there are several candidates, ask the user which one.
- Read get_style_guide once before creating a note or making major edits; when the note will have marks on images or a canvas, ask for part "all" in that one call. Saving goes through the app's format check; if something is wrong, you get back what to fix, so fix it and send again.
- Use edit_note for partial edits and edit_diagram for diagram code. Diagrams are Mermaid code of any type (flowchart, sequence, packet, state, class, and more) or WaveDrom code (timing diagrams, register bit fields).
- To bring another document (docx, pptx, pdf, md, etc.) into a note, read it, convert it to a body in DevNote format, and create the note with create_note. Put images in the body as <figure data-src="absolute file path"> and they are imported when saving.
- To point things out on an image (boxes, arrows, numbers, text, highlights, mosaic), give data-marks on its figure instead of drawing them into the image file: the original stays and the user can edit the marks in the app (get_style_guide part "images"). The save result lists each image file; open it to check the marks, and fix them with edit_image_marks.
- Draw structure pictures (software architecture, module blocks, data and audio paths, signal chains, hardware blocks) on a blank canvas: <figure data-canvas="WIDTHxHEIGHT" data-marks='…'> with shapes and attached connectors (get_style_guide part "images"). Steps, decisions, and message order are Mermaid diagrams.
- For a long note (search_notes and find show the size), read its outline with read_note (outline) and then only the section you need (heading), not the whole body. Put all the changes to one note in a single edit_note call.
- Export HTML, PDF, and Markdown files with export_notes, which produces the same result as the app. For other formats such as PowerPoint or Word, build them from the material returned by export_note_for_ai (including image file paths).
- Use delete_note and delete_folder only when the user asks you to delete something. Deleted items go to the DevNote trash for 30 days; list_trash and restore_from_trash bring them back.
- When you edit a note, the before and after are kept in the version history as "AI". list_versions, read_note (version), and restore_version read and restore them.
- After creating or editing a note the user wants to see, open it in the app with open_in_app.
- Write note content (titles, body, captions, diagram labels) in the language the user is writing to you in, unless they ask for another.`;

const TEXT_GUIDE = `# DevNote note format and writing rules

## 1. Body HTML format

A note is a title (change it with rename_note) plus a body. Tools read and write the body HTML, and only the elements below are allowed.
class, id, style (except on the span below), script, div (except the data-* forms below), h1, h5, h6, and img outside figure are rejected.

### Blocks
- Headings: <h2>Heading 1</h2> <h3>Heading 2</h3> <h4>Heading 3</h4>. Don't use h1 in the body (it is the note title). Don't skip levels. A heading that something links to has data-id="h_…"; keep it when you edit the heading, or those links break.
- Paragraph: <p>text</p>. Center or right alignment: <p data-align="center"> (same for h2–h4).
- Lists: <ul><li>item</li></ul>, <ol><li>item</li></ol>. A numbered list that continues after other blocks starts at its number: <ol start="4">. Nest a ul/ol inside an li. To-do list: <ul><li data-checked="false">task</li></ul> ("true" when done).
- Quote: <blockquote><p>quote</p></blockquote>
- Code: <pre><code data-lang="c">int x;</code></pre>. Always give the language (lowercase: c, cpp, python, bash, powershell, json, yaml, rust, typescript, makefile, plaintext, etc.). Write < and & inside code as &lt; and &amp;. <pre data-line-numbers> shows line numbers.
- Table: <table><thead><tr><th>header</th></tr></thead><tbody><tr><td>value</td></tr></tbody></table>. Cell attributes: colspan, rowspan, data-align="center|right", data-valign="middle|bottom", data-bg (one of the 11 highlight colors), data-width (column width in %, an integer on each cell of the first row, summing to 100).
- Image: write a new image with the absolute path of its file: <figure data-src="C:\\captures\\login.png"><figcaption>caption</figcaption></figure> (PNG, JPEG, etc.). Saving imports the file and turns it into <figure data-img="img_…"><img src="" width=".." height=".."><figcaption>…</figcaption></figure>, which is how existing images appear when you read a note; keep those as they are. Marks and a crop can be given with the path (section 5). For 2–3 images side by side: <div data-figgroup="2">two figures</div>.
- Diagram: <figure data-diagram="mermaid"><pre><code data-lang="mermaid">flowchart TD
  A[Start] --> B[End]</code></pre><figcaption>caption</figcaption></figure>. Don't put data-id on new diagrams (the app assigns dg_…).
- Callout: <div data-callout="info"><p>content</p></div>. Kinds: info, summary, tip, important, warn (caution), danger (warning).
- Toggle (collapsed until opened): <details><summary>title</summary><p>content</p></details>. The summary is plain text, followed by one or more blocks. Don't add an open attribute.
- Block equation: <div data-math="E = mc^2"></div> (LaTeX, leave the element empty).
- Divider: <hr>. A colored line takes data-color with a highlight color name: <hr data-color="blue">
- Page break: <div data-page-break></div>. What follows starts on a new page in PDF and print. Use it to give each topic its own page, like slides; for wide content and slide-like pages, create the note with landscape.
- Footnotes: <sup data-fn="1">1</sup> in the body, and <section data-footnotes><ol><li id="fn-1">source</li></ol></section> at the end of the document. The app renumbers them. Refer to each footnote only once; cite the same source again with a new number.

### Inline (inside paragraphs, headings, cells, and captions)
<strong> <em> <u> <s> <code> <br>, superscript <sup> and subscript <sub> (2<sup>10</sup>, f<sub>PCLK2</sub>), links <a href="https://…"> (http, https, mailto), links to other notes <a href="note://n_…">note title</a>, links to a heading in a note <a href="note://n_…#heading text or its outline number">text</a> and in the note you're writing <a href="note://#heading text">text</a> (saving finds the heading and turns it into #h_…; a known heading ID h_… also works; if no heading or several headings match, nothing is saved and the candidates come back) (data-button on any link shows it as a button; data-button="soft-COLOR" or "solid-COLOR" sets its look, COLOR: green, red, orange, purple, gray, and solid-blue),
links to files and folders on this PC <a data-file="D:\\HW\\schematic v2.pdf">schematic</a> (an absolute path, or a path relative to the vault folder like datasheets/STM32F4.pdf; saving fills in href. Open the file yourself when you need its contents),
highlight <mark data-color="yellow"> (gray, brown, red, orange, yellow, lime, green, teal, blue, purple, pink),
text color and size <span style="color: #c00000"> (color and font-size only), inline equation <span data-math="I = V/R"></span>.

## 2. Writing rules (technical documents)
- A <p> is one line, like pressing Enter in a blog editor. Where you'd start a new paragraph, put one empty <p></p>. Headings already have space above them.
- Prefer bullet points. Organize with lists and tables rather than long prose.
- Heading levels: Heading 1 (h2) for major topics, then Heading 2 (h3) and Heading 3 (h4).
- Use callouts only for what really needs to stand out: caution and warning for things that prevent accidents, tip for shortcuts, summary as a single box at the top.
- Put long raw material that readers only sometimes need (build logs, register dumps, full listings) in a toggle.
- Highlight at most one or two spots per paragraph. Don't highlight whole sentences.
- Always give the language of code blocks. Use inline <code> for commands, register names, and paths.
- Give every image a caption (one line on what it shows). Longer explanations are easier to read in the note text.
- Cite sources in footnotes.
- Write in the language the user is writing to you in.

## 3. Diagram rules (Mermaid, WaveDrom)
- Flowcharts (flowchart), sequence diagrams (sequenceDiagram), and packets (packet) can be edited visually in the app. Other Mermaid types also render, and the user edits them in the app's code view.
- Flowchart direction: TD for top to bottom, LR for left to right. Shape IDs are ASCII (A, init, rx_done), and visible text goes inside [ ] in the same language as the note.
- For emphasis, add a single style line using one of 6 colors: style A fill:#FEF9C3,stroke:#EAB308 (yellow) / #DCFCE7,#22C55E (green) / #FEE2E2,#EF4444 (red) / #FFEDD5,#F97316 (orange) / #F3E8FF,#A855F7 (purple) / #F1F5F9,#94A3B8 (gray).
- Hardware and software block diagrams are canvases (section 6), not flowcharts. Use tables for memory maps.
- Packet and frame layouts: Mermaid packet, one field per line as range and name. The numbers may be bytes or bits; write them as the datasheet counts:
  packet
    0: "STX"
    1-2: "Length"
    3-10: "Data"
- Timing diagrams and register bit fields are WaveDrom code (WaveJSON, written as JSON5) in the same figure: <figure data-diagram="wavedrom"><pre><code data-lang="wavedrom">{signal: [...]}</code></pre><figcaption>caption</figcaption></figure>. Write only what WaveDrom supports.
  Timing: {signal: [{name: 'CLK', wave: 'p.....'}, {name: 'CS', wave: '10...1'}, {name: 'MOSI', wave: 'x345.x', data: ['CMD', 'ADDR', 'DATA']}]}
  Register: {reg: [{name: 'EN', bits: 1, attr: 'RW'}, {name: 'MODE', bits: 2, attr: 'RW'}, {bits: 5}]} lists fields from bit 0 up; a field without name is reserved.
- From a datasheet register description, draw the register's bit fields and follow it with a table of each field (bits, name, access, reset value, meaning).
- State diagrams use stateDiagram-v2. State IDs are ASCII and visible names are written like state "Waiting" as Idle. Default to direction TB (top to bottom); LR gets wide and makes the text small. TD draws the states as boxes.
- Write sequence loops and conditions (loop, alt/else, opt, par), activation bars, and participant groups (box) in code.

## 4. Export
- HTML, PDF, Markdown: export_notes (same result as the app's Export).
- PowerPoint, Word, etc.: get the material (outline, blocks, image paths) with export_note_for_ai and build from it.
`;

const IMAGES_GUIDE = `## 5. Marks on images (point out, number, explain)
Give a new image marks with data-marks (a JSON list) and, if needed, show only part of it with data-crop="x,y,w,h" (pixels of the original):
<figure data-src="C:\\captures\\settings.png" data-crop="0,80,1280,620" data-marks='[{"type":"rect","x":412,"y":230,"w":180,"h":64},{"type":"counter","x":398,"y":224},{"type":"text","x":604,"y":238,"text":"Click Save"}]'><figcaption>caption</figcaption></figure>
- Write data-marks in single quotes; write ' inside it as &#39;. If a mark is wrong, nothing is saved and you get what to fix.
- Keep the original whole and crop with data-crop, so the user can widen the crop later: a full datasheet page cropped to the pin table, a full-screen capture cropped to one window. Cut the file yourself only to leave out what must not be stored.
- Don't draw marks or explanations into the image file yourself (with HTML, an image library, etc.). Marks given this way stay editable in the app.
- Keep marks few and clear: outline or highlight the part that matters, number the steps with counters, and explain what they mean in the note, in whatever form fits. Put short labels on the image only when the place itself needs a name. Hide secrets (tokens, passwords, emails, internal IPs) with mosaic or blur.
- After saving, the result lists each image file. Open it and check that every mark is where it should be; fix misplaced ones with edit_image_marks (read_image_marks lists mark IDs). Coordinates stay in the original's pixels even when the image is cropped.
- Converting PowerPoint or Word: write slide and page text as note text (headings, lists, tables), not as images. Extract each picture's original file for data-src. Turn shapes drawn over a picture (boxes, arrows, callouts, numbers) into data-marks: convert their position to the picture's pixels (pixel = (shape position − picture position) ÷ picture display size × picture pixel size, after the picture's own crop) and use the closest mark type. Drawings made only of shapes become a canvas (section 6) that keeps their layout, or a Mermaid diagram when they are a step-by-step flow (section 3 vs 6).
- Datasheets and web pages: capture at full resolution (a whole PDF page, a full browser window), then crop and mark in DevNote.

## 6. Canvas (structure and path diagrams)
Choose by what the reader follows:
- Mermaid (section 3) when the reader follows order in time: steps and decisions of an algorithm, a state machine, calls and messages between parties. The app lays it out.
- Canvas when the reader follows space: which parts exist, how they nest (layers, chips, processes, threads), and which way data, audio, or signals travel between them (software architecture, module structure, data paths, audio playback and capture paths, signal chains, hardware blocks, buffer pipelines). You place every part.
- When the user names one, use it. When a drawing has both (a structure plus a sequence of events on it), draw the structure as a canvas and number the events with counters, explained in a list below it. If you still can't tell, ask the user.

Writing a canvas:
- <figure data-canvas="WIDTHxHEIGHT" data-marks='[…]'><figcaption>caption</figcaption></figure> creates a blank white canvas of that size (each side 16-8000 px) with the marks on it (format below). Pick the size from the layout; the note shows it at most 720 px wide (1080 px in a landscape note), so on a wider canvas shapes and gaps look smaller while line widths and font sizes keep their note size (make shapes big enough for their labels).
- Plan the layout on a grid before writing marks: the main path runs in one direction (left to right or top to bottom); parts of the same layer share a row or column; keep equal gaps (at least the label font size) between shapes and between a shape and the canvas edge.
- Parts are rect (rounded for software modules, square for hardware is a good default), ellipse, or diamond with a label. Give every part an id and connect parts with arrows whose from and to are those ids, so connectors follow the parts when the user moves them. Use "elbow" for block diagrams and data paths, "straight" for short direct links, "curved" when lines would otherwise cross or run along each other. Attached ends can leave and enter at any side and at any spot along it (side, at), so several connectors between the same parts can take separate paths.
- Group parts by drawing a bigger rect around them, listed before the parts inside it, with fill "none" or a light fill_color, line "dashed" for logical groups, and the group name as label with valign "top".
- Put what flows on the connector's label (data format, rate, bus, protocol) and keep labels short; put explanations in the note text.
- Use few colors with a meaning (one color per layer or per path), and make clear what each color means.
- Read the check list in the save result and open the image file. Fix overlaps and text that doesn't fit with edit_image_marks (update the shape size or position; connectors follow), and change the canvas size with its canvas argument.

${MARKS_GUIDE}
`;

export const STYLE_GUIDE_PARTS = ["text", "images", "all"] as const;

/** text: 1~4절(글·표·다이어그램), images: 5~6절(그림 표시·캔버스), all: 둘 다 */
export function styleGuide(part: (typeof STYLE_GUIDE_PARTS)[number]): string {
  if (part === "images") return IMAGES_GUIDE;
  if (part === "all") return `${TEXT_GUIDE}\n${IMAGES_GUIDE}`;
  return `${TEXT_GUIDE}\nSections 5 (marks on images) and 6 (canvas) are in part "images". Read it before drawing marks or a canvas.\n`;
}
