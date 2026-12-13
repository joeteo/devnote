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

/** 숨길 범위. node 면 from 에서 시작하는 노드 전체, 아니면 코드 안의 글(줄바꿈 포함) */
export interface DiffHidden {
  readonly from: number;
  readonly to: number;
  readonly node: boolean;
}

/** 숨긴 자리의 구분선. label 은 그 뒤 바뀐 곳이 속한 제목(git diff 의 @@ 줄에 붙는 함수 이름 자리) */
export interface DiffGap {
  readonly pos: number;
  readonly label: string;
  readonly inCode: boolean;
}

export interface NoteDiff {
  /** 옛 줄까지 담은 문서. 미리보기에 그대로 그린다 */
  readonly doc: PmNode;
  /** 비어 있으면 바뀐 것이 없다 */
  readonly marks: readonly DiffMark[];
  readonly hidden: readonly DiffHidden[];
  readonly gaps: readonly DiffGap[];
}

export interface TextPart {
  readonly text: string;
  readonly kind: "same" | "inserted" | "deleted";
}

/** 통째로 비교하는 블록 */
const WHOLE_BLOCKS = new Set(["figure", "diagram", "mathBlock", "pageBreak"]);
/** 저장하지 않는 속성(이미지 편집 판) */
const UNSTORED_ATTRS = new Set(["sceneRevision"]);
/** 옛 줄과 새 줄에서 겹치는 단어가 이보다 적으면 줄 안을 칠하지 않는다 */
const MIN_WORD_OVERLAP = 0.5;
/** 바뀐 줄 앞뒤로 남기는 줄 수. 코드는 git 기본값 */
const CONTEXT = 1;
const CODE_CONTEXT = 3;
/** 이보다 적은 줄은 숨기지 않는다(구분선이 그 줄을 대신해도 줄어드는 것이 없다) */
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
  readonly kind: TextPart["kind"];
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
  return Object.keys(newer.attrs).every((name) => UNSTORED_ATTRS.has(name) || JSON.stringify(older.attrs[name]) === JSON.stringify(newer.attrs[name]));
}

/** 옛 줄과 새 줄을 위아래로 둔다 */
function replaced(older: PmNode, newer: PmNode, notes: Annotations): PmNode[] {
  return [notes.block(older, "deleted"), notes.block(newer, "inserted")];
}

function mergePair(older: PmNode, newer: PmNode, notes: Annotations): PmNode[] {
  if (newer.type.spec.code === true) return mergeCode(older, newer, notes);
  if (newer.isTextblock) return mergeText(older, newer, notes);
  if (WHOLE_BLOCKS.has(newer.type.name) || newer.isLeaf || !sameAttrs(older, newer)) return replaced(older, newer, notes);
  // 표는 행 단위로만 맞춘다. 나머지 묶음 블록은 안쪽으로 내려간다
  const children = diffChildren(childrenOf(older), childrenOf(newer), notes, newer.type.name !== "table");
  try {
    return [newer.type.createChecked(newer.attrs, children, newer.marks)];
  } catch {
    return replaced(older, newer, notes);
  }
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
    return kind === undefined;
  });
  return marks;
}

/** 줄: 숨기고 남기는 단위. 글 블록·통째 블록·표·칠한 블록은 한 줄, 코드 블록은 코드 한 줄이 한 줄이다 */
interface Line {
  readonly from: number;
  readonly to: number;
  /** 코드 줄이면 그 코드 블록 위치 */
  readonly code: number | null;
  readonly changed: boolean;
  readonly heading: string | null;
}

/** 바뀐 줄 앞뒤만 남기고 나머지 줄을 숨긴다. 줄이 모두 숨은 묶음 블록은 통째로 숨긴다 */
function hiddenOf(doc: PmNode, marks: readonly DiffMark[]): { hidden: DiffHidden[]; gaps: DiffGap[] } {
  if (marks.length === 0) return { hidden: [], gaps: [] };
  const lines = linesOf(doc, marks);
  const near = (index: number, reach: number, sameBlock: boolean): boolean => {
    for (let other = Math.max(0, index - reach); other <= Math.min(lines.length - 1, index + reach); other++) {
      if (lines[other]!.changed && (!sameBlock || lines[other]!.code === lines[index]!.code)) return true;
    }
    return false;
  };
  const shown = lines.map((line, index) => near(index, CONTEXT, false) || (line.code !== null && near(index, CODE_CONTEXT, true)));

  const hiddenLines = new Set<number>();
  const runs: { start: number; end: number }[] = [];
  for (let start = 0; start < lines.length; start++) {
    if (shown[start]) continue;
    let end = start;
    while (end + 1 < lines.length && !shown[end + 1]) end++;
    if (end - start + 1 >= MIN_HIDDEN) {
      runs.push({ start, end });
      for (let index = start; index <= end; index++) hiddenLines.add(index);
    }
    start = end;
  }

  const hidden: DiffHidden[] = [];
  /** 숨긴 줄마다 그 줄을 숨긴 범위. 구분선 자리를 찾는다 */
  const coveredBy = new Map<number, DiffHidden>();
  const hide = (range: DiffHidden, covered: (index: number) => boolean): void => {
    hidden.push(range);
    lines.forEach((_, index) => {
      if (covered(index) && !coveredBy.has(index)) coveredBy.set(index, range);
    });
  };
  const lineAt = new Map(lines.map((line, index) => [line.from, index]));
  const allHidden = (from: number, to: number): boolean => lines.every((line, index) => line.from < from || line.from >= to || hiddenLines.has(index));
  const walk = (node: PmNode, pos: number): void => {
    const own = lineAt.get(pos);
    if (own !== undefined && lines[own]!.code === null) {
      if (hiddenLines.has(own)) hide({ from: pos, to: pos + node.nodeSize, node: true }, (index) => index === own);
      return;
    }
    const end = pos + node.nodeSize;
    if (allHidden(pos, end)) {
      hide({ from: pos, to: end, node: true }, (index) => lines[index]!.from >= pos && lines[index]!.from < end);
      return;
    }
    if (node.type.spec.code === true) {
      for (const run of hiddenCode(lines, hiddenLines, pos, end - 1)) hide(run.range, (index) => run.lines.includes(index));
      return;
    }
    node.forEach((child, offset) => walk(child, pos + 1 + offset));
  };
  doc.forEach((child, offset) => walk(child, offset));

  const gaps = runs.map((run): DiffGap => {
    const range = coveredBy.get(run.start) ?? { from: lines[run.start]!.from, node: true };
    let label = "";
    // 뒤에 오는 줄이 제목이면 그 제목이 바로 보이므로 적지 않는다
    if (run.end + 1 < lines.length && lines[run.end + 1]!.heading === null) {
      for (let index = run.end; index >= 0; index--) {
        const heading = lines[index]!.heading;
        if (heading !== null) {
          label = heading;
          break;
        }
      }
    }
    return { pos: range.from, label, inCode: !range.node };
  });
  return { hidden, gaps };
}

function linesOf(doc: PmNode, marks: readonly DiffMark[]): Line[] {
  const lines: Line[] = [];
  const blockMarked = new Set(marks.filter((mark) => mark.scope === "block").map((mark) => mark.from));
  const lineMarked = new Set(marks.filter((mark) => mark.scope === "line").map((mark) => mark.from));
  const walk = (node: PmNode, pos: number): void => {
    const marked = blockMarked.has(pos);
    if (node.type.spec.code === true && !marked) {
      let from = pos + 1;
      for (const text of node.textContent.split("\n")) {
        lines.push({ from, to: from + text.length, code: pos, changed: lineMarked.has(from), heading: null });
        from += text.length + 1;
      }
      return;
    }
    if (marked || node.isTextblock || node.isLeaf || WHOLE_BLOCKS.has(node.type.name) || node.type.name === "table") {
      const to = pos + node.nodeSize;
      const heading = node.type.name === "heading" && !isDeleted(marks, pos) ? node.textContent : null;
      lines.push({ from: pos, to, code: null, changed: marked || marks.some((mark) => mark.from >= pos && mark.from < to), heading });
      return;
    }
    node.forEach((child, offset) => walk(child, pos + 1 + offset));
  };
  doc.forEach((child, offset) => walk(child, offset));
  return lines;
}

function isDeleted(marks: readonly DiffMark[], pos: number): boolean {
  return marks.some((mark) => mark.scope === "block" && mark.from === pos && mark.kind === "deleted");
}

/** 코드 블록 안에서 숨긴 줄 범위. 줄바꿈을 함께 숨긴다. 끝까지 숨기면 앞 줄바꿈을 숨긴다 */
function hiddenCode(lines: readonly Line[], hiddenLines: ReadonlySet<number>, block: number, end: number): { range: DiffHidden; lines: number[] }[] {
  const ranges: { range: DiffHidden; lines: number[] }[] = [];
  const own = lines.map((line, index) => ({ line, index })).filter(({ line }) => line.code === block);
  for (let at = 0; at < own.length; at++) {
    if (!hiddenLines.has(own[at]!.index)) continue;
    let last = at;
    while (last + 1 < own.length && hiddenLines.has(own[last + 1]!.index)) last++;
    const from = own[at]!.line.from;
    const to = own[last]!.line.to;
    const covered = own.slice(at, last + 1).map(({ index }) => index);
    ranges.push({ range: to >= end ? { from: from - 1, to, node: false } : { from, to: to + 1, node: false }, lines: covered });
    at = last;
  }
  return ranges;
}
