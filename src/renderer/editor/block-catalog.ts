import type { ChainedCommands } from "@tiptap/core";
import type { LucideIcon } from "lucide-react";
import { Code2, Image, Info, Link2, Minus, Quote, Sigma, Superscript, Table, Workflow } from "lucide-react";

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
  readonly insert: (chain: ChainedCommands) => void;
}

export const BLOCK_CATALOG: readonly BlockCatalogItem[] = [
  {
    id: "code",
    name: "코드블록",
    description: "언어별 색과 복사 버튼이 붙습니다",
    keywords: ["code", "codeblock", "코드", "pre"],
    hint: "```",
    icon: Code2,
    insert: (chain) => chain.setCodeBlock().run(),
  },
  {
    id: "callout",
    name: "콜아웃",
    description: "정보·요약·팁·중요·주의·경고 상자로 눈에 띄게 합니다",
    keywords: ["callout", "note", "summary", "tip", "important", "warning", "admonition", "정보", "요약", "팁", "중요", "주의", "경고", "알림"],
    icon: Info,
    insert: (chain) => chain.setCallout().run(),
  },
  {
    id: "table",
    name: "표",
    description: "행·열을 늘리고 셀을 합치거나 색을 입힙니다",
    keywords: ["table", "grid", "테이블", "도표"],
    icon: Table,
    insert: (chain) => chain.insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run(),
  },
  {
    id: "diagram",
    name: "다이어그램",
    description: "흐름도·상태·시퀀스·패킷·블록을 그리고 그림 위에서 고칩니다",
    keywords: ["diagram", "mermaid", "flowchart", "state", "sequence", "packet", "block", "흐름도", "순서도", "상태", "상태머신", "시퀀스", "패킷", "블록", "메모리 맵"],
    icon: Workflow,
    picker: true,
    insert: (chain) => chain.pickDiagramKind().run(),
  },
  {
    id: "note-link",
    name: "노트 링크",
    description: "다른 노트를 찾아 연결합니다",
    keywords: ["link", "note", "wiki", "링크", "연결"],
    hint: "[[",
    icon: Link2,
    insert: (chain) => chain.insertContent("[[").run(),
  },
  {
    id: "footnote",
    name: "각주",
    description: "출처나 덧붙일 말을 문서 끝에 번호로 답니다",
    keywords: ["footnote", "note", "출처", "주석"],
    hint: "Ctrl+Alt+F",
    icon: Superscript,
    insert: (chain) => chain.insertFootnote().run(),
  },
  {
    id: "math",
    name: "수식",
    description: "LaTeX 수식을 한 줄 따로 씁니다. 문장 안에서는 $…$ 로 씁니다",
    keywords: ["math", "latex", "equation", "katex", "공식"],
    hint: "$$",
    icon: Sigma,
    insert: (chain) => chain.insertMathBlock().run(),
  },
  {
    id: "quote",
    name: "인용",
    description: "다른 글이나 출처를 옮겨 적습니다",
    keywords: ["quote", "blockquote", "인용구"],
    hint: ">",
    icon: Quote,
    insert: (chain) => chain.setBlockquote().run(),
  },
  {
    id: "divider",
    name: "구분선",
    description: "가로줄로 단락을 나눕니다",
    keywords: ["divider", "hr", "line", "선", "가로줄"],
    hint: "---",
    icon: Minus,
    insert: (chain) => chain.setHorizontalRule().run(),
  },
  {
    id: "image",
    name: "이미지",
    description: "파일에서 고릅니다. 캡처는 Ctrl+V 로 바로 붙입니다",
    keywords: ["image", "picture", "img", "사진", "그림", "캡처", "스크린샷"],
    hint: "Ctrl+V",
    icon: Image,
    picker: true,
    insert: (chain) => chain.pickImage().run(),
  },
];

/** 이름·설명·낱말 중 하나라도 검색어를 품으면 남긴다. 대소문자와 앞뒤 공백은 무시한다. */
export function filterCatalog(items: readonly BlockCatalogItem[], query: string): readonly BlockCatalogItem[] {
  const needle = query.trim().toLowerCase();
  if (needle === "") return items;
  return items.filter((item) =>
    [item.name, item.description, ...item.keywords].some((text) => text.toLowerCase().includes(needle)),
  );
}
