import { Fragment, type Node as ProseMirrorNode } from "@tiptap/pm/model";
import type { EditorState, Transaction } from "@tiptap/pm/state";
import { CellSelection, TableMap, isInTable, selectedRect, type TableRect } from "@tiptap/pm/tables";
import { compareText } from "@shared/i18n/index.js";
import {
  MAX_DECIMALS,
  MAX_HEX_DIGITS,
  columnLetters,
  formulaAfterDelete,
  formulaAfterInsert,
  parseCellNumber,
  shiftFormula,
  shownDecimals,
  shownHexDigits,
} from "@shared/table-formula/index.js";
import { cellNumberFormat, cellText, isCell, replaceCellText, sheetOf, tableCells } from "./table-formula-cells.js";

/** 표 데이터 명령: 아래로 채우기, 정렬, 숫자 서식, 행·열을 넣고 지울 때 수식 주소 고치기 */

type Axis = "row" | "column";

/** 표 안 모든 수식을 rewrite 로 고친다. tablePos 는 표 노드 앞 위치 */
export function rewriteTableFormulas(tr: Transaction, tablePos: number, rewrite: (formula: string) => string): void {
  const table = tr.doc.nodeAt(tablePos);
  if (table?.type.name !== "table") return;
  table.descendants((node, offset) => {
    if (!isCell(node)) return true;
    const formula = node.attrs["formula"];
    if (typeof formula === "string") {
      const next = rewrite(formula);
      if (next !== formula) tr.setNodeMarkup(tablePos + 1 + offset, undefined, { ...node.attrs, formula: next });
    }
    return false;
  });
}

export function afterLinesInserted(tr: Transaction, tablePos: number, axis: Axis, index: number, count: number): void {
  rewriteTableFormulas(tr, tablePos, (formula) => formulaAfterInsert(formula, axis, index, count));
}

/** 고른 행·열을 지우고 수식 주소를 고친다. remove 는 prosemirror-tables 의 deleteRow·deleteColumn */
export function deleteLines(state: EditorState, tr: Transaction, axis: Axis, remove: (state: EditorState, dispatch: (tr: Transaction) => void) => boolean): boolean {
  if (!isInTable(state)) return false;
  const rect = selectedRect(state);
  const index = axis === "row" ? rect.top : rect.left;
  const count = axis === "row" ? rect.bottom - rect.top : rect.right - rect.left;
  const tablePos = rect.tableStart - 1;
  let removed: Transaction | null = null;
  if (!remove(state, (deleteTr) => (removed = deleteTr))) return false;
  for (const step of (removed as Transaction | null)?.steps ?? []) tr.step(step);
  const mappedTable = tr.mapping.mapResult(tablePos);
  if (!mappedTable.deleted) rewriteTableFormulas(tr, mappedTable.pos, (formula) => formulaAfterDelete(formula, axis, index, count));
  return true;
}

/** 고른 칸 각각(합친 칸은 한 번)의 위치. 칸을 고르지 않았으면 커서가 든 칸 */
function chosenCells(state: EditorState): { readonly pos: number; readonly node: ProseMirrorNode }[] {
  const cells: { pos: number; node: ProseMirrorNode }[] = [];
  if (state.selection instanceof CellSelection) {
    state.selection.forEachCell((node, pos) => cells.push({ node, pos }));
    return cells;
  }
  const { $from } = state.selection;
  for (let depth = $from.depth; depth > 0; depth -= 1) {
    const node = $from.node(depth);
    if (isCell(node)) return [{ node, pos: $from.before(depth) }];
  }
  return cells;
}

function tableAround(state: EditorState): { readonly rect: TableRect; readonly tablePos: number } | null {
  if (!isInTable(state)) return null;
  const rect = selectedRect(state);
  return { rect, tablePos: rect.tableStart - 1 };
}

/** 칸의 숫자 값(수식 결과·서식을 입힌 원래 값·친 숫자) */
function numbersOf(table: ProseMirrorNode, tablePos: number): Map<number, number | null> {
  const rows = tableCells(table, tablePos);
  const sheet = sheetOf(rows);
  return new Map(rows.flat().map((cell) => [cell.pos, sheet.result(cell.row, cell.index).number]));
}

export type NumberFormatChange = "comma" | "hex" | "moreDecimals" | "fewerDecimals";

/** 고른 칸의 숫자 서식을 바꾼다. 친 숫자 칸은 원래 글을 data-value 에 두고 보이는 모양만 바꾼다 */
export function changeNumberFormat(state: EditorState, tr: Transaction, change: NumberFormatChange): boolean {
  const around = tableAround(state);
  if (around === null) return false;
  const numbers = numbersOf(around.rect.table, around.tablePos);
  const cells = chosenCells(state).filter(({ node, pos }) => typeof node.attrs["formula"] === "string" || typeof node.attrs["value"] === "string" || numbers.get(pos) != null);
  if (cells.length === 0) return false;
  const first = cellNumberFormat(cells[0]!.node);
  for (const { node, pos } of cells) {
    const format = cellNumberFormat(node);
    const attrs: Record<string, unknown> = { ...node.attrs };
    if (change === "comma") attrs["comma"] = first.comma ? null : "on";
    else if (change === "hex") attrs["hex"] = first.hex ? null : "on";
    else if (format.hex) {
      // 16진수 칸에서는 소수 자리 대신 16진수 자리 수를 늘리고 줄인다
      const typed = typeof node.attrs["value"] === "string" ? node.attrs["value"] : typeof node.attrs["formula"] === "string" ? null : cellText(node).trim();
      const shown = format.digits ?? shownHexDigits(numbers.get(pos) ?? 0, typed);
      attrs["digits"] = String(Math.max(1, Math.min(MAX_HEX_DIGITS, shown + (change === "moreDecimals" ? 1 : -1))));
    } else {
      const shown = format.decimals ?? shownDecimals(numbers.get(pos) ?? 0);
      const next = Math.max(0, Math.min(MAX_DECIMALS, shown + (change === "moreDecimals" ? 1 : -1)));
      attrs["decimals"] = String(next);
    }
    if (typeof attrs["formula"] !== "string" && typeof attrs["value"] !== "string") attrs["value"] = cellText(node).trim();
    tr.setNodeMarkup(pos, undefined, attrs);
  }
  return true;
}

/** 칸째로 고른 칸의 글을 지운다(Delete·Backspace). 식·친 값도 지우고 숫자 서식·맞춤·배경은 남긴다(Excel 과 같다) */
export function clearCells(state: EditorState, tr: Transaction): boolean {
  if (!(state.selection instanceof CellSelection)) return false;
  const cells: { readonly node: ProseMirrorNode; readonly pos: number }[] = [];
  state.selection.forEachCell((node, pos) => cells.push({ node, pos }));
  for (const { node, pos } of cells) {
    const mapped = tr.mapping.map(pos);
    replaceCellText(tr, mapped, "");
    tr.setNodeMarkup(mapped, undefined, { ...node.attrs, formula: null, value: null });
  }
  return true;
}

/** 이어 채울 수 있는 칸 글: 숫자, 16진수(0x0F), 끝이 숫자인 글(CH0·R12) */
type SeriesPattern =
  | { readonly kind: "number"; readonly value: number; readonly places: number }
  | { readonly kind: "hex"; readonly value: number; readonly prefix: string; readonly width: number; readonly upper: boolean }
  | { readonly kind: "suffix"; readonly value: number; readonly head: string; readonly width: number };

function patternOf(cell: ProseMirrorNode): SeriesPattern | null {
  if (typeof cell.attrs["formula"] === "string") return null;
  const text = (typeof cell.attrs["value"] === "string" ? cell.attrs["value"] : cellText(cell)).trim();
  const hex = /^(0[xX])([0-9A-Fa-f]+)$/.exec(text);
  if (hex !== null) return { kind: "hex", value: parseInt(hex[2]!, 16), prefix: hex[1]!, width: hex[2]!.length, upper: hex[2] === hex[2]!.toUpperCase() };
  const number = parseCellNumber(text);
  if (number !== null) return { kind: "number", value: number, places: (text.split(".")[1] ?? "").replace(/\D/g, "").length };
  const suffix = /^(.*\D)(\d+)$/.exec(text);
  return suffix === null ? null : { kind: "suffix", value: Number(suffix[2]), head: suffix[1]!, width: suffix[2]!.length };
}

function samePattern(a: SeriesPattern, b: SeriesPattern): boolean {
  if (a.kind === "hex" && b.kind === "hex") return a.prefix.toLowerCase() === b.prefix.toLowerCase();
  if (a.kind === "suffix" && b.kind === "suffix") return a.head === b.head;
  return a.kind === b.kind;
}

/** pattern 모양으로 value 를 쓴 글. 쓸 수 없는 값(음수 16진수 등)이면 null */
function patternText(pattern: SeriesPattern, value: number, step: number): string | null {
  if (pattern.kind === "number") {
    const places = Math.max(pattern.places, (String(step).split(".")[1] ?? "").length);
    return places === 0 ? String(Math.round(value)) : value.toFixed(places);
  }
  if (!Number.isInteger(value) || value < 0) return null;
  if (pattern.kind === "hex") {
    const digits = value.toString(16).padStart(pattern.width, "0");
    return pattern.prefix + (pattern.upper ? digits.toUpperCase() : digits);
  }
  return pattern.head + String(value).padStart(pattern.width, "0");
}

/**
 * 이어 채우기. seeds 는 맨 위부터 차례로 놓인 씨앗 칸. 같은 모양이 둘 이상 같은 간격이면 그 간격, 아니면 맨 위 칸에서 1씩 늘린다.
 * 돌려주는 것은 씨앗 수와 행마다 쓸 글. 씨앗이 이어 채울 모양이 아니면 null(복사한다)
 */
function seriesOf(seeds: readonly ProseMirrorNode[]): { readonly seeds: number; readonly textAt: (offset: number) => string | null } | null {
  const patterns: SeriesPattern[] = [];
  for (const cell of seeds) {
    const pattern = patternOf(cell);
    if (pattern === null || (patterns.length > 0 && !samePattern(patterns[0]!, pattern))) break;
    patterns.push(pattern);
  }
  const first = patterns[0];
  if (first === undefined) return null;
  let count = 1;
  let step = 1;
  if (patterns.length >= 2) {
    const candidate = patterns[1]!.value - first.value;
    while (count < patterns.length && Math.abs(patterns[count]!.value - (first.value + candidate * count)) < 1e-9) count += 1;
    if (count >= 2) step = candidate;
    else count = 1;
  }
  return { seeds: count, textAt: (offset) => patternText(first, first.value + step * offset, step) };
}

/**
 * 아래로 채우기(Ctrl+D). 여러 칸을 골랐으면 열마다 맨 위 칸부터, 한 칸이면 바로 위 칸에서 이어 채운다.
 * 숫자·16진수·끝이 숫자인 글은 1씩(맨 위 두 칸 이상이 같은 간격이면 그 간격으로) 늘리고, 수식은 내려간 행 수만큼 $ 없는 주소를 민다.
 * 그 밖의 글은 그대로 넣는다. 수식·글은 서식도 함께 넣는다
 */
export function fillDown(state: EditorState, tr: Transaction): boolean {
  const around = tableAround(state);
  if (around === null) return false;
  const { rect, tablePos } = around;
  const { map, table } = rect;
  const multiple = state.selection instanceof CellSelection && rect.bottom - rect.top > 1;
  const top = multiple ? rect.top : rect.top - 1;
  if (top < 0) return false;
  let changed = false;
  for (let column = rect.left; column < rect.right; column += 1) {
    const sourceOffset = map.map[top * map.width + column]!;
    const source = table.nodeAt(sourceOffset)!;
    // 씨앗: 여럿을 골랐으면 고른 칸 맨 위부터, 한 칸이면 바로 위 칸 하나(1씩 늘린다)
    const seeds = multiple ? Array.from({ length: rect.bottom - top }, (_, index) => table.nodeAt(map.map[(top + index) * map.width + column]!)!) : [source];
    const series = seriesOf(seeds);
    if (series !== null) {
      for (let row = top + series.seeds; row < rect.bottom; row += 1) {
        const offset = map.map[row * map.width + column]!;
        if (offset === sourceOffset || (column > 0 && map.map[row * map.width + column - 1] === offset)) continue;
        const text = series.textAt(row - top);
        if (text === null) continue;
        const target = table.nodeAt(offset)!;
        const pos = tr.mapping.map(tablePos + 1 + offset);
        replaceCellText(tr, pos, text);
        tr.setNodeMarkup(pos, undefined, { ...target.attrs, formula: null, value: null, when: source.attrs["when"], "when-bg": source.attrs["when-bg"] });
        changed = true;
      }
      continue;
    }
    for (let row = top + 1; row < rect.bottom; row += 1) {
      const offset = map.map[row * map.width + column]!;
      // 합친 칸이 차지한 자리·다른 칸의 오른쪽 자리는 건너뛴다
      if (offset === sourceOffset || (column > 0 && map.map[row * map.width + column - 1] === offset)) continue;
      const target = table.nodeAt(offset)!;
      const pos = tr.mapping.map(tablePos + 1 + offset);
      const formula = source.attrs["formula"];
      const attrs = {
        ...target.attrs,
        formula: typeof formula === "string" ? shiftFormula(formula, row - top, 0) : null,
        value: source.attrs["value"],
        comma: source.attrs["comma"],
        decimals: source.attrs["decimals"],
        digits: source.attrs["digits"],
        when: source.attrs["when"],
        "when-bg": source.attrs["when-bg"],
        hex: source.attrs["hex"],
      };
      tr.replaceWith(pos + 1, pos + target.nodeSize - 1, source.content);
      tr.setNodeMarkup(pos, undefined, attrs);
      changed = true;
    }
  }
  return changed;
}

/** 정렬 기준 열의 이름: 머리글 행의 그 열 글(없으면 null)과 열 글자 */
export function sortColumnOf(state: EditorState): { readonly header: string | null; readonly letters: string } | null {
  const around = tableAround(state);
  if (around === null) return null;
  const { rect } = around;
  const { map, table } = rect;
  const first = table.child(0);
  const headerCell = isHeaderRow(first) ? table.nodeAt(map.map[rect.left]!) : null;
  const header = headerCell === null ? "" : cellText(headerCell).trim();
  return { header: header === "" ? null : header, letters: columnLetters(rect.left) };
}

/** 정렬할 행 범위. 행 여럿을 골랐으면 그 행, 아니면 맨 위 머리글 행을 뺀 모든 행. 행을 걸쳐 합친 칸이 있으면 null */
export function sortableRows(state: EditorState): { readonly top: number; readonly bottom: number } | null {
  const around = tableAround(state);
  if (around === null) return null;
  const { rect } = around;
  const { map, table } = rect;
  let top = rect.top;
  let bottom = rect.bottom;
  if (!(state.selection instanceof CellSelection) || bottom - top < 2) {
    top = 0;
    while (top < map.height && isHeaderRow(table.child(top))) top += 1;
    bottom = map.height;
  }
  if (bottom - top < 2) return null;
  for (let row = top; row < bottom; row += 1) {
    for (let column = 0; column < map.width; column += 1) {
      const offset = map.map[row * map.width + column]!;
      const cellRect = map.findCell(offset);
      if (cellRect.top < top || cellRect.bottom > bottom || cellRect.bottom - cellRect.top > 1) return null;
    }
  }
  return { top, bottom };
}

function isHeaderRow(row: ProseMirrorNode): boolean {
  let header = row.childCount > 0;
  row.forEach((cell) => {
    if (cell.type.spec["tableRole"] !== "header_cell") header = false;
  });
  return header;
}

/**
 * 누른 칸의 열로 행을 정렬한다. 숫자는 크기대로 글보다 앞, 글은 이름 정렬, 빈 칸은 방향과 상관없이 맨 아래.
 * 같은 값은 원래 순서를 지킨다. 옮긴 행의 수식은 옮긴 행 수만큼 $ 없는 행 주소를 민다
 */
export function sortRows(state: EditorState, tr: Transaction, direction: "ascending" | "descending"): boolean {
  const around = tableAround(state);
  const range = sortableRows(state);
  if (around === null || range === null) return false;
  const { rect, tablePos } = around;
  const { map, table } = rect;
  const numbers = numbersOf(table, tablePos);
  const keyOf = (row: number) => {
    const offset = map.map[row * map.width + rect.left]!;
    const cell = table.nodeAt(offset)!;
    const text = cellText(cell).trim();
    return { number: numbers.get(tablePos + 1 + offset) ?? (text === "" ? null : parseCellNumber(text)), text };
  };
  const sign = direction === "ascending" ? 1 : -1;
  const order = Array.from({ length: range.bottom - range.top }, (_, index) => range.top + index)
    .map((row) => ({ row, key: keyOf(row) }))
    .sort((a, b) => {
      const aEmpty = a.key.text === "";
      const bEmpty = b.key.text === "";
      if (aEmpty || bEmpty) return aEmpty === bEmpty ? a.row - b.row : aEmpty ? 1 : -1;
      const aNumber = a.key.number;
      const bNumber = b.key.number;
      let compared: number;
      if (aNumber !== null && bNumber !== null) compared = aNumber - bNumber;
      else if (aNumber !== null || bNumber !== null) compared = aNumber !== null ? -1 : 1;
      else compared = compareText(a.key.text, b.key.text);
      return compared === 0 ? a.row - b.row : sign * compared;
    });
  const unchanged = order.every((entry, index) => entry.row === range.top + index);
  if (unchanged) return markSortedColumn(tr, tablePos, rect.left, direction);
  const rows: ProseMirrorNode[] = [];
  table.forEach((row) => rows.push(row));
  order.forEach(({ row }, index) => {
    const target = range.top + index;
    rows[target] = shiftRowFormulas(table.child(row), target - row);
  });
  tr.replaceWith(tablePos, tablePos + table.nodeSize, table.copy(Fragment.fromArray(rows)));
  markSortedColumn(tr, tablePos, rect.left, direction);
  return true;
}

/** 정렬 표시를 지우지 않을 바꿈(정렬 자체)에 다는 meta */
export const TABLE_SORT_META = "devnoteTableSort";

/** 머리글 행의 column 열 칸에 정렬 방향(data-sort)을 달고 다른 칸의 표시는 지운다. 머리글 행이 없으면 달지 않는다. 바꾼 것이 있으면 true */
function markSortedColumn(tr: Transaction, tablePos: number, column: number, direction: "ascending" | "descending"): boolean {
  const table = tr.doc.nodeAt(tablePos);
  if (table?.type.name !== "table" || table.childCount === 0) return false;
  const header = isHeaderRow(table.child(0));
  const map = TableMap.get(table);
  const sortedOffset = header ? map.map[column] : undefined;
  let changed = false;
  table.child(0).forEach((cell, offset) => {
    const cellOffset = 1 + offset;
    const sort = cellOffset === sortedOffset ? (direction === "ascending" ? "asc" : "desc") : null;
    if (cell.attrs["sort"] === sort) return;
    tr.setNodeMarkup(tablePos + 1 + cellOffset, undefined, { ...cell.attrs, sort });
    changed = true;
  });
  tr.setMeta(TABLE_SORT_META, true);
  return changed;
}

function shiftRowFormulas(row: ProseMirrorNode, rows: number): ProseMirrorNode {
  if (rows === 0) return row;
  const cells: ProseMirrorNode[] = [];
  row.forEach((cell) => {
    const formula = cell.attrs["formula"];
    cells.push(typeof formula === "string" ? cell.type.create({ ...cell.attrs, formula: shiftFormula(formula, rows, 0) }, cell.content, cell.marks) : cell);
  });
  return row.copy(Fragment.fromArray(cells));
}
