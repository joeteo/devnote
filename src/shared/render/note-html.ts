import { diagramEngineOf } from "../diagram/diagram-engine.js";
import {
  attributeValueOf,
  childNodesOf,
  findArticle,
  isElement,
  isTextNode,
  parseDocumentFragment,
  type ParsedElement,
  type ParsedNode,
  CALLOUT_KINDS,
} from "../schema/index.js";
import { parseNoteLinkTarget } from "../vault-model/index.js";
import { codeLanguageName } from "./code-languages.js";
import { COPY_ICON, DETAILS_TOGGLE_ICON, calloutIconSvg, calloutName, iconSvg, type CalloutKind } from "./icons.js";
import { renderText } from "./messages/index.js";
import { mathToHtml } from "./math.js";
import { figureRatio } from "./figure-ratio.js";
import { columnPercents, parseColumnWidths } from "./table-columns.js";
import { visibleText } from "./visible-text.js";

/**
 * 저장 형식(설계서 4절) → 보여 줄 HTML. 편집기 화면과 같은 구조·클래스로 그려 note-content.css 를 함께 쓴다.
 * 내보내기(단일 HTML·PDF)가 쓰고, 앱 없이 도는 MCP 도 같은 변환을 쓴다.
 */

export interface RenderServices {
  /** 한 파일에 여러 노트를 묶을 때 안쪽 id(제목·각주)가 겹치지 않게 붙이는 앞머리 */
  readonly idPrefix: string;
  /** 줄마다 색 입힌 HTML. 문법을 불러오지 않은 언어면 null(색 없이 둔다) */
  readonly highlight: (code: string, language: string) => string | null;
  /** 이미지 주소. 찾지 못하면 null */
  readonly imageSource: (imageId: string) => string | null;
  /** 다이어그램 코드를 그린 SVG. 없으면 null(코드블록으로 보인다) */
  readonly diagramSvg: (source: string) => string | null;
  /** 노트 링크의 갈 곳. 같은 파일에 든 노트면 "#…"(제목 링크는 그 제목 자리, headingAnchorId), 아니면 null(글자로만 남긴다) */
  readonly noteHref: (noteId: string, headingId: string | null) => string | null;
  /** 그 노트에 그 제목이 있는가. 같은 파일에 들지 않아 모르면 null */
  readonly headingExists: (noteId: string, headingId: string) => boolean | null;
  /** 가리키는 노트가 Vault 에 있는가. 없으면 깨진 링크다 */
  readonly noteExists: (noteId: string) => boolean;
  /** 파일 링크(data-file)의 갈 곳. 절대 file:// 주소 */
  readonly fileHref: (dataFile: string) => string;
  /** 접기 글을 펼쳐 그린다. 종이에서는 펼칠 수 없어 인쇄(PDF)가 켠다 */
  readonly openDetails?: boolean;
}

export interface RenderedHeading {
  readonly level: 2 | 3 | 4;
  readonly text: string;
  readonly id: string;
}

export interface RenderedNote {
  readonly title: string;
  /** .note-body 안에 들어갈 HTML(본문 + 각주 목록) */
  readonly bodyHtml: string;
  readonly headings: readonly RenderedHeading[];
  /** 가리키는 노트가 없는 링크 수 */
  readonly brokenLinks: number;
  /** 찾지 못한 이미지 ID */
  readonly missingImages: readonly string[];
  /** 코드 글꼴로 보이는 글자(코드블록·인라인 코드). 글꼴 서브셋에 쓴다 */
  readonly codeText: string;
  /** 수식이 그린 글자. 수식 글꼴 서브셋에 쓴다. 수식이 없으면 빈 글자 */
  readonly mathText: string;
}

/** 제목 링크가 가는 제목의 앵커. 묶음에서도 겹치지 않게 노트 ID 를 붙인다 */
export function headingAnchorId(noteId: string, headingId: string): string {
  return `${noteId}-${headingId}`;
}

export function escapeHtml(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

export function escapeAttribute(value: string): string {
  return escapeHtml(value).replace(/"/g, "&quot;");
}

function attributes(pairs: readonly (readonly [string, string | null | undefined])[]): string {
  return pairs
    .filter((pair): pair is readonly [string, string] => pair[1] !== null && pair[1] !== undefined)
    .map(([name, value]) => (value === "" ? ` ${name}` : ` ${name}="${escapeAttribute(value)}"`))
    .join("");
}

/** 이미지·다이어그램 표시 폭(--figure-width)과 묶음 안 폭 비중(--figure-ratio) */
function figureSize(figure: ParsedElement, ratio: string | null = null): string {
  const width = attributeValueOf(figure, "data-width");
  const style = [...(width === undefined ? [] : [`--figure-width: ${width}%`]), ...(ratio === null ? [] : [`--figure-ratio: ${ratio}`])];
  return `${width === undefined ? "" : ` data-width="${escapeAttribute(width)}"`}${style.length === 0 ? "" : ` style="${escapeAttribute(style.join("; "))}"`}`;
}

function textOf(node: ParsedNode): string {
  if (isTextNode(node)) return node.value;
  return childNodesOf(node).map(textOf).join("");
}

/** 번호 목록의 시작 번호. 저장 관문이 양의 정수만 들이므로 그 밖은 1 로 본다 */
/** 줄 번호를 달 수 있게 줄마다 감싼다. 줄바꿈은 줄 안에 두어 복사하면 코드 그대로다 */
function numberedLines(codeHtml: string): string {
  const lines = codeHtml.split("\n");
  return lines.map((line, index) => `<span class="code-line">${line}${index < lines.length - 1 ? "\n" : ""}</span>`).join("");
}

function listStart(list: ParsedElement): number {
  const start = Number(attributeValueOf(list, "start") ?? "1");
  return Number.isInteger(start) && start >= 1 ? start : 1;
}

function isCalloutKind(value: string | undefined): value is CalloutKind {
  return (CALLOUT_KINDS as readonly string[]).includes(value ?? "");
}

const PASS_THROUGH_INLINE = new Set(["strong", "em", "u", "s", "sub"]);

class NoteRenderer {
  readonly headings: RenderedHeading[] = [];
  readonly missingImages: string[] = [];
  brokenLinks = 0;
  codeText = "";
  mathText = "";
  /** 각주 번호 → 내용 HTML */
  private footnotes = new Map<string, string>();

  constructor(
    private readonly services: RenderServices,
    /** 그리는 노트의 ID. 링크가 걸린 제목의 앵커에 쓴다 */
    private readonly noteId: string | null,
  ) {}

  private id(name: string): string {
    return `${this.services.idPrefix}${name}`;
  }

  collectFootnotes(section: ParsedElement): void {
    for (const list of childNodesOf(section).filter(isElement)) {
      for (const item of childNodesOf(list).filter(isElement)) {
        const id = attributeValueOf(item, "id") ?? "";
        this.footnotes.set(id.replace(/^fn-/, ""), this.inline(item));
      }
    }
  }

  blocks(parent: ParsedNode): string {
    return childNodesOf(parent)
      .filter(isElement)
      .map((element) => this.block(element))
      .join("\n");
  }

  block(element: ParsedElement): string {
    const tag = element.tagName;
    switch (tag) {
      case "p":
        return `<p${attributes([["data-align", attributeValueOf(element, "data-align")]])}>${this.inline(element)}</p>`;
      case "h2":
      case "h3":
      case "h4": {
        const headingId = attributeValueOf(element, "data-id");
        const id = headingId === undefined || this.noteId === null ? this.id(`h-${this.headings.length + 1}`) : headingAnchorId(this.noteId, headingId);
        this.headings.push({ level: Number(tag.slice(1)) as 2 | 3 | 4, text: textOf(element).trim(), id });
        return `<${tag}${attributes([["id", id], ["data-align", attributeValueOf(element, "data-align")]])}>${this.inline(element)}</${tag}>`;
      }
      case "hr":
        return `<hr${attributes([["data-color", attributeValueOf(element, "data-color")]])}>`;
      case "blockquote":
        return `<blockquote>${this.blocks(element)}</blockquote>`;
      case "ul":
      case "ol":
        return this.list(element);
      case "pre":
        return this.codeBlock(element);
      case "table":
        return this.table(element);
      case "figure":
        return attributeValueOf(element, "data-diagram") === undefined ? this.figure(element) : this.diagram(element);
      case "div":
        return this.division(element);
      case "details":
        return this.details(element);
      case "section":
        return "";
      default:
        return this.blocks(element);
    }
  }

  private details(element: ParsedElement): string {
    const children = childNodesOf(element).filter(isElement);
    const summary = children.find((child) => child.tagName === "summary");
    const title = summary === undefined ? "" : textOf(summary).trim();
    const body = children.filter((child) => child !== summary).map((child) => this.block(child)).join("\n");
    const open = this.services.openDetails === true ? " open" : "";
    return `<details class="details"${open}><summary class="details-summary"><span class="details-toggle">${iconSvg(DETAILS_TOGGLE_ICON, 16)}</span>${escapeHtml(title)}</summary><div class="details-content">${body}</div></details>`;
  }

  private division(element: ParsedElement): string {
    const callout = attributeValueOf(element, "data-callout");
    if (callout !== undefined) {
      const kind = isCalloutKind(callout) ? callout : "info";
      return `<div class="callout" data-callout="${kind}"><span class="callout-icon" title="${escapeAttribute(calloutName(kind))}">${calloutIconSvg(kind)}</span><div class="callout-content">${this.blocks(element)}</div></div>`;
    }
    const math = attributeValueOf(element, "data-math");
    if (math !== undefined) {
      if (math.trim() === "") return "";
      return `<div class="math-block">${this.math(math, true)}</div>`;
    }
    if (attributeValueOf(element, "data-page-break") !== undefined) return `<div data-page-break></div>`;
    const group = attributeValueOf(element, "data-figgroup");
    if (group !== undefined) {
      const figures = childNodesOf(element).filter(isElement).map((figure) => this.figure(figure, true));
      return `<div data-figgroup="${figures.length}">${figures.join("")}</div>`;
    }
    return this.blocks(element);
  }

  private list(list: ParsedElement): string {
    const items = childNodesOf(list).filter(isElement);
    const task = list.tagName === "ul" && items.some((item) => attributeValueOf(item, "data-checked") !== undefined);
    const rendered = items.map((item) => {
      const content = childNodesOf(item)
        .map((child) => (isElement(child) && (child.tagName === "ul" || child.tagName === "ol") ? this.list(child) : this.inlineNode(child)))
        .join("");
      if (!task) return `<li>${content}</li>`;
      const checked = attributeValueOf(item, "data-checked") === "true";
      return `<li data-checked="${checked}"><label><input type="checkbox" disabled${checked ? " checked" : ""}></label><div>${content}</div></li>`;
    });
    if (task) return `<ul data-type="taskList">${rendered.join("")}</ul>`;
    const start = list.tagName === "ol" ? listStart(list) : 1;
    return `<${list.tagName}${start === 1 ? "" : ` start="${start}"`}>${rendered.join("")}</${list.tagName}>`;
  }

  private codeBlock(pre: ParsedElement): string {
    const code = childNodesOf(pre).find(isElement);
    const language = (code === undefined ? undefined : attributeValueOf(code, "data-lang")) ?? "text";
    const text = code === undefined ? "" : textOf(code);
    this.codeText += text;
    const body = this.services.highlight(text, language) ?? escapeHtml(text);
    const label = renderText();
    const numbered = attributeValueOf(pre, "data-line-numbers") !== undefined;
    const codeHtml = numbered ? numberedLines(body) : body;
    const open = numbered ? `<pre data-line-numbers style="--line-digits: ${String(text.split("\n").length).length}">` : "<pre>";
    return [
      `<div class="code-block" data-lang="${escapeAttribute(language)}">`,
      `<div class="code-block-header"><span class="code-block-language">${escapeHtml(codeLanguageName(language))}</span>`,
      `<button type="button" class="code-block-copy" aria-label="${escapeAttribute(label.copyCode)}">${iconSvg(COPY_ICON, 13)}<span>${escapeHtml(label.copy)}</span></button></div>`,
      `${open}<code>${codeHtml}</code></pre></div>`,
    ].join("");
  }

  private table(table: ParsedElement): string {
    const rows = childNodesOf(table)
      .filter(isElement)
      .flatMap((section) => childNodesOf(section).filter(isElement));
    // 열 너비: 편집기와 같이 표는 본문 폭, 열은 %. 정한 적 없으면 균등
    const widths: (number | null)[] = [];
    const firstRow = rows[0];
    if (firstRow !== undefined) {
      for (const cell of childNodesOf(firstRow).filter(isElement)) {
        const span = Number(attributeValueOf(cell, "colspan") ?? "1");
        const listed = parseColumnWidths(attributeValueOf(cell, "data-width")) ?? [];
        for (let index = 0; index < span; index += 1) widths.push(listed[index] ?? null);
      }
    }
    const percents = columnPercents(widths);
    const columns = widths.map((_, index) => (percents === null ? "<col>" : `<col style="width: ${percents[index]}%">`)).join("");
    const body = rows
      .map((row) => {
        const cells = childNodesOf(row)
          .filter(isElement)
          .map((cell) => {
            const pairs: [string, string | undefined][] = [
              ["colspan", attributeValueOf(cell, "colspan")],
              ["rowspan", attributeValueOf(cell, "rowspan")],
              ["data-align", attributeValueOf(cell, "data-align")],
              ["data-valign", attributeValueOf(cell, "data-valign")],
              ["data-bg", attributeValueOf(cell, "data-bg")],
            ];
            return `<${cell.tagName}${attributes(pairs)}>${this.inline(cell)}</${cell.tagName}>`;
          })
          .join("");
        return `<tr>${cells}</tr>`;
      })
      .join("");
    return `<div class="table-block"><table><colgroup>${columns}</colgroup><tbody>${body}</tbody></table></div>`;
  }

  /** 다이어그램: 그린 SVG 를 편집기와 같은 흰 카드에. 그림이 없으면 코드블록으로 */
  private diagram(figure: ParsedElement): string {
    const children = childNodesOf(figure).filter(isElement);
    const pre = children.find((child) => child.tagName === "pre");
    const caption = children.find((child) => child.tagName === "figcaption");
    const svg = this.services.diagramSvg(pre === undefined ? "" : textOf(pre));
    if (svg === null) return pre === undefined ? "" : this.codeBlock(pre);
    const captionHtml = caption === undefined ? "" : this.inline(caption);
    return `<figure data-diagram="${diagramEngineOf(pre === undefined ? "" : textOf(pre))}"${figureSize(figure)}${captionHtml === "" ? "" : ' class="has-caption"'}><div class="diagram-frame">${svg}</div>${captionHtml === "" ? "" : `<figcaption>${captionHtml}</figcaption>`}</figure>`;
  }

  private figure(figure: ParsedElement, grouped = false): string {
    const imageId = attributeValueOf(figure, "data-img") ?? "";
    const children = childNodesOf(figure).filter(isElement);
    const image = children.find((child) => child.tagName === "img");
    const caption = children.find((child) => child.tagName === "figcaption");
    const source = this.services.imageSource(imageId);
    if (source === null) this.missingImages.push(imageId);
    const size: [string, string | undefined][] = image === undefined ? [] : [["width", attributeValueOf(image, "width")], ["height", attributeValueOf(image, "height")]];
    const captionHtml = caption === undefined ? "" : this.inline(caption);
    const img = `<img${attributes([["src", source ?? ""], ...size, ["alt", textOf(caption ?? figure).trim()]])}>`;
    const ratio = grouped && image !== undefined ? figureRatio(attributeValueOf(image, "width"), attributeValueOf(image, "height")) : null;
    return `<figure data-img="${escapeAttribute(imageId)}"${figureSize(figure, ratio)}${captionHtml === "" ? "" : ' class="has-caption"'}>${img}${captionHtml === "" ? "" : `<figcaption>${captionHtml}</figcaption>`}</figure>`;
  }

  inline(parent: ParsedNode): string {
    return childNodesOf(parent)
      .map((child) => this.inlineNode(child))
      .join("");
  }

  private inlineNode(node: ParsedNode): string {
    if (isTextNode(node)) return escapeHtml(node.value);
    if (!isElement(node)) return "";
    const tag = node.tagName;
    if (PASS_THROUGH_INLINE.has(tag)) return `<${tag}>${this.inline(node)}</${tag}>`;
    switch (tag) {
      case "br":
        return "<br>";
      case "code": {
        const text = textOf(node);
        this.codeText += text;
        return `<code>${escapeHtml(text)}</code>`;
      }
      case "mark":
        return `<mark data-color="${escapeAttribute(attributeValueOf(node, "data-color") ?? "yellow")}">${this.inline(node)}</mark>`;
      case "a":
        return this.link(node);
      case "span": {
        const math = attributeValueOf(node, "data-math");
        if (math !== undefined) {
          if (math.trim() === "") return "";
          return `<span class="math-inline">${this.math(math, false)}</span>`;
        }
        const style = attributeValueOf(node, "style");
        return `<span${attributes([["style", style]])}>${this.inline(node)}</span>`;
      }
      case "sup":
        // data-fn 이 있으면 각주 참조, 없으면 위첨자
        return attributeValueOf(node, "data-fn") === undefined ? `<sup>${this.inline(node)}</sup>` : this.footnoteReference(node);
      default:
        return this.inline(node);
    }
  }

  private math(latex: string, displayMode: boolean): string {
    const html = mathToHtml(latex, displayMode);
    this.mathText += visibleText(html);
    return html;
  }

  private link(anchor: ParsedElement): string {
    const href = attributeValueOf(anchor, "href") ?? "";
    const content = this.inline(anchor);
    const look = attributeValueOf(anchor, "data-button");
    const button = look === undefined ? "" : look === "" ? " data-button" : ` data-button="${escapeAttribute(look)}"`;
    const dataFile = attributeValueOf(anchor, "data-file");
    if (dataFile !== undefined) {
      return `<a class="file-link"${button} href="${escapeAttribute(this.services.fileHref(dataFile))}" title="${escapeAttribute(dataFile)}">${content}</a>`;
    }
    const linked = parseNoteLinkTarget(href);
    if (linked === null) return `<a${button} href="${escapeAttribute(href)}" target="_blank" rel="noopener noreferrer">${content}</a>`;
    const { noteId, headingId } = linked;
    if (!this.services.noteExists(noteId)) {
      this.brokenLinks += 1;
      return `<span class="note-link broken" title="${escapeAttribute(renderText().linkedNoteMissing)}">${content}</span>`;
    }
    // 가리키는 제목이 없으면 노트 자리로 가고 깨진 링크로 센다
    const headingMissing = headingId !== null && this.services.headingExists(noteId, headingId) === false;
    if (headingMissing) this.brokenLinks += 1;
    const target = this.services.noteHref(noteId, headingMissing ? null : headingId);
    const classes = headingMissing ? "note-link broken" : "note-link";
    const title = headingMissing ? ` title="${escapeAttribute(renderText().linkedHeadingMissing)}"` : "";
    return target === null
      ? `<span class="${classes}"${title}>${content}</span>`
      : `<a class="${classes}"${button}${title} href="${escapeAttribute(target)}">${content}</a>`;
  }

  private footnoteReference(reference: ParsedElement): string {
    const number = attributeValueOf(reference, "data-fn") ?? "";
    const content = this.footnotes.get(number) ?? "";
    const preview = textOf(parseDocumentFragment(content)).replace(/\s+/g, " ").trim();
    return `<sup class="footnote-ref" id="${this.id(`fnref-${number}`)}" data-preview="${escapeAttribute(preview)}"><a href="#${this.id(`fn-${number}`)}">${escapeHtml(number)}</a></sup>`;
  }

  footnoteList(): string {
    if (this.footnotes.size === 0) return "";
    const text = renderText();
    const items = [...this.footnotes].map(
      ([number, content]) =>
        `<li id="${this.id(`fn-${number}`)}">${content} <a class="footnote-back" href="#${this.id(`fnref-${number}`)}" aria-label="${escapeAttribute(text.backToText)}">↩</a></li>`,
    );
    return `<section class="footnote-list" aria-label="${escapeAttribute(text.footnotes)}"><ol>${items.join("")}</ol></section>`;
  }
}

/** 노트 파일 하나를 그린다. 형식을 읽을 수 없으면 null. */
export function renderNote(fileHtml: string, services: RenderServices): RenderedNote | null {
  const article = findArticle(parseDocumentFragment(fileHtml));
  if (article === null) return null;
  const renderer = new NoteRenderer(services, attributeValueOf(article, "data-id") ?? null);
  const children = childNodesOf(article).filter(isElement);
  const heading = children.find((child) => child.tagName === "h1");
  const footnotes = children.find((child) => child.tagName === "section");
  if (footnotes !== undefined) renderer.collectFootnotes(footnotes);
  const body = children
    .filter((child) => child !== heading)
    .map((child) => renderer.block(child))
    .join("\n");
  return {
    title: heading === undefined ? "" : textOf(heading).trim(),
    bodyHtml: `<div class="note-content">${body}</div>${renderer.footnoteList()}`,
    headings: renderer.headings,
    brokenLinks: renderer.brokenLinks,
    missingImages: renderer.missingImages,
    codeText: renderer.codeText,
    mathText: renderer.mathText,
  };
}
