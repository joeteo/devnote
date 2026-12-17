import { diffArrays, diffLines } from "diff";
import type { Node as PmNode } from "@tiptap/pm/model";

/**
 * 버전 비교(설계서 7.1절 "바뀐 곳 찾기"). git diff 처럼 바뀐 줄은 옛 줄과 새 줄을 위아래로 두고,
 * 바뀐 곳 앞뒤만 남겨 나머지는 숨긴다. 두 문서를 합친 문서와 칠할 범위·숨길 범위를 낸다. 화면 코드 없음
 */

export type DiffKind = "inserted" | "deleted";

/** 칠할 범위. block: from 에서 시작하는 블록 전체, line: 코드 한 줄(줄바꿈 뺀 글), word: 줄 안에서 실제로 바뀐 글 */
export interface DiffMark {
  readonly kind: DiffKind;
  readonly scope: "block" | "line" | "word";
  readonly from: number;
  readonly to: number;
}

/** 숨길 맨 바깥 블록 */
export interface DiffHidden {
  readonly from: number;
  readonly to: number;
}

/** 숨긴 자리의 구분선(git diff 의 @@ 줄 자리) */
export interface DiffGap {
  readonly pos: number;
}

export interface NoteDiff {
  /** 옛 줄까지 담은 문서. 미리보기에 그대로 그린다 */
  readonly doc: PmNode;
  /** 비어 있으면 바뀐 것이 없다 */
  readonly marks: readonly DiffMark[];
  readonly hidden: readonly DiffHidden[];
  readonly gaps: readonly DiffGap[];
}

/** 통째로 비교하는 블록 */
const WHOLE_BLOCKS = new Set(["figure", "diagram", "mathBlock", "pageBreak"]);
const LIST_ITEMS = new Set(["listItem", "taskItem"]);
/** 저장하지 않는 속성(이미지 편집 판, 바뀐 개체의 자리) */
const UNSTORED_ATTRS = new Set(["sceneRevision", "sceneMarks"]);
/** 바뀐 것으로 보지 않는 속성. 제목 ID 는 링크를 걸 때 붙을 뿐 글이 바뀐 것이 아니다(설계서 4.6절) */
const IGNORED_ATTRS: Readonly<Record<string, ReadonlySet<string>>> = { heading: new Set(["id"]) };
/** 옛 줄과 새 줄에서 겹치는 단어가 이보다 적으면 줄 안을 칠하지 않는다 */
const MIN_WORD_OVERLAP = 0.5;
/** 바뀐 블록 앞뒤로 남기는 글 블록 수 */
const CONTEXT = 1;
/** 글 블록이 이보다 적게 이어지면 숨기지 않는다(구분선이 그 줄을 대신해도 줄어드는 것이 없다) */
const MIN_HIDDEN = 2;

/** 글 안의 그림·수식 같은 인라인 개체 자리 */
const OBJECT = "\u{FFFC}";
const TOKEN = /\u{FFFC}|\s+|[\p{L}\p{N}_]+|[^\s\p{L}\p{N}_\u{FFFC}]/gu;

interface Token {
  readonly key: string;
  readonly from: number;
  readonly word: boolean;
}

interface WordPart {
  readonly kind: "same" | DiffKind;
  readonly value: readonly string[];
}

interface Range {
  readonly kind: DiffKind;
  readonly from: number;
  readonly to: number;
}

/** 합친 문서의 노드에 붙인 표시. 노드 객체로 찾는다 */
class Annotations {
  readonly blocks = new Map<PmNode, DiffKind>();
  /** 노드 안 글 기준 범위 */
  readonly words = new Map<PmNode, readonly Range[]>();
  readonly lines = new Map<PmNode, readonly Range[]>();

  block(node: PmNode, kind: DiffKind, words: readonly Range[] = []): PmNode {
    this.blocks.set(node, kind);
    if (words.length > 0) this.words.set(node, words);
    return node;
  }
}

/** older 에서 newer 로 오며 바뀐 것 */
export function diffNotes(older: PmNode, newer: PmNode): NoteDiff {
  const notes = new Annotations();
  const doc = newer.type.create(newer.attrs, diffChildren(childrenOf(older), childrenOf(newer), notes, true), newer.marks);
  const marks = collectMarks(doc, notes);
  return { doc, marks, ...hiddenOf(doc, marks) };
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

/** 옛 글과 새 글에서 실제로 바뀐 범위. 겹치는 단어가 적으면 줄 전체가 바뀐 것이라 비운다 */
function changedWords(oldTokens: readonly Token[], newTokens: readonly Token[], oldEnd: number, newEnd: number): { older: Range[]; newer: Range[] } {
  const parts = wordParts(oldTokens, newTokens);
  const words = (tokens: readonly Token[]): number => tokens.filter((token) => token.word).length;
  let shared = 0;
  let at = 0;
  for (const part of parts) {
    if (part.kind === "inserted") continue;
    if (part.kind === "same") shared += words(oldTokens.slice(at, at + part.value.length));
    at += part.value.length;
  }
  if (shared === 0 || shared < Math.max(words(oldTokens), words(newTokens)) * MIN_WORD_OVERLAP) return { older: [], newer: [] };

  const offset = (tokens: readonly Token[], index: number, end: number): number => tokens[index]?.from ?? end;
  const older: Range[] = [];
  const newer: Range[] = [];
  let oldIndex = 0;
  let newIndex = 0;
  for (const part of parts) {
    const count = part.value.length;
    if (part.kind === "deleted") older.push({ kind: "deleted", from: offset(oldTokens, oldIndex, oldEnd), to: offset(oldTokens, oldIndex + count, oldEnd) });
    if (part.kind === "inserted") newer.push({ kind: "inserted", from: offset(newTokens, newIndex, newEnd), to: offset(newTokens, newIndex + count, newEnd) });
    if (part.kind !== "inserted") oldIndex += count;
    if (part.kind !== "deleted") newIndex += count;
  }
  return { older, newer };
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

/** 지운 블록을 앞에, 더한 블록을 뒤에 둔다. 짝지은 블록은 제자리에서 안쪽을 비교한다 */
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
  const ignored = IGNORED_ATTRS[newer.type.name];
  return Object.keys(newer.attrs).every(
    (name) => UNSTORED_ATTRS.has(name) || ignored?.has(name) === true || JSON.stringify(older.attrs[name]) === JSON.stringify(newer.attrs[name]),
  );
}

/** 옛 줄과 새 줄을 위아래로 둔다 */
function replaced(older: PmNode, newer: PmNode, notes: Annotations): PmNode[] {
  return [notes.block(older, "deleted"), notes.block(newer, "inserted")];
}

function mergePair(older: PmNode, newer: PmNode, notes: Annotations): PmNode[] {
  if (newer.type.spec.code === true) return mergeCode(older, newer, notes);
  if (newer.isTextblock) return mergeText(older, newer, notes);
  if (WHOLE_BLOCKS.has(newer.type.name) || newer.isLeaf || !sameAttrs(older, newer)) return replaced(older, newer, notes);
  if (LIST_ITEMS.has(newer.type.name) && !sameFirstLine(older, newer)) return mergeItem(older, newer, notes);
  // 표는 행 단위로만 맞춘다. 나머지 묶음 블록은 안쪽으로 내려간다
  const children = diffChildren(childrenOf(older), childrenOf(newer), notes, newer.type.name !== "table");
  try {
    return [newer.type.createChecked(newer.attrs, children, newer.marks)];
  } catch {
    return replaced(older, newer, notes);
  }
}

function sameFirstLine(older: PmNode, newer: PmNode): boolean {
  return older.firstChild !== null && newer.firstChild !== null && older.firstChild.eq(newer.firstChild);
}

/** 목록 항목: 옛 항목과 새 항목을 위아래로 두어 번호·체크 상자가 줄마다 붙게 한다. 첫 줄끼리는 바뀐 단어를 칠한다 */
function mergeItem(older: PmNode, newer: PmNode, notes: Annotations): PmNode[] {
  const oldLine = older.firstChild;
  const newLine = newer.firstChild;
  if (oldLine?.isTextblock === true && newLine?.isTextblock === true && oldLine.type === newLine.type && sameAttrs(oldLine, newLine)) {
    const words = changedWords(tokensOf(oldLine), tokensOf(newLine), oldLine.content.size, newLine.content.size);
    if (words.older.length > 0) notes.words.set(oldLine, words.older);
    if (words.newer.length > 0) notes.words.set(newLine, words.newer);
  }
  return replaced(older, newer, notes);
}

/** 글 블록(그림·다이어그램 캡션 포함): 옛 줄과 새 줄을 두고, 줄 안에서 바뀐 단어를 칠한다 */
function mergeText(older: PmNode, newer: PmNode, notes: Annotations): PmNode[] {
  const words = sameAttrs(older, newer) ? changedWords(tokensOf(older), tokensOf(newer), older.content.size, newer.content.size) : { older: [], newer: [] };
  return [notes.block(older, "deleted", words.older), notes.block(newer, "inserted", words.newer)];
}

/** 코드 블록: 줄 단위로 비교해 지운 줄을 제자리에 끼워 넣는다. 짝지은 줄은 줄 안에서 바뀐 글을 칠한다 */
function mergeCode(older: PmNode, newer: PmNode, notes: Annotations): PmNode[] {
  if (older.textContent === newer.textContent) return replaced(older, newer, notes);
  const lines: Range[] = [];
  const words: Range[] = [];
  let text = "";
  let removed: { from: number; text: string }[] = [];
  // 마지막 줄에도 줄바꿈을 붙여 줄끼리 비교하고, 합친 뒤 떼어 낸다
  for (const part of diffLines(older.textContent + "\n", newer.textContent + "\n")) {
    const partLines = part.value.split("\n").slice(0, -1);
    const placed = partLines.map((line) => {
      const from = text.length;
      text += line + "\n";
      return { from, text: line };
    });
    if (part.removed) {
      removed = placed;
      for (const line of placed) lines.push({ kind: "deleted", from: line.from, to: line.from + line.text.length });
      continue;
    }
    if (part.added) {
      placed.forEach((line, index) => {
        lines.push({ kind: "inserted", from: line.from, to: line.from + line.text.length });
        const old = removed[index];
        if (old === undefined) return;
        const changed = changedWords(tokenize(old.text), tokenize(line.text), old.text.length, line.text.length);
        for (const range of changed.older) words.push({ ...range, from: old.from + range.from, to: old.from + range.to });
        for (const range of changed.newer) words.push({ ...range, from: line.from + range.from, to: line.from + range.to });
      });
    }
    removed = [];
  }
  text = text.slice(0, -1);
  const merged = newer.type.create(newer.attrs, text === "" ? null : newer.type.schema.text(text), newer.marks);
  notes.lines.set(merged, lines);
  notes.words.set(merged, words);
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
    if (kind !== undefined) marks.push({ kind, scope: "block", from: pos, to: pos + node.nodeSize });
    for (const range of notes.lines.get(node) ?? []) marks.push({ kind: range.kind, scope: "line", from: pos + 1 + range.from, to: pos + 1 + range.to });
    for (const range of notes.words.get(node) ?? []) {
      if (range.from < range.to) marks.push({ kind: range.kind, scope: "word", from: pos + 1 + range.from, to: pos + 1 + range.to });
    }
    return true;
  });
  return marks;
}

/** 맨 바깥 블록 하나. 숨기고 남기는 단위다 */
interface Block {
  readonly from: number;
  readonly to: number;
  readonly changed: boolean;
  /** 글 블록(문단·제목). 바뀐 블록 옆이면 앞뒤 글로 남긴다. 나머지(목록·코드·표·그림 등)는 바뀌지 않았으면 늘 숨긴다 */
  readonly prose: boolean;
}

/** 바뀐 블록과 그 앞뒤 글 블록만 남기고 나머지 맨 바깥 블록을 숨긴다. 구분선은 숨긴 묶음마다 하나, 늘 블록 바깥에 놓인다 */
function hiddenOf(doc: PmNode, marks: readonly DiffMark[]): { hidden: DiffHidden[]; gaps: DiffGap[] } {
  if (marks.length === 0) return { hidden: [], gaps: [] };
  const blocks: Block[] = [];
  doc.forEach((node, pos) => {
    const to = pos + node.nodeSize;
    blocks.push({ from: pos, to, changed: marks.some((mark) => mark.from >= pos && mark.from < to), prose: node.isTextblock && node.type.spec.code !== true });
  });
  const nearChange = (index: number): boolean => blocks.slice(Math.max(0, index - CONTEXT), index + CONTEXT + 1).some((block) => block.changed);
  const shown = blocks.map((block, index) => block.changed || (block.prose && nearChange(index)));

  const hidden: DiffHidden[] = [];
  const gaps: DiffGap[] = [];
  for (let start = 0; start < blocks.length; start++) {
    if (shown[start]) continue;
    let end = start;
    while (end + 1 < blocks.length && !shown[end + 1]) end++;
    const run = blocks.slice(start, end + 1);
    if (run.length >= MIN_HIDDEN || run.some((block) => !block.prose)) {
      for (const block of run) hidden.push({ from: block.from, to: block.to });
      gaps.push({ pos: run[0]!.from });
    }
    start = end;
  }
  return { hidden, gaps };
}
