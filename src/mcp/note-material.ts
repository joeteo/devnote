import { diagramEngineOf, type DiagramEngine } from "@shared/diagram/diagram-engine.js";
import {
  attributeValueOf,
  childNodesOf,
  findArticle,
  isElement,
  isTextNode,
  parseDocumentFragment,
  type ParsedElement,
  type ParsedNode,
} from "@shared/schema/index.js";

/**
 * 재가공 재료(설계서 11.2절). AI 가 노트를 PPT·Word 같은 다른 문서로 만들 때 HTML 대신 의미 단위로 준다.
 * 이미지는 실제 파일 절대 경로를 붙여, AI 가 그 파일을 바로 넣을 수 있게 한다.
 */

export type MaterialBlock =
  | { readonly type: "heading"; readonly level: number; readonly text: string }
  | { readonly type: "paragraph"; readonly text: string }
  | { readonly type: "list"; readonly ordered: boolean; readonly items: readonly { readonly depth: number; readonly text: string; readonly checked?: boolean }[] }
  | { readonly type: "quote"; readonly text: string }
  | { readonly type: "code"; readonly language: string; readonly code: string }
  | { readonly type: "table"; readonly header: boolean; readonly rows: readonly (readonly string[])[] }
  | { readonly type: "image"; readonly id: string; readonly caption: string; readonly path: string | null; readonly width: number | null; readonly height: number | null }
  | { readonly type: "diagram"; readonly id: string | null; readonly caption: string; readonly engine: DiagramEngine; readonly code: string }
  | { readonly type: "callout"; readonly kind: string; readonly text: string }
  | { readonly type: "details"; readonly summary: string; readonly text: string }
  | { readonly type: "math"; readonly latex: string }
  | { readonly type: "footnotes"; readonly items: readonly string[] }
  | { readonly type: "divider" };

export interface NoteMaterial {
  readonly outline: readonly { readonly level: number; readonly text: string }[];
  readonly blocks: readonly MaterialBlock[];
}

const elementsOf = (node: ParsedNode): readonly ParsedElement[] => childNodesOf(node).filter(isElement);

/** 보이는 글자. 수식은 $…$, 각주 참조는 [n], 줄바꿈은 \n */
export function plainText(node: ParsedNode): string {
  return textOfNodes(childNodesOf(node));
}

function textOfNodes(nodes: readonly ParsedNode[]): string {
  return nodes
    .map((child) => {
      if (isTextNode(child)) return child.value;
      if (!isElement(child)) return "";
      if (child.tagName === "br") return "\n";
      if (child.tagName === "span" && attributeValueOf(child, "data-math") !== undefined) return `$${attributeValueOf(child, "data-math") ?? ""}$`;
      if (child.tagName === "sup" && attributeValueOf(child, "data-fn") !== undefined) return `[${plainText(child)}]`;
      return plainText(child);
    })
    .join("");
}

const collapse = (text: string): string => text.replace(/[ \t]+/g, " ").replace(/ *\n */g, "\n").trim();

function listItems(list: ParsedElement, depth: number, into: { depth: number; text: string; checked?: boolean }[]): void {
  for (const item of elementsOf(list).filter((element) => element.tagName === "li")) {
    const inline = childNodesOf(item).filter((child) => !(isElement(child) && (child.tagName === "ul" || child.tagName === "ol")));
    const text = collapse(textOfNodes(inline));
    const checked = attributeValueOf(item, "data-checked");
    into.push({ depth, text, ...(checked === undefined ? {} : { checked: checked === "true" }) });
    for (const nested of elementsOf(item).filter((element) => element.tagName === "ul" || element.tagName === "ol")) listItems(nested, depth + 1, into);
  }
}

function imageBlock(figure: ParsedElement, imagePath: (imageId: string) => string | null): MaterialBlock {
  const id = attributeValueOf(figure, "data-img") ?? "";
  const image = elementsOf(figure).find((child) => child.tagName === "img");
  const caption = elementsOf(figure).find((child) => child.tagName === "figcaption");
  const size = (name: string): number | null => {
    const value = image === undefined ? undefined : attributeValueOf(image, name);
    return value === undefined ? null : Number(value);
  };
  return { type: "image", id, caption: caption === undefined ? "" : collapse(plainText(caption)), path: imagePath(id), width: size("width"), height: size("height") };
}

export function noteMaterial(html: string, imagePath: (imageId: string) => string | null): NoteMaterial {
  const article = findArticle(parseDocumentFragment(html));
  const blocks: MaterialBlock[] = [];
  const outline: { level: number; text: string }[] = [];
  if (article === null) return { outline, blocks };

  for (const element of elementsOf(article)) {
    const tag = element.tagName;
    if (tag === "h1") continue;
    if (tag === "h2" || tag === "h3" || tag === "h4") {
      const level = Number(tag.slice(1)) - 1;
      const text = collapse(plainText(element));
      outline.push({ level, text });
      blocks.push({ type: "heading", level, text });
    } else if (tag === "p") {
      const text = collapse(plainText(element));
      if (text !== "") blocks.push({ type: "paragraph", text });
    } else if (tag === "ul" || tag === "ol") {
      const items: { depth: number; text: string; checked?: boolean }[] = [];
      listItems(element, 0, items);
      blocks.push({ type: "list", ordered: tag === "ol", items });
    } else if (tag === "blockquote") {
      blocks.push({ type: "quote", text: collapse(plainText(element)) });
    } else if (tag === "pre") {
      const code = elementsOf(element).find((child) => child.tagName === "code");
      blocks.push({ type: "code", language: code === undefined ? "" : (attributeValueOf(code, "data-lang") ?? ""), code: code === undefined ? "" : plainText(code) });
    } else if (tag === "table") {
      const rows: string[][] = [];
      let header = false;
      for (const section of elementsOf(element)) {
        if (section.tagName === "thead") header = true;
        for (const row of elementsOf(section)) rows.push(elementsOf(row).map((cell) => collapse(plainText(cell))));
      }
      blocks.push({ type: "table", header, rows });
    } else if (tag === "figure" && attributeValueOf(element, "data-diagram") !== undefined) {
      const pre = elementsOf(element).find((child) => child.tagName === "pre");
      const caption = elementsOf(element).find((child) => child.tagName === "figcaption");
      const code = pre === undefined ? "" : plainText(pre);
      blocks.push({ type: "diagram", id: attributeValueOf(element, "data-id") ?? null, caption: caption === undefined ? "" : collapse(plainText(caption)), engine: diagramEngineOf(code), code });
    } else if (tag === "figure") {
      blocks.push(imageBlock(element, imagePath));
    } else if (tag === "div" && attributeValueOf(element, "data-figgroup") !== undefined) {
      for (const figure of elementsOf(element)) blocks.push(imageBlock(figure, imagePath));
    } else if (tag === "div" && attributeValueOf(element, "data-callout") !== undefined) {
      blocks.push({ type: "callout", kind: attributeValueOf(element, "data-callout") ?? "info", text: collapse(plainText(element)) });
    } else if (tag === "details") {
      const summary = elementsOf(element).find((child) => child.tagName === "summary");
      const content = elementsOf(element).filter((child) => child !== summary);
      blocks.push({ type: "details", summary: summary === undefined ? "" : collapse(plainText(summary)), text: collapse(content.map(plainText).join("\n")) });
    } else if (tag === "div" && attributeValueOf(element, "data-math") !== undefined) {
      blocks.push({ type: "math", latex: attributeValueOf(element, "data-math") ?? "" });
    } else if (tag === "section") {
      const list = elementsOf(element).find((child) => child.tagName === "ol");
      blocks.push({ type: "footnotes", items: list === undefined ? [] : elementsOf(list).map((item) => collapse(plainText(item))) });
    } else if (tag === "hr") {
      blocks.push({ type: "divider" });
    }
  }
  return { outline, blocks };
}
