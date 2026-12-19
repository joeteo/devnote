import type { Node as ProseMirrorNode } from "@tiptap/pm/model";
import type { Transaction } from "@tiptap/pm/state";
import { TableMap } from "@tiptap/pm/tables";
import { TableSheet, formulaText, numberFormatOf, type NumberFormat, type SheetCellInput } from "@shared/table-formula/index.js";

/** 편집기 표 칸 하나와 그 자리 */
export interface PlacedCell {
  readonly node: ProseMirrorNode;
  /** 칸 노드 앞 위치 */
  readonly pos: number;
  /** 행 번호(머리글 행 포함, 0 부터)와 행 안 순서 */
  readonly row: number;
  readonly index: number;
}

export function isCell(node: ProseMirrorNode | null | undefined): node is ProseMirrorNode {
  const role = node?.type.spec["tableRole"];
  return role === "cell" || role === "header_cell";
}

/** 칸 글. 문단은 줄바꿈으로 잇는다 */
export function cellText(cell: ProseMirrorNode): string {
  const lines: string[] = [];
  cell.forEach((paragraph) => lines.push(paragraph.textContent));
  return lines.join("\n");
}

/** 고칠 때 보이는 글: 수식, 서식을 입힌 친 숫자의 원래 글. 둘 다 없으면 null */
export function cellSource(cell: ProseMirrorNode): string | null {
  const formula = cell.attrs["formula"];
  if (typeof formula === "string") return formula;
  const value = cell.attrs["value"];
  return typeof value === "string" ? value : null;
}

export function cellNumberFormat(cell: ProseMirrorNode): NumberFormat {
  return numberFormatOf((name) => {
    const value = cell.attrs[name.replace(/^data-/, "")];
    return typeof value === "string" ? value : null;
  });
}

/** 표의 칸을 행 순서대로. tablePos 는 표 노드 앞 위치 */
export function tableCells(table: ProseMirrorNode, tablePos: number): PlacedCell[][] {
  const rows: PlacedCell[][] = [];
  table.forEach((row, rowOffset, rowIndex) => {
    const cells: PlacedCell[] = [];
    row.forEach((node, cellOffset, index) => cells.push({ node, pos: tablePos + 1 + rowOffset + 1 + cellOffset, row: rowIndex, index }));
    rows.push(cells);
  });
  return rows;
}

function inputOf(cell: ProseMirrorNode): SheetCellInput {
  const formula = cell.attrs["formula"];
  const value = cell.attrs["value"];
  return {
    text: cellText(cell),
    formula: typeof formula === "string" ? formula : null,
    value: typeof value === "string" ? value : null,
    format: cellNumberFormat(cell),
    rowspan: Number(cell.attrs["rowspan"]) || 1,
    colspan: Number(cell.attrs["colspan"]) || 1,
  };
}

export function sheetOf(rows: readonly (readonly PlacedCell[])[]): TableSheet {
  return new TableSheet(
    rows.map((cells) => cells.map((cell) => inputOf(cell.node))),
    formulaText().errorLabel,
  );
}

export function hasSourceCell(table: ProseMirrorNode): boolean {
  let found = false;
  table.descendants((node) => {
    if (found) return false;
    if (isCell(node)) {
      if (cellSource(node) !== null) found = true;
      return false;
    }
    return true;
  });
  return found;
}

/** 조건부 색을 단 칸이 있는 표인지 */
export function hasConditionCell(table: ProseMirrorNode): boolean {
  let found = false;
  table.descendants((node) => {
    if (found) return false;
    if (isCell(node)) {
      if (typeof node.attrs["when"] === "string") found = true;
      return false;
    }
    return true;
  });
  return found;
}

/** 문서의 표와 그 앞 위치 */
export function documentTables(doc: ProseMirrorNode): { readonly node: ProseMirrorNode; readonly pos: number }[] {
  const tables: { node: ProseMirrorNode; pos: number }[] = [];
  doc.descendants((node, pos) => {
    if (node.type.name === "table") {
      tables.push({ node, pos });
      return false;
    }
    return node.isBlock && !node.isTextblock;
  });
  return tables;
}

/** 칸 안을 글 한 줄로 바꾼다. 첫 문단의 속성(정렬)은 남긴다 */
export function replaceCellText(tr: Transaction, cellPos: number, text: string): void {
  const cell = tr.doc.nodeAt(cellPos);
  if (!isCell(cell)) return;
  const first = cell.firstChild!;
  const paragraph = first.type.create(first.attrs, text === "" ? null : tr.doc.type.schema.text(text));
  tr.replaceWith(cellPos + 1, cellPos + cell.nodeSize - 1, paragraph);
}

/** 칸의 표 안 자리(왼쪽 위). tablePos 는 표 노드 앞 위치 */
export function cellGridPosition(table: ProseMirrorNode, tablePos: number, cellPos: number): { readonly row: number; readonly column: number } {
  const rect = TableMap.get(table).findCell(cellPos - tablePos - 1);
  return { row: rect.top, column: rect.left };
}
