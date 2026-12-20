import {
  attributeValueOf,
  childNodesOf,
  findArticle,
  isElement,
  isTextNode,
  parseDocumentFragment,
  serializeFragment,
  type ParsedElement,
  type ParsedNode,
} from "@shared/schema/index.js";
import { createTextNode, replaceChildren } from "@shared/schema/parse.js";
import { ToolError } from "./protocol.js";

/**
 * 저장 파일(정규 HTML)을 AI 가 다루는 조각으로 나누고 되붙인다.
 * 파일은 "머리(헤더·article 여는 태그·h1 제목)" + "본문" + "꼬리(</article>)" 다. AI 는 본문만 읽고 쓴다.
 */

export interface NoteParts {
  readonly head: string;
  readonly body: string;
  readonly tail: string;
}

export function splitNote(html: string): NoteParts {
  const titleEnd = html.indexOf("</h1>");
  const articleEnd = html.lastIndexOf("</article>");
  if (titleEnd < 0 || articleEnd < titleEnd) throw new ToolError("Can't read the note file format (no article or h1).");
  const bodyStart = titleEnd + "</h1>".length;
  return { head: html.slice(0, bodyStart), body: html.slice(bodyStart, articleEnd).replace(/^\n/, "").replace(/\s+$/, ""), tail: html.slice(articleEnd) };
}

export function joinNote(parts: NoteParts, body: string): string {
  return `${parts.head}\n${body}\n${parts.tail}`;
}

export interface OutlineItem {
  /** 1 부터. 0 은 첫 제목 앞의 글 */
  readonly index: number;
  /** h2~h4. 첫 제목 앞의 글은 2 */
  readonly level: number;
  readonly text: string;
  /** 제목 ID. 링크가 걸린 적이 없으면 null */
  readonly id: string | null;
  /** 이 절(아래 단계 절 포함)의 글자 수 */
  readonly chars: number;
}

interface Section extends OutlineItem {
  readonly start: number;
  readonly end: number;
}

const HEADING_LINE = /^(\s*)<h([2-4])(\s[^>]*)?>(.*)<\/h\2>\s*$/;
const HEADING_ID_ATTRIBUTE = /\sdata-id="(h_[0-9a-f]{12})"/;

function plainText(html: string): string {
  return html
    .replace(/<[^>]*>/g, "")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, "&")
    .trim();
}

const PRE_OPEN = /<pre[\s>]/g;

/** 줄 끝에서 pre 안에 있는지. 코드 글의 < 는 &lt; 로 저장되므로 "<pre" 는 태그뿐이다 */
function endsInsidePre(line: string, insideBefore: boolean): boolean {
  const lastOpen = Math.max(-1, ...[...line.matchAll(PRE_OPEN)].map((match) => match.index ?? -1));
  const lastClose = line.lastIndexOf("</pre>");
  if (lastOpen === lastClose) return insideBefore;
  return lastOpen > lastClose;
}

/**
 * 저장 본문을 AI 보기 형식으로 바꾼다: 줄 앞 들여쓰기(pre 안은 그대로)·img 의 src·글의 &gt; 를 뺀다.
 * 줄 수는 그대로다. 저장할 때 정규화가 셋을 되살리므로 이 형식으로 고쳐 저장해도 잃는 것이 없다.
 */
export function readableBody(body: string): string {
  let insidePre = false;
  return body
    .split("\n")
    .map((line) => {
      const shown = insidePre ? line : line.replace(/^\s+/, "");
      insidePre = endsInsidePre(line, insidePre);
      return shown.replace(/(<img\b[^>]*?\ssrc=")[^"]*"/g, '$1"').replace(/&gt;/g, ">");
    })
    .join("\n");
}

/** 본문의 절. 저장 본문은 블록마다 한 줄이고 맨 위 블록은 들여쓰기가 같다. 맨 위의 h2~h4 줄이 절을 나눈다. lines 는 보기 형식이다 */
function sectionsOf(body: string): { readonly lines: readonly string[]; readonly sections: readonly Section[] } {
  const stored = body.split("\n");
  const lines = readableBody(body).split("\n");
  const indent = /^\s*/.exec(stored.find((line) => line.trim() !== "") ?? "")?.[0] ?? "";
  const headings = stored.flatMap((line, at) => {
    const match = HEADING_LINE.exec(line);
    return match !== null && match[1] === indent
      ? [{ at, level: Number(match[2]), id: HEADING_ID_ATTRIBUTE.exec(match[3] ?? "")?.[1] ?? null, text: plainText(match[4] ?? "") }]
      : [];
  });
  const size = (start: number, end: number): number => lines.slice(start, end).join("\n").length;
  const sections: Section[] = [];
  const firstAt = headings[0]?.at ?? lines.length;
  if (lines.slice(0, firstAt).some((line) => line.trim() !== "")) sections.push({ index: 0, level: 2, text: "(before the first heading)", id: null, chars: size(0, firstAt), start: 0, end: firstAt });
  headings.forEach((heading, order) => {
    const next = headings.slice(order + 1).find((other) => other.level <= heading.level);
    const end = next?.at ?? lines.length;
    sections.push({ index: order + 1, level: heading.level, text: heading.text, id: heading.id, chars: size(heading.at, end), start: heading.at, end });
  });
  return { lines, sections };
}

/** 제목 목록. 제목이 없으면 빈 목록 */
export function outlineOf(body: string): OutlineItem[] {
  const { sections } = sectionsOf(body);
  if (!sections.some((section) => section.index > 0)) return [];
  return sections.map(({ index, level, text, id, chars }) => ({ index, level, text, id, chars }));
}

/** 제목(글, outline 번호, 제목 ID)의 절. 보기 형식이라 edit_note 의 old_text 로 그대로 쓸 수 있다 */
/** 제목 글이 스스로 단 번호("5. 버퍼", "5) 버퍼", "5 버퍼"). "5.1" 은 5 가 아니다. 없으면 null */
export function writtenNumberOf(headingText: string): number | null {
  const match = /^(\d+)(?:[.)](?!\d)|\s)/.exec(headingText.trim());
  return match === null ? null : Number(match[1]);
}

/** 맨 숫자 key 가 outline 번호로는 한 제목, 제목 글의 번호로는 다른 제목을 가리키면 그 사정을 알리는 글. 아니면 null */
export function ambiguousNumberOf(headings: readonly { readonly number: number | null; readonly text: string }[], key: string): string | null {
  if (!/^\d+$/.test(key)) return null;
  const wanted = Number(key);
  const byOutline = headings.find((item) => item.number === wanted);
  if (byOutline === undefined || writtenNumberOf(byOutline.text) === wanted) return null;
  const byText = headings.filter((item) => item !== byOutline && item.number !== null && writtenNumberOf(item.text) === wanted);
  if (byText.length === 0) return null;
  return `"${key}" is ambiguous: outline number ${key} is "${byOutline.text}", but ${byText.map((item) => `"${item.text}" (outline number ${item.number})`).join(", ")} has ${key} in its text. Pass the heading text or its outline number.`;
}

export function sectionOf(body: string, heading: string): string {
  const { lines, sections } = sectionsOf(body);
  const wanted = heading.trim();
  const ambiguous = ambiguousNumberOf(sections.map((section) => ({ number: section.index, text: section.text })), wanted);
  if (ambiguous !== null) throw new ToolError(ambiguous);
  const byNumber = /^\d+$/.test(wanted) ? sections.filter((section) => section.index === Number(wanted)) : [];
  const byId = sections.filter((section) => section.id !== null && section.id === wanted);
  const exact = sections.filter((section) => section.index > 0 && section.text === wanted);
  const loose = sections.filter((section) => section.index > 0 && section.text.toLowerCase().includes(wanted.toLowerCase()));
  const found = [byNumber, byId, exact, loose].find((list) => list.length > 0) ?? [];
  if (found.length === 0) throw new ToolError(`No heading matches "${heading}". Get the headings with outline.`);
  if (found.length > 1) throw new ToolError(`${found.length} headings match "${heading}": ${found.map((section) => `${section.index}. ${section.text}`).join(", ")}. Pass the number from outline.`);
  const section = found[0] as Section;
  return lines.slice(section.start, section.end).join("\n");
}

export function textOf(node: ParsedNode): string {
  return childNodesOf(node)
    .map((child) => (isTextNode(child) ? child.value : isElement(child) ? textOf(child) : ""))
    .join("");
}

function childElements(node: ParsedNode): readonly ParsedElement[] {
  return childNodesOf(node).filter(isElement);
}

function walk(node: ParsedNode, visit: (element: ParsedElement) => boolean): void {
  for (const element of childElements(node)) if (visit(element)) walk(element, visit);
}

function articleOf(html: string): ParsedElement {
  const article = findArticle(parseDocumentFragment(html));
  if (article === null) throw new ToolError("Can't read the note file format (no article).");
  return article;
}

export interface DiagramPart {
  readonly id: string | null;
  /** 노트 안 순서(1부터) */
  readonly order: number;
  readonly code: string;
  readonly caption: string;
}

function diagramOf(figure: ParsedElement, order: number): DiagramPart {
  const pre = childElements(figure).find((child) => child.tagName === "pre");
  const caption = childElements(figure).find((child) => child.tagName === "figcaption");
  return { id: attributeValueOf(figure, "data-id") ?? null, order, code: pre === undefined ? "" : textOf(pre), caption: caption === undefined ? "" : textOf(caption).trim() };
}

const isDiagram = (element: ParsedElement): boolean => element.tagName === "figure" && attributeValueOf(element, "data-diagram") !== undefined;

export function diagramsOf(html: string): readonly DiagramPart[] {
  const found: DiagramPart[] = [];
  walk(articleOf(html), (element) => {
    if (!isDiagram(element)) return true;
    found.push(diagramOf(element, found.length + 1));
    return false;
  });
  return found;
}

export interface ImagePart {
  readonly id: string;
  readonly caption: string;
  readonly width: number | null;
  readonly height: number | null;
}

export function imagesOf(html: string): readonly ImagePart[] {
  const found: ImagePart[] = [];
  walk(articleOf(html), (element) => {
    const id = element.tagName === "figure" ? attributeValueOf(element, "data-img") : undefined;
    if (id === undefined) return true;
    const image = childElements(element).find((child) => child.tagName === "img");
    const caption = childElements(element).find((child) => child.tagName === "figcaption");
    const size = (name: string): number | null => {
      const value = image === undefined ? undefined : attributeValueOf(image, name);
      return value === undefined ? null : Number(value);
    };
    found.push({ id, caption: caption === undefined ? "" : textOf(caption).trim(), width: size("width"), height: size("height") });
    return false;
  });
  return found;
}

/** 그 ID 의 다이어그램 코드를 바꾼 파일 전체. 없으면 null */
export function withDiagramCode(html: string, diagramId: string, code: string): string | null {
  const fragment = parseDocumentFragment(html);
  const article = findArticle(fragment);
  if (article === null) return null;
  let changed = false;
  walk(article, (element) => {
    if (!isDiagram(element)) return true;
    if (attributeValueOf(element, "data-id") !== diagramId) return false;
    const target = childElements(element).find((child) => child.tagName === "pre");
    const codeElement = target === undefined ? undefined : childElements(target).find((child) => child.tagName === "code");
    if (codeElement !== undefined) {
      replaceChildren(codeElement, [createTextNode(code, codeElement)]);
      changed = true;
    }
    return false;
  });
  return changed ? serializeFragment(fragment) : null;
}
