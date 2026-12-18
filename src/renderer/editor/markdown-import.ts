import MarkdownIt from "markdown-it";
import { diagramEngineOf } from "@shared/diagram/diagram-engine.js";
import { resolveCodeLanguage } from "@shared/render/code-languages.js";
import { detectCodeLanguage } from "@shared/render/code-language-detect.js";

/**
 * 마크다운 → 편집기 HTML. AI 출력·README·블로그 스크랩을 붙여 넣을 때 쓴다.
 * GFM(표·취소선·체크박스) 위에 각주 [^1], 수식 $…$ · $$…$$, 콜아웃 > [!NOTE], 형광 ==…==, ```mermaid 다이어그램,
 * 접기 <details><summary> 를 읽는다. 그 밖의 마크다운 안 HTML 은 글자로 둔다.
 */

/** 코드블록은 펜스로 쓴 것만 만든다(들여 쓴 줄은 글이다). 줄 하나 바꿈도 줄바꿈으로 둔다 */
const markdown = new MarkdownIt({ html: false, linkify: true, breaks: true }).disable("code");

/** 마크다운 처리에서 지킬 조각의 자리표시. 사용자 글에 나올 일 없는 사용자 정의 영역 글자를 쓴다. */
const OPEN = String.fromCharCode(0xe000);
const CLOSE = String.fromCharCode(0xe001);
/** 접기 글의 시작(뒤에 제목 번호)·끝 줄 자리표시 */
const DETAILS_START = String.fromCharCode(0xe002);
const DETAILS_END = String.fromCharCode(0xe003);

type Protected =
  | { readonly kind: "mathInline" | "mathBlock"; readonly latex: string }
  | { readonly kind: "footnote"; readonly text: string };

const CALLOUT_KINDS: Readonly<Record<string, string>> = {
  NOTE: "info",
  INFO: "info",
  ABSTRACT: "summary",
  SUMMARY: "summary",
  TLDR: "summary",
  TIP: "tip",
  IMPORTANT: "important",
  WARNING: "warn",
  CAUTION: "danger",
  DANGER: "danger",
};

/** 붙여 넣은 글이 마크다운처럼 보이는가. 줄 머리 문법이나 굵게·코드·링크 문법이 있으면 그렇다. */
export function looksLikeMarkdown(text: string): boolean {
  const lines = text.split(/\r?\n/);
  const blockSyntax = lines.some((line) => /^(#{1,6}\s|\s*[-*+]\s|\s*\d+\.\s|>\s?|```|\|.*\|\s*$|\$\$|\s*<details[\s>])/i.test(line));
  const inlineSyntax = /\*\*[^*\n]+\*\*|`[^`\n]+`|\[[^\]\n]+\]\([^)\s]+\)|\[\^[^\]]+\]/.test(text);
  return blockSyntax || inlineSyntax;
}

/** HTML 태그를 뺀 글자. 접기 제목은 글자만 담는다 */
function tagFreeText(html: string): string {
  const template = document.createElement("template");
  template.innerHTML = html;
  return (template.content.textContent ?? "").replace(/\s+/g, " ").trim();
}

/**
 * <details>·<summary>·</details> 줄을 자리표시 문단으로 바꾼다. 코드 펜스 안은 그대로 둔다.
 * 제목은 titles 에 모으고 자리표시에는 그 번호를 적는다.
 */
function markDetailsLines(source: string, titles: string[]): string {
  let fence: string | null = null;
  let awaitingTitle = false;
  const lines = source.split("\n").map((line) => {
    const fenceMark = /^\s*(`{3,}|~{3,})/.exec(line)?.[1];
    if (fenceMark !== undefined) {
      if (fence === null) fence = fenceMark[0]!;
      else if (fenceMark[0] === fence) fence = null;
      return line;
    }
    if (fence !== null) return line;
    const open = /^\s*<details(?:\s[^>]*)?>\s*(?:<summary>(.*?)<\/summary>)?\s*$/i.exec(line);
    if (open !== null) {
      titles.push(open[1] === undefined ? "" : tagFreeText(open[1]));
      awaitingTitle = open[1] === undefined;
      return `\n${DETAILS_START}${titles.length - 1}\n`;
    }
    const summary = /^\s*<summary>(.*?)<\/summary>\s*$/i.exec(line);
    if (summary !== null && awaitingTitle) {
      titles[titles.length - 1] = tagFreeText(summary[1] ?? "");
      awaitingTitle = false;
      return "";
    }
    if (line.trim() !== "") awaitingTitle = false;
    if (/^\s*<\/details>\s*$/i.test(line)) return `\n${DETAILS_END}\n`;
    return line;
  });
  return lines.join("\n");
}

/** 자리표시 문단 사이의 블록을 접기 글로 묶는다. 짝이 없는 끝은 버리고, 닫히지 않은 시작은 글 끝에서 닫는다 */
function liftDetails(root: DocumentFragment, titles: readonly string[]): void {
  const stack: Element[] = [];
  for (const child of Array.from(root.childNodes)) {
    const marker = child instanceof HTMLParagraphElement ? (child.textContent ?? "") : "";
    const start = new RegExp(`^${DETAILS_START}(\\d+)$`).exec(marker);
    if (start !== null) {
      const details = document.createElement("details");
      const summary = document.createElement("summary");
      summary.textContent = titles[Number(start[1])] ?? "";
      details.appendChild(summary);
      child.replaceWith(details);
      stack.at(-1)?.appendChild(details);
      stack.push(details);
      continue;
    }
    if (marker === DETAILS_END) {
      child.remove();
      stack.pop();
      continue;
    }
    stack.at(-1)?.appendChild(child);
  }
  for (const details of Array.from(root.querySelectorAll("details"))) {
    if (details.children.length === 1) details.appendChild(document.createElement("p"));
  }
  // 목록 안처럼 맨 바깥이 아닌 곳의 자리표시는 묶지 않고 지운다
  for (const paragraph of Array.from(root.querySelectorAll("p"))) {
    const text = paragraph.textContent ?? "";
    if (text.startsWith(DETAILS_START) || text === DETAILS_END) paragraph.remove();
  }
}

/** 수식·각주를 자리표시로 바꿔 마크다운 처리에서 지킨다. */
function protect(source: string, kept: Protected[]): string {
  const keep = (item: Protected): string => {
    kept.push(item);
    return `${OPEN}${kept.length - 1}${CLOSE}`;
  };

  const definitions = new Map<string, string>();
  const withoutDefinitions = source.replace(/^\[\^([^\]]+)\]:[ \t]*(.*)$/gm, (_, id: string, text: string) => {
    definitions.set(id, text.trim());
    return "";
  });

  return withoutDefinitions
    .replace(/^\$\$[ \t]*\n?([\s\S]+?)\n?[ \t]*\$\$[ \t]*$/gm, (_, latex: string) => keep({ kind: "mathBlock", latex: latex.trim() }))
    .replace(/(?<![$\\\w])\$([^$\s](?:[^$\n]*[^$\s])?)\$(?!\d)/g, (_, latex: string) => keep({ kind: "mathInline", latex }))
    .replace(/\[\^([^\]]+)\]/g, (_, id: string) => keep({ kind: "footnote", text: definitions.get(id) ?? "" }));
}

function elementFor(item: Protected): HTMLElement {
  if (item.kind === "footnote") {
    const sup = document.createElement("sup");
    sup.setAttribute("data-fn", "");
    sup.setAttribute("data-content", markdown.renderInline(item.text));
    return sup;
  }
  const element = document.createElement(item.kind === "mathBlock" ? "div" : "span");
  element.setAttribute("data-math", item.latex);
  return element;
}

/** 글자 노드 안의 자리표시와 ==형광== 을 요소로 바꾼다. 코드 안에서는 원래 글자로 되돌린다. */
function restoreInline(root: DocumentFragment, kept: readonly Protected[]): void {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const texts: Text[] = [];
  for (let node = walker.nextNode(); node !== null; node = walker.nextNode()) texts.push(node as Text);
  const pattern = new RegExp(`${OPEN}(\\d+)${CLOSE}|==([^=\\n]+)==`, "g");

  for (const text of texts) {
    const value = text.data;
    if (!value.includes(OPEN) && !value.includes("==")) continue;
    const inCode = (text.parentElement?.closest("code") ?? null) !== null;
    const parts: (string | HTMLElement)[] = [];
    let last = 0;
    for (const match of value.matchAll(pattern)) {
      const index = match.index ?? 0;
      parts.push(value.slice(last, index));
      if (match[1] !== undefined) {
        const item = kept[Number(match[1])];
        if (item === undefined) parts.push("");
        else if (inCode) parts.push(item.kind === "footnote" ? "" : item.kind === "mathBlock" ? `$$${item.latex}$$` : `$${item.latex}$`);
        else parts.push(elementFor(item));
      } else if (inCode) {
        parts.push(match[0]);
      } else {
        const mark = document.createElement("mark");
        mark.setAttribute("data-color", "yellow");
        mark.textContent = match[2] ?? "";
        parts.push(mark);
      }
      last = index + match[0].length;
    }
    parts.push(value.slice(last));
    text.replaceWith(...parts.filter((part) => part !== ""));
  }
}

/** 문단 하나에 수식 블록만 있으면 문단을 수식 블록으로 바꾼다. */
function liftMathBlocks(root: DocumentFragment): void {
  for (const block of Array.from(root.querySelectorAll("div[data-math]"))) {
    const paragraph = block.parentElement;
    if (paragraph?.tagName === "P" && paragraph.childNodes.length === 1) paragraph.replaceWith(block);
  }
}

/** # 하나가 가장 큰 제목(제목 1 = h2)이다. 노트 제목(h1)은 본문에 없다. */
function shiftHeadings(root: DocumentFragment): void {
  for (const heading of Array.from(root.querySelectorAll("h1, h2, h3, h4, h5, h6"))) {
    const next = document.createElement(`h${Math.min(Number(heading.tagName.slice(1)) + 1, 4)}`);
    next.append(...Array.from(heading.childNodes));
    heading.replaceWith(next);
  }
}

function markCodeLanguages(root: DocumentFragment): void {
  for (const code of Array.from(root.querySelectorAll("pre > code:not([data-lang])"))) {
    const language = /language-(\S+)/.exec(code.className)?.[1];
    code.removeAttribute("class");
    // 마크다운 코드블록은 끝에 줄바꿈이 붙는다
    if (code.textContent?.endsWith("\n")) code.textContent = code.textContent.slice(0, -1);
    // 언어 없는 펜스는 감지하고, 못 하면 일반 텍스트
    code.setAttribute("data-lang", resolveCodeLanguage(language ?? detectCodeLanguage(code.textContent ?? "")));
  }
}

/** ```mermaid·```wavedrom 코드블록은 다이어그램이다. 바로 다음 문단은 그대로 둔다(캡션인지 알 수 없다) */
function liftDiagrams(root: DocumentFragment): void {
  for (const code of Array.from(root.querySelectorAll("pre > code.language-mermaid, pre > code.language-wavedrom"))) {
    const pre = code.parentElement;
    if (pre === null) continue;
    const text = (code.textContent ?? "").replace(/\n$/, "");
    // 그리는 엔진은 코드가 정한다(```wavedrom 안의 Mermaid 코드는 Mermaid 로 그린다)
    const engine = diagramEngineOf(text);
    const figure = document.createElement("figure");
    figure.setAttribute("data-diagram", engine);
    const source = document.createElement("code");
    source.setAttribute("data-lang", engine);
    source.textContent = text;
    const holder = document.createElement("pre");
    holder.appendChild(source);
    figure.appendChild(holder);
    pre.replaceWith(figure);
  }
}

function firstTextOf(element: Element): Text | null {
  return document.createTreeWalker(element, NodeFilter.SHOW_TEXT).nextNode() as Text | null;
}

/** - [ ] / - [x] 로 시작하는 목록은 체크박스 목록이다. */
function markTaskLists(root: DocumentFragment): void {
  for (const list of Array.from(root.querySelectorAll("ul"))) {
    const items = Array.from(list.children).filter((child) => child.tagName === "LI");
    if (items.length === 0 || !items.every((item) => /^\[[ xX]\]\s/.test(firstTextOf(item)?.data ?? ""))) continue;
    list.setAttribute("data-type", "taskList");
    for (const item of items) {
      const text = firstTextOf(item);
      if (text === null) continue;
      item.setAttribute("data-type", "taskItem");
      item.setAttribute("data-checked", /^\[[xX]\]/.test(text.data) ? "true" : "false");
      text.data = text.data.replace(/^\[[ xX]\]\s/, "");
    }
  }
}

/** > [!NOTE] 로 시작하는 인용은 콜아웃이다(GitHub 경고 문법). */
function markCallouts(root: DocumentFragment): void {
  for (const quote of Array.from(root.querySelectorAll("blockquote"))) {
    const first = quote.firstElementChild;
    if (first === null || first.tagName !== "P") continue;
    const match = /^\[!(\w+)\][ \t]*\n?/.exec(first.textContent ?? "");
    const kind = match === null ? undefined : CALLOUT_KINDS[(match[1] ?? "").toUpperCase()];
    if (match === null || kind === undefined) continue;
    const text = first.firstChild;
    if (text instanceof Text) {
      text.data = text.data.slice(match[0].length);
      // 표시 줄 끝의 줄바꿈은 표시와 함께 지운다
      if (text.data.trim() === "" && text.nextSibling?.nodeName === "BR") text.nextSibling.remove();
    }
    if (first.textContent?.trim() === "" && first.children.length === 0) first.remove();
    const callout = document.createElement("div");
    callout.setAttribute("data-callout", kind);
    callout.append(...Array.from(quote.childNodes));
    if (callout.children.length === 0) callout.appendChild(document.createElement("p"));
    quote.replaceWith(callout);
  }
}

/** 마크다운의 문단 나눔(빈 줄)을 빈 문단으로 옮긴다. 노트의 글 줄은 간격 없이 붙기 때문이다. 목록 항목 안 문단은 줄바꿈으로 남긴다 */
function separateParagraphs(root: DocumentFragment): void {
  for (const paragraph of Array.from(root.querySelectorAll("p"))) {
    if (paragraph.closest("li") !== null) continue;
    if (paragraph.nextElementSibling instanceof HTMLParagraphElement) paragraph.after(document.createElement("p"));
  }
}

export function markdownToEditorHtml(source: string): string {
  const kept: Protected[] = [];
  const template = document.createElement("template");
  const titles: string[] = [];
  template.innerHTML = markdown.render(protect(markDetailsLines(source.replace(/\r\n/g, "\n"), titles), kept));
  const root = template.content;
  liftDetails(root, titles);
  restoreInline(root, kept);
  liftMathBlocks(root);
  shiftHeadings(root);
  liftDiagrams(root);
  markCodeLanguages(root);
  markTaskLists(root);
  markCallouts(root);
  separateParagraphs(root);
  const holder = document.createElement("div");
  holder.appendChild(root);
  return holder.innerHTML;
}
