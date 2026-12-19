import type { ChainedCommands, Editor } from "@tiptap/core";
import type { LucideIcon } from "lucide-react";
import { Code2, Image, Info, Link2, ListCollapse, Minus, Quote, SeparatorHorizontal, Shapes, Sigma, Superscript, Table, Workflow } from "lucide-react";
import { activeLocale } from "@shared/i18n/index.js";
import { hangulToKeys } from "@shared/i18n/hangul-keyboard.js";
import { editorText } from "./messages/index.js";
import { pageBreakEnabled } from "./page-break.js";

/**
 * 넣을 수 있는 블록 목록. `/` 메뉴와 툴바 `+ 삽입` 이 이 목록 하나를 보인다.
 * 블록을 새로 만들면 여기에 한 줄 더한다. 자주 쓰는 것부터 둔다 — 이미지는 거의 Ctrl+V 로 넣으므로 맨 뒤다.
 */
export interface BlockCatalogItem {
  readonly id: string;
  readonly name: string;
  readonly description: string;
  /** 거를 때 이름 말고도 맞춰 볼 낱말. 영어 이름과 마크다운 문법을 넣는다. */
  readonly keywords: readonly string[];
  /** 메뉴 없이 넣는 방법. 오른쪽에 작게 보인다. */
  readonly hint?: string;
  readonly icon: LucideIcon;
  /** 넣기 전에 고르는 창을 연다(다이어그램 종류·이미지 파일). 넣을 자리는 고른 뒤 그 기능이 정한다 */
  readonly picker?: true;
  /** 이 노트에서 넣을 수 있는지. 없으면 늘 넣을 수 있다 */
  readonly available?: (editor: Editor) => boolean;
  readonly insert: (chain: ChainedCommands) => void;
}

/** 이 노트에서 넣을 수 있는 블록 목록. `/` 메뉴와 `+ 삽입` 이 보인다 */
export function insertableBlocks(editor: Editor): readonly BlockCatalogItem[] {
  return blockCatalog().filter((item) => item.available?.(editor) ?? true);
}

/** 메시지의 검색어 목록("a, b, c")을 낱말로 나눈다 */
function keywordList(keywords: string): readonly string[] {
  return keywords.split(",").map((keyword) => keyword.trim());
}

/** 지금 화면 언어의 블록 목록 */
export function blockCatalog(): readonly BlockCatalogItem[] {
  const text = editorText();
  return [
    {
      id: "code",
      name: text.codeBlock,
      description: text.codeBlockDescription,
      keywords: keywordList(text.codeBlockKeywords),
      hint: "```",
      icon: Code2,
      insert: (chain) => chain.setCodeBlock().run(),
    },
    {
      id: "callout",
      name: text.callout,
      description: text.calloutDescription,
      keywords: keywordList(text.calloutKeywords),
      icon: Info,
      insert: (chain) => chain.setCallout().run(),
    },
    {
      id: "details",
      name: text.details,
      description: text.detailsDescription,
      keywords: keywordList(text.detailsKeywords),
      icon: ListCollapse,
      insert: (chain) => chain.wrapInDetails().run(),
    },
    {
      id: "table",
      name: text.table,
      description: text.tableDescription,
      keywords: keywordList(text.tableKeywords),
      icon: Table,
      insert: (chain) => chain.insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run(),
    },
    {
      id: "diagram",
      name: text.diagram,
      description: text.diagramDescription,
      keywords: keywordList(text.diagramKeywords),
      icon: Workflow,
      picker: true,
      insert: (chain) => chain.pickDiagramKind().run(),
    },
    {
      id: "note-link",
      name: text.noteLink,
      description: text.noteLinkDescription,
      keywords: keywordList(text.noteLinkKeywords),
      hint: "[[",
      icon: Link2,
      insert: (chain) => chain.insertContent("[[").run(),
    },
    {
      id: "footnote",
      name: text.footnote,
      description: text.footnoteDescription,
      keywords: keywordList(text.footnoteKeywords),
      hint: "Ctrl+Alt+F",
      icon: Superscript,
      insert: (chain) => chain.insertFootnote().run(),
    },
    {
      id: "math",
      name: text.blockEquation,
      description: text.blockEquationDescription,
      keywords: keywordList(text.blockEquationKeywords),
      hint: "$$",
      icon: Sigma,
      insert: (chain) => chain.insertMathBlock().run(),
    },
    {
      id: "quote",
      name: text.quote,
      description: text.quoteDescription,
      keywords: keywordList(text.quoteKeywords),
      hint: ">",
      icon: Quote,
      insert: (chain) => chain.setBlockquote().run(),
    },
    {
      id: "divider",
      name: text.divider,
      description: text.dividerDescription,
      keywords: keywordList(text.dividerKeywords),
      hint: "---",
      icon: Minus,
      insert: (chain) => chain.setHorizontalRule().run(),
    },
    {
      id: "pageBreak",
      name: text.pageBreak,
      description: text.pageBreakDescription,
      keywords: keywordList(text.pageBreakKeywords),
      hint: "Ctrl+Enter",
      icon: SeparatorHorizontal,
      available: pageBreakEnabled,
      insert: (chain) => chain.insertPageBreak().run(),
    },
    {
      id: "canvas",
      name: text.canvas,
      description: text.canvasDescription,
      keywords: keywordList(text.canvasKeywords),
      icon: Shapes,
      picker: true,
      insert: (chain) => chain.insertCanvas().run(),
    },
    {
      id: "image",
      name: text.image,
      description: text.imageDescription,
      keywords: keywordList(text.imageKeywords),
      hint: "Ctrl+V",
      icon: Image,
      picker: true,
      insert: (chain) => chain.pickImage().run(),
    },
  ];
}

/** 이름·설명·낱말 중 하나라도 검색어를 품으면 남긴다. 대소문자와 앞뒤 공백은 무시한다. */
export function filterCatalog(items: readonly BlockCatalogItem[], query: string): readonly BlockCatalogItem[] {
  const needle = query.trim().toLowerCase();
  if (needle === "") return items;
  const matching = (read: (text: string) => string): readonly BlockCatalogItem[] =>
    items.filter((item) => [item.name, item.description, ...item.keywords].some((text) => read(text).toLowerCase().includes(needle)));
  const found = matching((text) => text);
  // 한국어 화면에서 영문으로 맞는 것이 없으면 한영 전환을 잊고 친 글쇠로 보고 한글을 찾는다
  if (found.length > 0 || activeLocale() !== "ko" || !/^[a-z ]+$/.test(needle)) return found;
  return matching(hangulToKeys);
}
