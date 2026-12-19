import { Fragment, type Node as ProseMirrorNode } from "@tiptap/pm/model";
import type { EditorState, Transaction } from "@tiptap/pm/state";
import { CellSelection, isInTable, selectedRect, type TableMap, type TableRect } from "@tiptap/pm/tables";
import { compareText } from "@shared/i18n/index.js";
import {
  MAX_DECIMALS,
  columnLetters,
  formulaAfterDelete,
  formulaAfterInsert,
  parseCellNumber,
  shiftFormula,
  shownDecimals,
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
    else {
      const shown = format.decimals ?? shownDecimals(numbers.get(pos) ?? 0);
      const next = Math.max(0, Math.min(MAX_DECIMALS, shown + (change === "moreDecimals" ? 1 : -1)));
      attrs["decimals"] = String(next);
    }
    if (typeof attrs["formula"] !== "string" && typeof attrs["value"] !== "string") attrs["value"] = cellText(node).trim();
    tr.setNodeMarkup(pos, undefined, attrs);
  }
  return true;
}

/**
 * 고른 열 맨 위부터 이어진 숫자 칸(식이 아닌)이 둘 이상이고 간격이 같으면 그 첫 값과 간격. 아니면 null.
 * 아래로 채우기가 1, 2 → 3, 4, … 로 잇는다(Excel 에서 두 칸을 골라 채우기 손잡이를 끄는 것과 같다)
 */
function seriesOf(table: ProseMirrorNode, map: TableMap, column: number, top: number, bottom: number): { readonly seeds: number; readonly first: number; readonly step: number } | null {
  const values: number[] = [];
  for (let row = top; row < bottom; row += 1) {
    const cell = table.nodeAt(map.map[row * map.width + column]!)!;
    if (typeof cell.attrs["formula"] === "string") break;
    const value = parseCellNumber(typeof cell.attrs["value"] === "string" ? cell.attrs["value"] : cellText(cell).trim());
    if (value === null) break;
    values.push(value);
  }
  if (values.length < 2 || values.length === bottom - top) return null;
  const step = values[1]! - values[0]!;
  const even = values.every((value, index) => Math.abs(value - (values[0]! + step * index)) < 1e-9);
  return even ? { seeds: values.length, first: values[0]!, step } : null;
}

/** 이어 채울 숫자 글. 소수는 간격의 소수 자리만큼 */
function seriesText(value: number, step: number, first: number): string {
  const places = Math.max(...[step, first].map((number) => (String(number).split(".")[1] ?? "").length));
  return places === 0 ? String(Math.round(value)) : value.toFixed(places);
}

/**
 * 아래로 채우기(Ctrl+D). 여러 칸을 골랐으면 열마다 맨 위 칸을 아래 칸에, 한 칸이면 바로 위 칸을 그 칸에 넣는다.
 * 수식은 내려간 행 수만큼 $ 없는 주소를 밀고, 서식도 함께 넣는다. 맨 위에 같은 간격의 숫자가 둘 이상이면 그 간격으로 잇는다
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
    const series = multiple ? seriesOf(table, map, column, top, rect.bottom) : null;
    if (series !== null) {
      for (let row = top + series.seeds; row < rect.bottom; row += 1) {
        const offset = map.map[row * map.width + column]!;
        if (column > 0 && map.map[row * map.width + column - 1] === offset) continue;
        const target = table.nodeAt(offset)!;
        const pos = tr.mapping.map(tablePos + 1 + offset);
        const value = series.first + series.step * (row - top);
        replaceCellText(tr, pos, seriesText(value, series.step, series.first));
        tr.setNodeMarkup(pos, undefined, { ...target.attrs, formula: null, value: null });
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
  if (order.every((entry, index) => entry.row === range.top + index)) return false;
  const rows: ProseMirrorNode[] = [];
  table.forEach((row) => rows.push(row));
  order.forEach(({ row }, index) => {
    const target = range.top + index;
    rows[target] = shiftRowFormulas(table.child(row), target - row);
  });
  tr.replaceWith(tablePos, tablePos + table.nodeSize, table.copy(Fragment.fromArray(rows)));
  return true;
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
