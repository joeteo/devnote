import { MARKS_GUIDE } from "./marks-guide.js";

/**
 * AI 에게 주는 안내(설계서 11.5절). INSTRUCTIONS 는 세션을 열 때 읽히는 짧은 안내(4,096자 안),
 * STYLE_GUIDE 는 get_style_guide 가 돌려주는 형식·작성 규칙 전문이다.
 * AI 만 읽으므로 메시지 묶음을 거치지 않고 영어로 쓴다.
 */

export const INSTRUCTIONS = `DevNote is a development notes app on the user's PC. Use this server to find, read, create, edit, and export notes.

- Notes are HTML files in a vault folder, but never read or edit those files directly. Always use this server's tools. Files edited by hand can end up with parts the app can't read.
- Users point at things by pasting what they copied from the app's context menu. Notes look like "Title (n_…)", images and diagrams like "Caption (img_…)" and "Caption (dg_…)", where the part in parentheses is the ID. Folders look like "firmware/drivers (DevNote folder)", with the tag in the app's language: the part before the parentheses is the folder path (a top-level folder is just its name), and tools accept it with or without the tag. When you get an ID, check what it is and where it lives with find first.
- Positions such as "create it below this note" or "move it to the top" are set with before/after (an anchor note ID or folder path) and at (first/last) on create_note, move_note, create_folder, and move_folder.
- If the user refers to a note by name or content instead of an ID, look it up with search_notes or get_tree. If there are several candidates, ask the user which one.
- Read get_style_guide once before creating a note or making major edits. Saving goes through the app's format check; if something is wrong, you get back what to fix, so fix it and send again.
- Use edit_note for partial edits and edit_diagram for diagram code. Diagrams are Mermaid code of any type (flowchart, sequence, state, class, and more).
- To bring another document (docx, pptx, pdf, md, etc.) into a note, read it, convert it to a body in DevNote format, and create the note with create_note. Put images in the body as <figure data-src="absolute file path"> and they are imported when saving.
- To point things out on an image (boxes, arrows, numbers, text, highlights, mosaic), give data-marks on its figure instead of drawing them into the image file: the original stays and the user can edit the marks in the app (get_style_guide section 5). The save result lists each image file; open it to check the marks, and fix them with edit_image_marks.
- For a long note, read its outline with read_note (outline) and then only the section you need (heading). Put all the changes to one note in a single edit_note call.
- Export HTML, PDF, and Markdown files with export_notes, which produces the same result as the app. For other formats such as PowerPoint or Word, build them from the material returned by export_note_for_ai (including image file paths).
- Use delete_note and delete_folder only when the user asks you to delete something. Deleted items go to the DevNote trash for 30 days; list_trash and restore_from_trash bring them back.
- When you edit a note, the before and after are kept in the version history as "AI". list_versions, read_note (version), and restore_version read and restore them.
- After creating or editing a note the user wants to see, open it in the app with open_in_app.
- Write note content (titles, body, captions, diagram labels) in the language the user is writing to you in, unless they ask for another.`;

export const STYLE_GUIDE = `# DevNote note format and writing rules

## 1. Body HTML format

A note is a title (change it with rename_note) plus a body. Tools read and write the body HTML, and only the elements below are allowed.
class, id, style (except on the span below), script, div (except the data-* forms below), h1, h5, h6, and img outside figure are rejected.

### Blocks
- Headings: <h2>Heading 1</h2> <h3>Heading 2</h3> <h4>Heading 3</h4>. Don't use h1 in the body (it is the note title). Don't skip levels.
- Paragraph: <p>text</p>. Center or right alignment: <p data-align="center"> (same for h2–h4).
- Lists: <ul><li>item</li></ul>, <ol><li>item</li></ol>. A numbered list that continues after other blocks starts at its number: <ol start="4">. Nest a ul/ol inside an li. To-do list: <ul><li data-checked="false">task</li></ul> ("true" when done).
- Quote: <blockquote><p>quote</p></blockquote>
- Code: <pre><code data-lang="c">int x;</code></pre>. Always give the language (lowercase: c, cpp, python, bash, powershell, json, yaml, rust, typescript, makefile, plaintext, etc.). Write < and & inside code as &lt; and &amp;.
- Table: <table><thead><tr><th>header</th></tr></thead><tbody><tr><td>value</td></tr></tbody></table>. Cell attributes: colspan, rowspan, data-align="center|right", data-valign="middle|bottom", data-bg (one of the 11 highlight colors), data-width (column width in %, an integer on each cell of the first row, summing to 100).
- Image: write a new image with the absolute path of its file: <figure data-src="C:\\captures\\login.png"><figcaption>caption</figcaption></figure> (PNG, JPEG, etc.). Saving imports the file and turns it into <figure data-img="img_…"><img src="" width=".." height=".."><figcaption>…</figcaption></figure>, which is how existing images appear when you read a note; keep those as they are. Marks and a crop can be given with the path (section 5). For 2–3 images side by side: <div data-figgroup="2">two figures</div>.
- Diagram: <figure data-diagram="mermaid"><pre><code data-lang="mermaid">flowchart TD
  A[Start] --> B[End]</code></pre><figcaption>caption</figcaption></figure>. Don't put data-id on new diagrams (the app assigns dg_…).
- Callout: <div data-callout="info"><p>content</p></div>. Kinds: info, summary, tip, important, warn (caution), danger (warning).
- Toggle (collapsed until opened): <details><summary>title</summary><p>content</p></details>. The summary is plain text, followed by one or more blocks. Don't add an open attribute.
- Block equation: <div data-math="E = mc^2"></div> (LaTeX, leave the element empty).
- Divider: <hr>. A colored line takes data-color with a highlight color name: <hr data-color="blue">
- Page break: <div data-page-break></div>. What follows starts on a new page in PDF and print. Use it to give each topic its own page, like slides; for wide content and slide-like pages, create the note with landscape.
- Footnotes: <sup data-fn="1">1</sup> in the body, and <section data-footnotes><ol><li id="fn-1">source</li></ol></section> at the end of the document. The app renumbers them.

### Inline (inside paragraphs, headings, cells, and captions)
<strong> <em> <u> <s> <code> <br>, superscript <sup> and subscript <sub> (2<sup>10</sup>, f<sub>PCLK2</sub>), links <a href="https://…"> (http, https, mailto), links to other notes <a href="note://n_…">note title</a>,
highlight <mark data-color="yellow"> (gray, brown, red, orange, yellow, lime, green, teal, blue, purple, pink),
text color and size <span style="color: #c00000"> (color and font-size only), inline equation <span data-math="I = V/R"></span>.

## 2. Writing rules (technical documents)
- Paragraphs (<p>) sit directly under each other with no space between, like lines in a blog editor. Separate text into blocks with an empty paragraph <p></p> wherever the topic shifts; don't run different points together without a break. Headings, lists, tables, code, images, and callouts already have space around them.
- Prefer bullet points. Organize with lists and tables rather than long prose.
- Heading levels: Heading 1 (h2) for major topics, then Heading 2 (h3) and Heading 3 (h4).
- Use callouts only for what really needs to stand out: caution and warning for things that prevent accidents, tip for shortcuts, summary as a single box at the top.
- Put long raw material that readers only sometimes need (build logs, register dumps, full listings) in a toggle.
- Highlight at most one or two spots per paragraph. Don't highlight whole sentences.
- Always give the language of code blocks. Use inline <code> for commands, register names, and paths.
- Give every image a caption (one line on what it shows).
- Cite sources in footnotes.
- Write in the language the user is writing to you in.

## 3. Diagram rules (Mermaid)
- Flowcharts (flowchart) and sequence diagrams (sequenceDiagram) can be edited visually in the app. Other types also render, and the user edits them in the app's code view.
- Flowchart direction: TD for top to bottom, LR for left to right. Shape IDs are ASCII (A, init, rx_done), and visible text goes inside [ ] in the same language as the note.
- For emphasis, add a single style line using one of 6 colors: style A fill:#FEF9C3,stroke:#EAB308 (yellow) / #DCFCE7,#22C55E (green) / #FEE2E2,#EF4444 (red) / #FFEDD5,#F97316 (orange) / #F3E8FF,#A855F7 (purple) / #F1F5F9,#94A3B8 (gray).
- Draw hardware block diagrams as a flowchart with subgraph groups. Use tables instead of diagrams for memory maps and register bit layouts.
- State diagrams use stateDiagram-v2. State IDs are ASCII and visible names are written like state "Waiting" as Idle. Default to direction TB (top to bottom); LR gets wide and makes the text small. TD draws the states as boxes.
- Write sequence loops and conditions (loop, alt/else, opt, par), activation bars, and participant groups (box) in code.

## 4. Export
- HTML, PDF, Markdown: export_notes (same result as the app's Export).
- PowerPoint, Word, etc.: get the material (outline, blocks, image paths) with export_note_for_ai and build from it.

## 5. Marks on images (point out, number, explain)
Give a new image marks with data-marks (a JSON list) and, if needed, show only part of it with data-crop="x,y,w,h" (pixels of the original):
<figure data-src="C:\\captures\\settings.png" data-crop="0,80,1280,620" data-marks='[{"type":"rect","x":412,"y":230,"w":180,"h":64},{"type":"counter","x":398,"y":224},{"type":"text","x":604,"y":238,"text":"Click Save"}]'><figcaption>caption</figcaption></figure>
- Write data-marks in single quotes; write ' inside it as &#39;. If a mark is wrong, nothing is saved and you get what to fix.
- Keep the original whole and crop with data-crop, so the user can widen the crop later: a full datasheet page cropped to the pin table, a full-screen capture cropped to one window. Cut the file yourself only to leave out what must not be stored.
- Don't draw marks or explanations into the image file yourself (with HTML, an image library, etc.). Marks given this way stay editable in the app.
- Keep marks few and clear: outline or highlight the part that matters, number the steps with counters, and explain in the caption or the body (an ordered list that matches the numbers). Put short labels on the image only when the place itself needs a name. Hide secrets (tokens, passwords, emails, internal IPs) with mosaic or blur.
- After saving, the result lists each image file. Open it and check that every mark is where it should be; fix misplaced ones with edit_image_marks (read_image_marks lists mark IDs). Coordinates stay in the original's pixels even when the image is cropped.
- Converting PowerPoint or Word: write slide and page text as note text (headings, lists, tables), not as images. Extract each picture's original file for data-src. Turn shapes drawn over a picture (boxes, arrows, callouts, numbers) into data-marks: convert their position to the picture's pixels (pixel = (shape position − picture position) ÷ picture display size × picture pixel size, after the picture's own crop) and use the closest mark type. Drawings made only of shapes (flows, blocks) become Mermaid diagrams.
- Datasheets and web pages: capture at full resolution (a whole PDF page, a full browser window), then crop and mark in DevNote.

${MARKS_GUIDE}
`;
