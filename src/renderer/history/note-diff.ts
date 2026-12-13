import { diffArrays, diffLines } from "diff";
import { Fragment, type Node as PmNode } from "@tiptap/pm/model";

/** 버전 비교(설계서 7.1절 "바뀐 곳 찾기"). 두 문서를 합친 문서와 칠할 범위를 낸다. 화면 코드 없음 */

export type DiffKind = "inserted" | "deleted" | "changed";

/** 칠할 범위. block 이면 from 에서 시작하는 블록 전체(to 는 그 끝) */
export interface DiffMark {
  readonly kind: DiffKind;
  readonly from: number;
  readonly to: number;
  readonly block: boolean;
}

/** 접을 구간: 합친 문서 맨 위 블록 번호 [start, end) */
export interface DiffFold {
  readonly start: number;
  readonly end: number;
}

export interface NoteDiff {
  /** 삭제된 블록·글까지 담은 문서. 미리보기에 그대로 그린다 */
  readonly doc: PmNode;
  readonly marks: readonly DiffMark[];
  readonly folds: readonly DiffFold[];
}

export interface TextPart {
  readonly text: string;
  readonly kind: "same" | "inserted" | "deleted";
}

/** 통째로 비교하는 블록. 속성이 다르면 이전·이후를 위아래로 둔다 */
const WHOLE_BLOCKS = new Set(["figure", "diagram", "mathBlock", "pageBreak"]);
/** 저장하지 않는 속성(이미지 편집 판) */
const UNSTORED_ATTRS = new Set(["sceneRevision"]);
/** 짝지은 문단에서 겹치는 단어가 이보다 적으면 통째로 삭제 + 추가 */
const MIN_WORD_OVERLAP = 0.5;
/** 바뀐 블록 앞뒤로 펼쳐 두는 블록 수 */
const FOLD_CONTEXT = 1;
/** 이보다 적은 블록은 접지 않는다(접기 줄이 블록보다 짧지 않다) */
const MIN_FOLD_BLOCKS = 2;

/** 글 안의 그림·수식 같은 인라인 개체 자리 */
const OBJECT = "\u{FFFC}";
const TOKEN = /\u{FFFC}|\s+|[\p{L}\p{N}_]+|[^\s\p{L}\p{N}_\u{FFFC}]/gu;

interface Token {
  readonly key: string;
  readonly from: number;
  readonly word: boolean;
}

interface WordPart {
  readonly kind: TextPart["kind"];
  readonly value: readonly string[];
}

interface InlineRange {
  readonly kind: "inserted" | "deleted";
  readonly from: number;
  readonly to: number;
}

/** 합친 문서의 노드에 붙인 표시. 노드 객체로 찾는다 */
class Annotations {
  readonly blocks = new Map<PmNode, DiffKind>();
  readonly inline = new Map<PmNode, readonly InlineRange[]>();

  block(node: PmNode, kind: DiffKind): PmNode {
    this.blocks.set(node, kind);
    return node;
  }
}

/** older 에서 newer 로 오며 바뀐 것 */
export function diffNotes(older: PmNode, newer: PmNode): NoteDiff {
  const notes = new Annotations();
  const doc = newer.type.create(newer.attrs, diffChildren(childrenOf(older), childrenOf(newer), notes, true), newer.marks);
  const marks = collectMarks(doc, notes);
  return { doc, marks, folds: foldsOf(doc, marks) };
}

/** 제목처럼 서식 없는 글을 단어 단위로 비교한다 */
export function diffText(older: string, newer: string): readonly TextPart[] {
  return wordParts(tokenize(older), tokenize(newer)).map((part) => ({ text: part.value.join(""), kind: part.kind }));
}

/** 단어 비교. 바뀐 단어 사이의 빈칸은 바뀐 쪽에 넣어 지운 말과 더한 말이 한 덩어리씩 보이게 한다 */
function wordParts(older: readonly Token[], newer: readonly Token[]): WordPart[] {
  const raw = diffArrays(older.map((token) => token.key), newer.map((token) => token.key)).map(
    (part): WordPart => ({ kind: part.added ? "inserted" : part.removed ? "deleted" : "same", value: part.value }),
  );
  const parts: WordPart[] = [];
  let deleted: string[] = [];
  let inserted: string[] = [];
  const flush = (): void => {
    if (deleted.length > 0) parts.push({ kind: "deleted", value: deleted });
    if (inserted.length > 0) parts.push({ kind: "inserted", value: inserted });
    deleted = [];
    inserted = [];
  };
  raw.forEach((part, index) => {
    const between = index > 0 && index < raw.length - 1 && part.value.every((key) => /^\s+$/u.test(key));
    if (part.kind === "same" && !between) {
      flush();
      parts.push(part);
      return;
    }
    if (part.kind !== "inserted") deleted.push(...part.value);
    if (part.kind !== "deleted") inserted.push(...part.value);
  });
  flush();
  return parts;
}

function childrenOf(node: PmNode): PmNode[] {
  const children: PmNode[] = [];
  node.forEach((child) => children.push(child));
  return children;
}

/** 같은 단계의 블록 배열을 맞춘다. pairBlocks 면 짝 없이 남은 삭제·추가 중 같은 종류끼리 안쪽을 비교한다 */
function diffChildren(older: PmNode[], newer: PmNode[], notes: Annotations, pairBlocks: boolean): PmNode[] {
  const merged: PmNode[] = [];
  let removed: PmNode[] = [];
  let added: PmNode[] = [];
  const flush = (): void => {
    merged.push(...mergeHunk(removed, added, notes, pairBlocks));
    removed = [];
    added = [];
  };
  for (const part of diffArrays(older, newer, { comparator: (left, right) => left.eq(right) })) {
    if (part.removed) removed.push(...part.value);
    else if (part.added) added.push(...part.value);
    else {
      flush();
      merged.push(...part.value);
    }
  }
  flush();
  return merged;
}

function mergeHunk(removed: readonly PmNode[], added: readonly PmNode[], notes: Annotations, pairBlocks: boolean): PmNode[] {
  const merged: PmNode[] = [];
  let removedAt = 0;
  let addedAt = 0;
  if (pairBlocks) {
    removed.forEach((old, index) => {
      const partner = added.findIndex((candidate, at) => at >= addedAt && canPair(old, candidate));
      if (partner < 0) return;
      for (; removedAt < index; removedAt++) merged.push(notes.block(removed[removedAt]!, "deleted"));
      for (; addedAt < partner; addedAt++) merged.push(notes.block(added[addedAt]!, "inserted"));
      merged.push(...mergePair(old, added[partner]!, notes));
      removedAt = index + 1;
      addedAt = partner + 1;
    });
  }
  for (; removedAt < removed.length; removedAt++) merged.push(notes.block(removed[removedAt]!, "deleted"));
  for (; addedAt < added.length; addedAt++) merged.push(notes.block(added[addedAt]!, "inserted"));
  return merged;
}

function canPair(older: PmNode, newer: PmNode): boolean {
  if (older.type !== newer.type) return false;
  return older.type.name !== "table" || columnCount(older) === columnCount(newer);
}

function columnCount(table: PmNode): number {
  let count = 0;
  table.firstChild?.forEach((cell) => {
    count += Number(cell.attrs["colspan"] ?? 1);
  });
  return count;
}

function sameAttrs(older: PmNode, newer: PmNode): boolean {
  return Object.keys(newer.attrs).every((name) => UNSTORED_ATTRS.has(name) || JSON.stringify(older.attrs[name]) === JSON.stringify(newer.attrs[name]));
}

function replaced(older: PmNode, newer: PmNode, notes: Annotations): PmNode[] {
  return [notes.block(older, "deleted"), notes.block(newer, "inserted")];
}

function mergePair(older: PmNode, newer: PmNode, notes: Annotations): PmNode[] {
  if (WHOLE_BLOCKS.has(newer.type.name) || newer.isLeaf) {
    if (!sameAttrs(older, newer)) return replaced(older, newer, notes);
    // 그림·다이어그램의 캡션만 바뀌었다
    return newer.isTextblock ? mergeText(older, newer, notes) : [notes.block(newer, "changed")];
  }
  if (newer.type.spec.code === true) return mergeCode(older, newer, notes);
  if (newer.isTextblock) return mergeText(older, newer, notes);
  // 표는 행 단위로만 맞춘다. 나머지 묶음 블록은 안쪽으로 내려간다
  const children = diffChildren(childrenOf(older), childrenOf(newer), notes, newer.type.name !== "table");
  let merged: PmNode;
  try {
    merged = newer.type.createChecked(newer.attrs, children, newer.marks);
  } catch {
    return replaced(older, newer, notes);
  }
  if (!sameAttrs(older, newer)) notes.block(merged, "changed");
  return [merged];
}

function mergeText(older: PmNode, newer: PmNode, notes: Annotations): PmNode[] {
  const oldTokens = tokensOf(older);
  const newTokens = tokensOf(newer);
  const parts = wordParts(oldTokens, newTokens);
  if (parts.every((part) => part.kind === "same")) return [notes.block(newer, "changed")];

  const words = (tokens: readonly Token[]): number => tokens.filter((token) => token.word).length;
  let shared = 0;
  let oldAt = 0;
  for (const part of parts) {
    if (part.kind === "inserted") continue;
    if (part.kind === "same") shared += words(oldTokens.slice(oldAt, oldAt + part.value.length));
    oldAt += part.value.length;
  }
  if (shared < Math.max(words(oldTokens), words(newTokens)) * MIN_WORD_OVERLAP) return replaced(older, newer, notes);

  const offset = (node: PmNode, tokens: readonly Token[], index: number): number => tokens[index]?.from ?? node.content.size;
  let content = Fragment.empty;
  const ranges: InlineRange[] = [];
  let oldIndex = 0;
  let newIndex = 0;
  for (const part of parts) {
    const count = part.value.length;
    const fromOlder = part.kind === "deleted";
    const source = fromOlder ? older : newer;
    const tokens = fromOlder ? oldTokens : newTokens;
    const start = fromOlder ? oldIndex : newIndex;
    const slice = source.content.cut(offset(source, tokens, start), offset(source, tokens, start + count));
    if (part.kind !== "same") ranges.push({ kind: part.kind, from: content.size, to: content.size + slice.size });
    content = content.append(slice);
    if (part.kind !== "inserted") oldIndex += count;
    if (part.kind !== "deleted") newIndex += count;
  }
  const merged = newer.type.create(newer.attrs, content, newer.marks);
  notes.inline.set(merged, ranges);
  if (!sameAttrs(older, newer)) notes.block(merged, "changed");
  return [merged];
}

function mergeCode(older: PmNode, newer: PmNode, notes: Annotations): PmNode[] {
  if (older.textContent === newer.textContent) return [notes.block(newer, "changed")];
  // 마지막 줄에도 줄바꿈을 붙여 줄끼리 비교하고, 합친 뒤 떼어 낸다
  let text = "";
  const ranges: InlineRange[] = [];
  for (const part of diffLines(`${older.textContent}\n`, `${newer.textContent}\n`)) {
    const from = text.length;
    text += part.value;
    if (part.added || part.removed) ranges.push({ kind: part.added ? "inserted" : "deleted", from, to: text.length });
  }
  text = text.slice(0, -1);
  const merged = newer.type.create(newer.attrs, text === "" ? null : newer.type.schema.text(text), newer.marks);
  notes.inline.set(
    merged,
    ranges.map((range) => ({ ...range, to: Math.min(range.to, text.length) })).filter((range) => range.from < range.to),
  );
  if (!sameAttrs(older, newer)) notes.block(merged, "changed");
  return [merged];
}

/** 글 블록의 단어. 인라인 개체는 내용까지 같아야 같은 단어다 */
function tokensOf(node: PmNode): Token[] {
  let text = "";
  node.forEach((child) => {
    text += child.isText ? (child.text ?? "") : OBJECT;
  });
  return tokenize(text).map((token) =>
    token.key === OBJECT ? { ...token, key: OBJECT + JSON.stringify(node.childAfter(token.from).node?.toJSON() ?? null) } : token,
  );
}

function tokenize(text: string): Token[] {
  return Array.from(text.matchAll(TOKEN), (match) => ({ key: match[0], from: match.index, word: !/^\s+$/u.test(match[0]) }));
}

function collectMarks(doc: PmNode, notes: Annotations): DiffMark[] {
  const marks: DiffMark[] = [];
  doc.descendants((node, pos) => {
    const kind = notes.blocks.get(node);
    if (kind !== undefined) marks.push({ kind, from: pos, to: pos + node.nodeSize, block: true });
    for (const range of notes.inline.get(node) ?? []) marks.push({ kind: range.kind, from: pos + 1 + range.from, to: pos + 1 + range.to, block: false });
    return kind !== "inserted" && kind !== "deleted";
  });
  return marks;
}

function foldsOf(doc: PmNode, marks: readonly DiffMark[]): DiffFold[] {
  const changed: boolean[] = [];
  doc.forEach((child, offset) => changed.push(marks.some((mark) => mark.from >= offset && mark.from < offset + child.nodeSize)));
  if (!changed.includes(true)) return [];
  const shown = changed.map((_, index) => changed.slice(Math.max(0, index - FOLD_CONTEXT), index + FOLD_CONTEXT + 1).includes(true));
  const folds: DiffFold[] = [];
  let start = -1;
  shown.forEach((visible, index) => {
    if (!visible && start < 0) start = index;
    if ((visible || index === shown.length - 1) && start >= 0) {
      const end = visible ? index : index + 1;
      if (end - start >= MIN_FOLD_BLOCKS) folds.push({ start, end });
      start = -1;
    }
  });
  return folds;
}
