import { Table, TableCell, TableHeader, TableRow, type TableOptions } from "@tiptap/extension-table";
import type { Extensions } from "@tiptap/core";
import { EditorState, type Transaction } from "@tiptap/pm/state";
import { CellSelection, TableMap, addColumn, addRow, deleteColumn, deleteRow, isInTable, selectedRect } from "@tiptap/pm/tables";
import { CELL_VERTICAL_ALIGNMENTS, HIGHLIGHT_COLORS } from "@shared/schema/index.js";
import { parseColumnWidths } from "@shared/render/table-columns.js";
import { DevNoteTableView } from "./table-view.js";
import { tablePointer } from "./table-pointer.js";
import { equalizedPercents, tableColumnPercents, tableWidthSync, writeColumnWidths } from "./table-widths.js";
import { tableFormulas } from "./table-formula.js";
import { afterLinesInserted, changeNumberFormat, clearCells, deleteLines, fillDown, sortRows, type NumberFormatChange } from "./table-data-commands.js";
import { tableSortMarks } from "./table-sort-mark.js";

/**
 * 표. 저장 형식은 table>thead/tbody>tr>th/td, 칸 안은 인라인이다.
 * 편집기에서는 칸마다 문단을 두고, 그 차이는 schema-bridge 가 흡수한다.
 * 표는 늘 본문 폭이고 열 너비는 % 다(table-widths).
 */

export type CellBackground = (typeof HIGHLIGHT_COLORS)[number];
export type CellVerticalAlign = (typeof CELL_VERTICAL_ALIGNMENTS)[number];

declare module "@tiptap/core" {
  interface Commands<ReturnType> {
    tableCellFormat: {
      /** null 이면 배경색을 지운다. 고른 칸 모두에 적용한다. */
      setCellBackground: (color: CellBackground | null) => ReturnType;
      /** 머리글 행이 있는 3×3 표를 넣는다. 머리글 칸은 가운데 정렬이다 */
      insertNoteTable: () => ReturnType;
      /** 칸째로 고른 열(둘 이상)의 너비를 같게 한다. 다른 열과 표 폭은 그대로 */
      equalizeColumns: () => ReturnType;
      /** 고른 행 수만큼(커서만 있으면 하나) 위·아래에 행을 넣는다. 되돌리기 한 번에 모두 돌아간다 */
      insertRows: (side: "above" | "below") => ReturnType;
      /** 고른 열 수만큼(커서만 있으면 하나) 왼쪽·오른쪽에 열을 넣는다 */
      insertColumns: (side: "left" | "right") => ReturnType;
      /** 고른 행·열을 지우고 다른 칸 수식의 주소를 고친다 */
      deleteRows: () => ReturnType;
      deleteColumns: () => ReturnType;
      /** 아래로 채우기(수식은 $ 없는 주소를 민다) */
      fillDown: () => ReturnType;
      /** 칸째로 고른 칸의 글과 식을 지운다 */
      clearCells: () => ReturnType;
      /** 고른 칸의 조건부 색. condition 이 null 이면 지운다 */
      setCellCondition: (condition: string | null, color: CellBackground | null) => ReturnType;
      /** 커서가 든 열로 행을 정렬한다 */
      sortRows: (direction: "ascending" | "descending") => ReturnType;
      /** 고른 칸의 숫자 서식 */
      changeNumberFormat: (change: NumberFormatChange) => ReturnType;
    };
  }
}

/** 칸 단위로 골랐으면 고른 영역의 행·열 수, 아니면 1×1 */
export function selectedCellSpan(state: EditorState): { readonly rows: number; readonly columns: number } {
  if (!(state.selection instanceof CellSelection)) return { rows: 1, columns: 1 };
  const rect = selectedRect(state);
  return { rows: rect.bottom - rect.top, columns: rect.right - rect.left };
}

/**
 * 고른 행(열) 수만큼 고른 영역 앞이나 뒤에 넣는다.
 * 하나씩 지금 표 기준의 새 거래에서 넣고 그 단계를 옮겨 싣는다 — addColumn 은 위치를 거래의 앞 단계들로 다시 옮기므로 한 거래에서 되풀이하면 어긋난다.
 */
function insertLines(state: EditorState, tr: Transaction, kind: "row" | "column", before: boolean): void {
  const rect = selectedRect(state);
  const span = selectedCellSpan(state);
  const count = kind === "row" ? span.rows : span.columns;
  const index = kind === "row" ? (before ? rect.top : rect.bottom) : before ? rect.left : rect.right;
  const tablePos = rect.tableStart - 1;
  for (let added = 0; added < count; added += 1) {
    const table = tr.doc.nodeAt(tablePos);
    if (table === null) return;
    const step = EditorState.create({ doc: tr.doc }).tr;
    const current = { ...rect, table, map: TableMap.get(table) };
    if (kind === "row") addRow(step, current, index);
    else addColumn(step, current, index);
    for (const change of step.steps) tr.step(change);
  }
  afterLinesInserted(tr, tablePos, kind, index, count);
}

function alignOf(element: HTMLElement): string | null {
  const value = element.getAttribute("data-align");
  return value === "center" || value === "right" ? value : null;
}

function verticalAlignOf(element: HTMLElement): string | null {
  const value = element.getAttribute("data-valign");
  return value !== null && (CELL_VERTICAL_ALIGNMENTS as readonly string[]).includes(value) ? value : null;
}

function backgroundOf(element: HTMLElement): string | null {
  const value = element.getAttribute("data-bg");
  return value !== null && (HIGHLIGHT_COLORS as readonly string[]).includes(value) ? value : null;
}

/** 칸 속성을 저장 형식 이름(data-*)으로 읽고 쓴다. 열 너비는 colwidth(편집 명령이 병합·나누기 때 맞춘다) ↔ data-width(%) */
function storedCellAttributes() {
  return {
    colspan: { default: 1 },
    rowspan: { default: 1 },
    colwidth: {
      default: null,
      parseHTML: (element: HTMLElement) => parseColumnWidths(element.getAttribute("data-width")),
      renderHTML: (attributes: Record<string, unknown>) => {
        const widths = attributes["colwidth"];
        return Array.isArray(widths) && widths.length > 0 && widths.every((width) => typeof width === "number" && width > 0)
          ? { "data-width": widths.map((width: number) => Math.round(width)).join(",") }
          : {};
      },
    },
    align: {
      default: null,
      parseHTML: alignOf,
      renderHTML: (attributes: Record<string, unknown>) =>
        attributes["align"] ? { "data-align": attributes["align"] as string } : {},
    },
    valign: {
      default: null,
      parseHTML: verticalAlignOf,
      renderHTML: (attributes: Record<string, unknown>) =>
        attributes["valign"] ? { "data-valign": attributes["valign"] as string } : {},
    },
    background: {
      default: null,
      parseHTML: backgroundOf,
      renderHTML: (attributes: Record<string, unknown>) =>
        attributes["background"] ? { "data-bg": attributes["background"] as string } : {},
    },
    ...formulaCellAttributes(),
  };
}

/** 저장 이름 그대로 읽고 쓰는 글 속성. 없으면 null */
function storedText(name: string) {
  return {
    default: null,
    parseHTML: (element: HTMLElement) => element.getAttribute(name),
    renderHTML: (attributes: Record<string, unknown>) => {
      const value = attributes[attributeKey(name)];
      return typeof value === "string" ? { [name]: value } : {};
    },
  };
}

/** data-formula → formula, data-value → value */
function attributeKey(name: string): string {
  return name.replace(/^data-/, "");
}

/** 수식과 숫자 서식, 조건부 색, 머리글의 정렬 표시(설계서 4절 표). 칸 글은 보이는 결과이고 고치는 동안만 식을 보인다(table-formula) */
function formulaCellAttributes() {
  return {
    formula: storedText("data-formula"),
    value: storedText("data-value"),
    comma: storedText("data-comma"),
    decimals: storedText("data-decimals"),
    digits: storedText("data-digits"),
    hex: storedText("data-hex"),
    when: storedText("data-when"),
    "when-bg": storedText("data-when-bg"),
    "when-hit": storedText("data-when-hit"),
    sort: storedText("data-sort"),
  };
}

const StoredTableCell = TableCell.extend({
  content: "paragraph+",
  addAttributes: storedCellAttributes,
});

const StoredTableHeader = TableHeader.extend({
  content: "paragraph+",
  addAttributes: storedCellAttributes,
});

/** interactive: 화면(열 너비 끌기·칸 누르기)을 붙인다. 단위 시험(jsdom)은 끈다 */
const StoredTable = Table.extend<TableOptions & { interactive: boolean }>({
  /** 열 너비는 칸의 data-width 에 있다. colgroup 은 화면용이라 내보내지 않는다. */
  renderHTML() {
    return ["table", ["tbody", 0]];
  },

  addOptions() {
    return { ...this.parent!(), interactive: false };
  },

  addNodeView() {
    if (!this.options.interactive) return null;
    return ({ node, view, getPos }) => new DevNoteTableView(node, view, getPos);
  },

  addProseMirrorPlugins() {
    const plugins = [...(this.parent?.() ?? []), tableWidthSync(), tableSortMarks()];
    // 수식 칸 누르기(주소 넣기)가 표 플러그인의 끌어 고르기보다 먼저 받는다
    return this.options.interactive ? [tableFormulas(), ...plugins, tablePointer()] : plugins;
  },

  addKeyboardShortcuts() {
    const parent = this.parent?.() ?? {};
    // 칸을 다 골랐으면 표를 지우는 기본 처리 뒤에, 고른 칸의 글과 식을 지운다(식만 남아 결과가 되살아나지 않게)
    const clear = (key: "Backspace" | "Delete") => () => (parent[key]?.({ editor: this.editor }) ?? false) || this.editor.commands.clearCells();
    return {
      ...parent,
      Backspace: clear("Backspace"),
      Delete: clear("Delete"),
      "Mod-d": () => this.editor.commands.fillDown(),
    };
  },

  addCommands() {
    return {
      ...this.parent?.(),
      setCellBackground:
        (color) =>
        ({ commands }) =>
          commands.setCellAttribute("background", color),
      equalizeColumns:
        () =>
        ({ state, tr, dispatch }) => {
          if (!(state.selection instanceof CellSelection)) return false;
          const rect = selectedRect(state);
          if (rect.right - rect.left < 2) return false;
          if (dispatch) {
            const percents = equalizedPercents(tableColumnPercents(rect.table), rect.left, rect.right);
            writeColumnWidths(tr, rect.tableStart - 1, rect.table, percents);
          }
          return true;
        },
      insertNoteTable:
        () =>
        ({ commands, tr }) => {
          if (!commands.insertTable({ rows: 3, cols: 3, withHeaderRow: true })) return false;
          const { $from } = tr.selection;
          for (let depth = $from.depth; depth > 0; depth -= 1) {
            if ($from.node(depth).type.spec["tableRole"] !== "table") continue;
            const tablePos = $from.before(depth);
            tr.doc.nodeAt(tablePos)!.firstChild!.forEach((cell, offset) => {
              if (cell.type.spec["tableRole"] === "header_cell") tr.setNodeAttribute(tablePos + 2 + offset, "align", "center");
            });
            break;
          }
          return true;
        },
      insertRows:
        (side) =>
        ({ state, tr, dispatch }) => {
          if (!isInTable(state)) return false;
          if (dispatch) insertLines(state, tr, "row", side === "above");
          return true;
        },
      insertColumns:
        (side) =>
        ({ state, tr, dispatch }) => {
          if (!isInTable(state)) return false;
          if (dispatch) insertLines(state, tr, "column", side === "left");
          return true;
        },
      deleteRows:
        () =>
        ({ state, tr, dispatch }) =>
          dispatch ? deleteLines(state, tr, "row", deleteRow) : deleteRow(state),
      deleteColumns:
        () =>
        ({ state, tr, dispatch }) =>
          dispatch ? deleteLines(state, tr, "column", deleteColumn) : deleteColumn(state),
      fillDown:
        () =>
        ({ state, tr, dispatch }) =>
          fillDown(state, dispatch ? tr : state.tr),
      clearCells:
        () =>
        ({ state, tr, dispatch }) =>
          clearCells(state, dispatch ? tr : state.tr),
      setCellCondition:
        (condition, color) =>
        ({ commands }) =>
          commands.setCellAttribute("when", condition) &&
          commands.setCellAttribute("when-bg", condition === null ? null : color) &&
          (condition !== null || commands.setCellAttribute("when-hit", null)),
      sortRows:
        (direction) =>
        ({ state, tr, dispatch }) =>
          sortRows(state, dispatch ? tr : state.tr, direction),
      changeNumberFormat:
        (change) =>
        ({ state, tr, dispatch }) =>
          changeNumberFormat(state, dispatch ? tr : state.tr, change),
    };
  },
});

export function tableExtensions(interactive: boolean): Extensions {
  return [StoredTable.configure({ interactive, resizable: false }), TableRow, StoredTableHeader, StoredTableCell];
}
