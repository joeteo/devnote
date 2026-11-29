import { Table, TableCell, TableHeader, TableRow } from "@tiptap/extension-table";
import type { Extensions } from "@tiptap/core";
import { HIGHLIGHT_COLORS } from "@shared/schema/index.js";
import { DevNoteTableView } from "./table-view.js";

/**
 * 표. 저장 형식은 table>thead/tbody>tr>th/td, 칸 안은 인라인이다.
 * 편집기에서는 칸마다 문단을 두고, 그 차이는 schema-bridge 가 흡수한다.
 */

export type CellBackground = (typeof HIGHLIGHT_COLORS)[number];

declare module "@tiptap/core" {
  interface Commands<ReturnType> {
    tableCellFormat: {
      /** null 이면 배경색을 지운다. 고른 칸 모두에 적용한다. */
      setCellBackground: (color: CellBackground | null) => ReturnType;
    };
  }
}

function alignOf(element: HTMLElement): string | null {
  const value = element.getAttribute("data-align");
  return value === "center" || value === "right" ? value : null;
}

function backgroundOf(element: HTMLElement): string | null {
  const value = element.getAttribute("data-bg");
  return value !== null && (HIGHLIGHT_COLORS as readonly string[]).includes(value) ? value : null;
}

function columnWidthsOf(element: HTMLElement): number[] | null {
  const value = element.getAttribute("data-colwidth");
  if (value === null || !/^\d+(,\d+)*$/.test(value)) return null;
  return value.split(",").map(Number);
}

/** 칸 속성을 저장 형식 이름(data-*)으로 읽고 쓴다. */
function storedCellAttributes() {
  return {
    colspan: { default: 1 },
    rowspan: { default: 1 },
    colwidth: {
      default: null,
      parseHTML: columnWidthsOf,
      renderHTML: (attributes: Record<string, unknown>) => {
        const widths = attributes["colwidth"];
        return Array.isArray(widths) && widths.every((width) => typeof width === "number" && width > 0)
          ? { "data-colwidth": widths.map((width: number) => Math.round(width)).join(",") }
          : {};
      },
    },
    align: {
      default: null,
      parseHTML: alignOf,
      renderHTML: (attributes: Record<string, unknown>) =>
        attributes["align"] ? { "data-align": attributes["align"] as string } : {},
    },
    background: {
      default: null,
      parseHTML: backgroundOf,
      renderHTML: (attributes: Record<string, unknown>) =>
        attributes["background"] ? { "data-bg": attributes["background"] as string } : {},
    },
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

const StoredTable = Table.extend({
  /** 열 너비는 칸의 data-colwidth 에 있다. colgroup·style 은 화면용이라 내보내지 않는다. */
  renderHTML() {
    return ["table", ["tbody", 0]];
  },

  addCommands() {
    return {
      ...this.parent?.(),
      setCellBackground:
        (color) =>
        ({ commands }) =>
          commands.setCellAttribute("background", color),
    };
  },
});

export function tableExtensions(interactive: boolean): Extensions {
  return [
    StoredTable.configure({
      resizable: interactive,
      cellMinWidth: 60,
      View: interactive ? DevNoteTableView : null,
      lastColumnResizable: true,
    }),
    TableRow,
    StoredTableHeader,
    StoredTableCell,
  ];
}
