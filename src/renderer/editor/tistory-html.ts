import type { Editor } from "@tiptap/core";
import { AllSelection } from "@tiptap/pm/state";
import { activeLocale } from "@shared/i18n/index.js";
import { editorToStoredHtml } from "./schema-bridge.js";
import { editorText } from "./messages/index.js";
import { reportError, reportNotice } from "../shell/notice-store.js";

/**
 * 노트(저장 HTML) → 티스토리 편집기 기본 모드에 붙일 HTML(설계서 10.3).
 * 티스토리 편집기가 쓰는 표시(data-ke-*)로 옮겨 붙인 뒤 바로 고칠 수 있게 한다.
 * 그림·다이어그램은 올려야 쓸 수 있어 "[그림: 캡션]" 자리만 남긴다.
 */

/** 형광 11색. tokens.css 밝은 테마 값과 같다 */
const MARK_HEX: Readonly<Record<string, string>> = {
  gray: "#e9ecef",
  brown: "#f3e9e1",
  red: "#ffc9c9",
  orange: "#ffe8cc",
  yellow: "#fff3a3",
  lime: "#e9fac8",
  green: "#d3f9d8",
  teal: "#c3fae8",
  blue: "#d0ebff",
  purple: "#e5dbff",
  pink: "#ffe2f0",
};

/** 제목 1·2·3 과 본문의 티스토리 글자 크기 */
const KE_SIZE: Readonly<Record<string, string>> = { H2: "size26", H3: "size23", H4: "size20", P: "size16" };

/** 목록 깊이별 글머리 */
const BULLETS = ["disc", "circle", "square"] as const;

type Out = Document;

function element(out: Out, tag: string, attributes: Readonly<Record<string, string>> = {}): HTMLElement {
  const created = out.createElement(tag);
  for (const [name, value] of Object.entries(attributes)) created.setAttribute(name, value);
  return created;
}

function textBlock(out: Out, tag: "P" | "H2" | "H3" | "H4", align: string | null): HTMLElement {
  const block = element(out, tag.toLowerCase(), { "data-ke-size": KE_SIZE[tag]! });
  if (align !== null) block.style.textAlign = align;
  return block;
}

function placeholder(out: Out, label: string): HTMLElement {
  const block = textBlock(out, "P", null);
  block.textContent = label;
  return block;
}

/** 인라인 내용을 옮긴다 */
function appendInline(out: Out, from: Node, to: Node): void {
  for (const child of Array.from(from.childNodes)) {
    if (child.nodeType === child.TEXT_NODE) {
      to.appendChild(out.createTextNode(child.textContent ?? ""));
      continue;
    }
    if (child.nodeType !== child.ELEMENT_NODE) continue;
    const source = child as Element;
    const wrap = (tag: string, attributes: Readonly<Record<string, string>> = {}): void => {
      const created = element(out, tag, attributes);
      appendInline(out, source, created);
      to.appendChild(created);
    };
    switch (source.tagName) {
      case "STRONG":
        wrap("b");
        break;
      case "EM":
        wrap("i");
        break;
      case "U":
      case "S":
      case "CODE":
      case "SUB":
        wrap(source.tagName.toLowerCase());
        break;
      case "BR":
        to.appendChild(element(out, "br"));
        break;
      case "SUP":
        if (source.hasAttribute("data-fn")) {
          const reference = element(out, "sup");
          reference.textContent = `[${source.textContent ?? ""}]`;
          to.appendChild(reference);
        } else wrap("sup");
        break;
      case "MARK": {
        const hex = MARK_HEX[source.getAttribute("data-color") ?? "yellow"] ?? MARK_HEX["yellow"]!;
        wrap("span", { style: `background-color: ${hex};` });
        break;
      }
      case "SPAN": {
        const latex = source.getAttribute("data-math");
        if (latex !== null) {
          to.appendChild(out.createTextNode(`$${latex}$`));
          break;
        }
        // 글자색·배경색만 남긴다(글꼴·크기는 블로그 글꼴을 따른다)
        const kept = (source.getAttribute("style") ?? "")
          .split(";")
          .map((rule) => rule.trim())
          .filter((rule) => /^(color|background-color)\s*:/i.test(rule))
          .map((rule) => `${rule};`)
          .join(" ");
        if (kept === "") appendInline(out, source, to);
        else wrap("span", { style: kept });
        break;
      }
      case "A": {
        const href = source.getAttribute("href") ?? "";
        // 노트·제목·파일 링크는 블로그에서 갈 곳이 없어 글만 남긴다
        if (source.hasAttribute("data-file") || !/^(https?:|mailto:)/i.test(href)) appendInline(out, source, to);
        else wrap("a", { href, target: "_blank", rel: "noopener noreferrer" });
        break;
      }
      default:
        appendInline(out, source, to);
    }
  }
}

/** 칸 하나. 너비·정렬·배경색은 티스토리 표처럼 style 로 */
function tableCell(out: Out, source: Element): HTMLElement {
  const cell = element(out, "td");
  for (const name of ["colspan", "rowspan"]) {
    const value = source.getAttribute(name);
    if (value !== null && value !== "1") cell.setAttribute(name, value);
  }
  const widths = (source.getAttribute("data-width") ?? "").split(",").map(Number).filter((width) => width > 0);
  if (widths.length > 0) cell.style.width = `${widths.reduce((sum, width) => sum + width, 0)}%`;
  const align = source.getAttribute("data-align");
  if (align !== null) cell.style.textAlign = align;
  const valign = source.getAttribute("data-valign");
  if (valign !== null) cell.style.verticalAlign = valign;
  const background = MARK_HEX[source.getAttribute("data-bg") ?? ""];
  if (background !== undefined) cell.style.backgroundColor = background;
  if (source.tagName === "TH") {
    const bold = element(out, "b");
    appendInline(out, source, bold);
    cell.appendChild(bold);
  } else appendInline(out, source, cell);
  return cell;
}

function table(out: Out, source: Element): HTMLElement {
  const created = element(out, "table", { style: "border-collapse: collapse; width: 100%;", border: "1", "data-ke-align": "alignLeft", "data-ke-style": "style1" });
  const body = element(out, "tbody");
  for (const row of Array.from(source.querySelectorAll("tr"))) {
    const tr = element(out, "tr");
    for (const cell of Array.from(row.children)) tr.appendChild(tableCell(out, cell));
    body.appendChild(tr);
  }
  created.appendChild(body);
  return created;
}

function list(out: Out, source: Element, depth: number): HTMLElement {
  const ordered = source.tagName === "OL";
  const kind = ordered ? "decimal" : BULLETS[depth % BULLETS.length]!;
  const created = element(out, ordered ? "ol" : "ul", { style: `list-style-type: ${kind};`, "data-ke-list-type": kind });
  const start = source.getAttribute("start");
  if (ordered && start !== null) created.setAttribute("start", start);
  for (const item of Array.from(source.children)) {
    const li = element(out, "li");
    const checked = item.getAttribute("data-checked");
    if (checked !== null) li.appendChild(out.createTextNode(checked === "true" ? "☑ " : "☐ "));
    // 첫 문단은 글을 바로 담는다(티스토리 목록 모양). 안쪽 목록 등 나머지는 블록으로
    const rest = item.cloneNode(true) as Element;
    const first = rest.firstElementChild;
    if (first?.tagName === "P") {
      appendInline(out, first, li);
      first.remove();
    }
    appendBlocks(out, rest, li, depth + 1);
    created.appendChild(li);
  }
  return created;
}

function figureLabel(figure: Element): string {
  const text = editorText();
  const caption = (figure.querySelector("figcaption")?.textContent ?? "").trim();
  return figure.hasAttribute("data-diagram") ? text.tistoryDiagramSlot(caption) : text.tistoryImageSlot(caption);
}

/** 블록을 옮긴다. depth 는 목록 깊이 */
function appendBlocks(out: Out, from: Element, to: Node, depth: number): void {
  for (const child of Array.from(from.children)) {
    switch (child.tagName) {
      case "H2":
      case "H3":
      case "H4":
      case "P": {
        const block = textBlock(out, child.tagName, child.getAttribute("data-align"));
        appendInline(out, child, block);
        to.appendChild(block);
        break;
      }
      case "UL":
      case "OL":
        to.appendChild(list(out, child, depth));
        break;
      case "BLOCKQUOTE":
      case "DIV":
        if (child.hasAttribute("data-math")) to.appendChild(placeholder(out, `$$${child.getAttribute("data-math") ?? ""}$$`));
        else if (child.hasAttribute("data-figgroup")) for (const figure of Array.from(child.querySelectorAll("figure"))) to.appendChild(placeholder(out, figureLabel(figure)));
        else if (child.tagName === "BLOCKQUOTE" || child.hasAttribute("data-callout")) {
          const quote = element(out, "blockquote", { "data-ke-style": "style2" });
          appendBlocks(out, child, quote, depth);
          to.appendChild(quote);
        } else if (!child.hasAttribute("data-page-break")) appendBlocks(out, child, to, depth);
        break;
      case "PRE": {
        const language = child.querySelector("code")?.getAttribute("data-lang") ?? "plaintext";
        const pre = element(out, "pre", { class: language, "data-ke-language": language, "data-ke-type": "codeblock" });
        const code = element(out, "code");
        code.textContent = child.textContent ?? "";
        pre.appendChild(code);
        to.appendChild(pre);
        break;
      }
      case "TABLE":
        to.appendChild(table(out, child));
        break;
      case "FIGURE":
        to.appendChild(placeholder(out, figureLabel(child)));
        break;
      case "HR":
        to.appendChild(element(out, "hr", { contenteditable: "false", "data-ke-type": "horizontalRule", "data-ke-style": "style1" }));
        break;
      case "DETAILS": {
        const summary = child.querySelector(":scope > summary");
        if (summary !== null) {
          const title = textBlock(out, "P", null);
          const bold = element(out, "b");
          appendInline(out, summary, bold);
          title.appendChild(bold);
          to.appendChild(title);
        }
        const rest = child.cloneNode(true) as Element;
        rest.querySelector(":scope > summary")?.remove();
        appendBlocks(out, rest, to, depth);
        break;
      }
      case "SECTION":
        // 각주: 구분선 뒤에 "[n] 내용" 문단
        to.appendChild(element(out, "hr", { contenteditable: "false", "data-ke-type": "horizontalRule", "data-ke-style": "style1" }));
        Array.from(child.querySelectorAll("li")).forEach((item, index) => {
          const note = textBlock(out, "P", null);
          note.appendChild(out.createTextNode(`[${index + 1}] `));
          appendInline(out, item, note);
          to.appendChild(note);
        });
        break;
      default:
        appendBlocks(out, child, to, depth);
    }
  }
}

export function toTistoryHtml(storedBody: string): string {
  const parsed = new DOMParser().parseFromString(`<body>${storedBody}</body>`, "text/html");
  const root = parsed.createElement("div");
  appendBlocks(parsed, parsed.body, root, 0);
  return root.innerHTML;
}

/** 티스토리용 복사를 우클릭 메뉴에 띄울 때: 한국어 화면에서 노트 전체를 골랐을 때(Ctrl+A)만. 티스토리는 한국 서비스다 */
export function offersTistoryCopy(editor: Editor): boolean {
  return activeLocale() === "ko" && editor.state.selection instanceof AllSelection;
}

/** 노트 전체를 티스토리용 HTML(과 글)로 복사한다 */
export function copyNoteForTistory(editor: Editor): void {
  const text = editorText();
  const html = toTistoryHtml(editorToStoredHtml(editor.getHTML()));
  const item = new ClipboardItem({
    "text/plain": new Blob([editor.getText({ blockSeparator: "\n\n" })], { type: "text/plain" }),
    "text/html": new Blob([html], { type: "text/html" }),
  });
  void navigator.clipboard
    .write([item])
    .then(() => reportNotice({ level: "info", text: text.copiedForTistory }))
    .catch((cause: unknown) => reportError(text.copyFailed, cause));
}
